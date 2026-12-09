(function(root){
  const core=root.TrackerSyncCore;
  class SharedTracker {
    constructor(config,onChange,onStatus){
      this.config=config;this.onChange=onChange;this.onStatus=onStatus;this.codec=config.codec||core;
      this.client=root.trackerClient;
      this.stopped=false;this.undoing=false;this.history=new core.UndoHistory(5);this.actionKey=null;
      this.storageKey='rhythm-cloud-'+(config.scope?config.scope+'-':'')+config.boardId;
      this.entityTable=config.entityTable||'tracker_entities';this.mutateRpc=config.mutateRpc||'tracker_mutate';this.undoRpc=config.undoRpc||'tracker_undo';
      this.entities=new Map();this.pending=[];this.ready=false;this.flushing=false;this.failure=0;this.refreshing=null;this.lastSuccess=0;this.lastFullRefresh=0;this.refreshWatermark=0;
      try{const saved=JSON.parse(localStorage.getItem(this.storageKey));if(saved){this.entities=new Map(saved.entities||[]);this.pending=saved.pending||[]}}catch{}
      this.localView=this.overlay();
    }
    overlay(){const map=new Map([...this.entities].map(([id,e])=>[id,structuredClone(e)]));for(const op of this.pending)core.applyOperation(map,op);return map;}
    cache(){try{localStorage.setItem(this.storageKey,JSON.stringify({entities:[...this.entities],pending:this.pending}))}catch{}}
    emit(){if(this.stopped)return;const next=this.overlay();if(this.onChange(this.codec.toPlan(next))!==false)this.localView=next;this.cache();}
    status(){this.onStatus(!navigator.onLine?'offline':this.failure?'retrying':this.pending.length?'saving':'saved');}
    capture(plan){
      if(!this.ready||this.stopped||this.undoing)return;
      const next=this.codec.toEntities(plan),ops=core.diffEntities(this.localView,next);
      if(!ops.length){this.status();return;}
      this.history.record(this.localView,next,this.actionKey);if(this.history.peek())this.history.peek().timestamp=Date.now();
      for(const op of ops){op.operation=crypto.randomUUID();this.pending.push(op);}
      this.localView=next;this.cache();this.status();clearTimeout(this.flushTimer);this.flushTimer=setTimeout(()=>this.flush(),220);
    }
    endAction(){this.actionKey=null;this.history.end();}
    flush(){
      if(this.flushTask)return this.flushTask;
      this.flushTask=this.runFlush().finally(()=>{this.flushTask=null;});return this.flushTask;
    }
    async undo(){
      if(this.undoing||!this.ready||this.stopped)return 'busy';
      const entry=this.history.peek();if(!entry)return 'empty';
      this.endAction();this.undoing=true;
      try{
        await this.flush();if(this.pending.length)return 'offline';
        entry.operation??=crypto.randomUUID();for(const change of entry.changes)change.operation??=crypto.randomUUID();
        const {data,error}=await this.client.rpc(this.undoRpc,{p_board:this.config.boardId,p_operation:entry.operation,p_changes:entry.changes});
        if(error){if(error.message?.includes('UNDO_CONFLICT')){this.history.pop();await this.refresh();return 'conflict';}throw error;}
        for(const entity of data||[]){const previous=this.entities.get(entity.id);if(!previous||entity.version>=previous.version)this.entities.set(entity.id,entity);}
        this.history.pop();this.emit();this.status();return 'undone';
      }catch{return 'offline';}finally{this.undoing=false;}
    }
    async runFlush(){
      if(this.flushing||!this.ready||this.stopped)return;this.flushing=true;
      try{
        while(this.pending.length&&!this.stopped){
          const op=this.pending[0];this.onStatus('saving');
          const {data,error}=await this.client.rpc(this.mutateRpc,{p_board:this.config.boardId,p_id:op.id,p_kind:op.kind,p_operation:op.operation,p_action:op.action,p_patches:op.patches});
          if(error)throw error;
          for(const entity of data||[]){const previous=this.entities.get(entity.id);if(!previous||entity.version>=previous.version)this.entities.set(entity.id,entity);}
          this.pending.shift();this.failure=0;this.lastSuccess=Date.now();this.cache();
        }
        this.emit();this.status();
      }catch(error){this.failure++;this.onStatus(navigator.onLine?'retrying':'offline');clearTimeout(this.retryTimer);this.retryTimer=setTimeout(()=>this.flush(),Math.min(30000,1000*2**Math.min(this.failure,5)));}
      finally{this.flushing=false;}
    }
    async refresh(){
      if(this.stopped)return;
      if(this.refreshing)return this.refreshing;
      this.refreshing=(async()=>{
        // Realtime is the primary transport. Periodically reconcile just changed rows,
        // with a small overlap for clock skew and delayed transactions, and a full
        // reconciliation every 15 minutes or on the first connection.
        const began=Date.now(),full=!this.ready||!this.lastFullRefresh||began-this.lastFullRefresh>=900000;
        const cutoff=new Date(Math.max(0,this.refreshWatermark-120000)).toISOString();
        const read=()=>{let q=this.client.from(this.entityTable).select('*').eq('board_id',this.config.boardId);return full?q:q.gte('updated_at',cutoff);};
        let data=[],after=null;
        for(;;){
          let query=read().order('id',{ascending:true}).limit(500);
          if(after!==null)query=query.gt('id',after);
          const {data:page,error}=await query;if(error)throw error;
          const rows=page||[];data.push(...rows);if(rows.length<500)break;
          after=rows.at(-1).id;
        }
        const next=new Map(this.entities);
        for(const row of data){const old=next.get(row.id);if(!old||row.version>=old.version)next.set(row.id,row);}
        this.entities=next;this.ready=true;this.refreshWatermark=began;if(full)this.lastFullRefresh=began;
        this.lastSuccess=Date.now();this.failure=0;this.emit();this.status();
      })();
      try{await this.refreshing}catch(error){this.failure++;this.onStatus('retrying');throw error}finally{this.refreshing=null}
    }
    stop(){
      this.stopped=true;this.ready=false;clearInterval(this.poll);clearTimeout(this.retryTimer);clearTimeout(this.flushTimer);
      if(this.channel)this.client.removeChannel(this.channel);
    }
    async start(){
      this.onStatus('loading');
      this.channel=this.client.channel('tracker-'+(this.config.scope?this.config.scope+'-':'')+this.config.boardId).on('postgres_changes',{event:'*',schema:'public',table:this.entityTable,filter:'board_id=eq.'+this.config.boardId},payload=>{
        const row=payload.new;if(!row?.id)return;
        const previous=this.entities.get(row.id);
        if(previous&&previous.version>=row.version)return;
        this.entities.set(row.id,row);this.emit();this.status();
      }).subscribe(status=>{if(status==='SUBSCRIBED')this.refresh().then(()=>this.flush()).catch(()=>{});});
      try{await this.refresh();await this.flush()}catch{}
      this.poll=setInterval(()=>{if(document.visibilityState==='visible')this.refresh().then(()=>this.flush()).catch(()=>{})},60000);
      window.addEventListener('online',()=>this.refresh().then(()=>this.flush()).catch(()=>{}));
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')this.refresh().then(()=>this.flush()).catch(()=>{})});
      window.addEventListener('pagehide',()=>this.cache());
      window.addEventListener('beforeunload',e=>{if(this.pending.length){e.preventDefault();e.returnValue=''}});
    }
  }
  root.SharedTracker=SharedTracker;
})(globalThis);
