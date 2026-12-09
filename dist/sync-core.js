(function(root){
  const priorityCodes=['M','S','C','W',''];
  const storyTypes=['delivery','discovery',''];
  function storyTypeKey(task){return storyTypes.includes(task?.storyType)?task.storyType:'';}
  function priorityKey(task){return priorityCodes.includes(task.priority)?task.priority:'';}
  function toEntities(plan){
    const result=new Map();
    function taskEntity(task,index,deleted){
      const payload={name:task.name,product:task.product,start:task.start,end:task.end,position:task.position??index*1024,assignments:Object.fromEntries(task.assignments.map(a=>[a.id,a.pct]))};
      for(const field of ['description','result','epic','sprintStart','leader','parentStoryId'])if(typeof task[field]==='string')payload[field]=task[field];
      if(!task.parentStoryId&&typeof task.catalogEpicId==='string'&&task.catalogEpicId)payload.catalogEpicId=task.catalogEpicId;
      if(!task.sprintStart&&typeof task.timeframeLocked==='boolean')payload.timeframeLocked=task.timeframeLocked;
      if(task.sprintStart&&!task.parentStoryId&&storyTypes.includes(task.storyType))payload.storyType=task.storyType;
      if(priorityCodes.includes(task.priority))payload.priority=task.priority;
      return {id:'t:'+task.id,kind:'task',deleted,payload};
    }
    (plan.trash||[]).forEach((entry,index)=>result.set('t:'+entry.task.id,taskEntity(entry.task,entry.index??index,true)));
    plan.tasks.forEach((task,index)=>result.set('t:'+task.id,taskEntity(task,index,false)));
    for(const name of new Set([...Object.keys(plan.productColors||{}),...Object.keys(plan.productDetails||{})])){
      const payload={color:Object.hasOwn(plan.productColors||{},name)?plan.productColors[name]:'#739653'};
      const details=Object.hasOwn(plan.productDetails||{},name)?plan.productDetails[name]:{};
      for(const field of ['description','result','name'])if(typeof details?.[field]==='string')payload[field]=details[field];
      result.set('p:'+name,{id:'p:'+name,kind:'product',deleted:false,payload});
    }
    for(const [key,details] of Object.entries(plan.epicDetails||{})){
      const payload={};for(const field of ['description','result','name'])if(typeof details?.[field]==='string')payload[field]=details[field];
      result.set('e:'+key,{id:'e:'+key,kind:'epic',deleted:false,payload});
    }
    return result;
  }
  function diffEntities(before,after){
    const operations=[];
    for(const [id,item] of after){
      const old=before.get(id),patches=[];
      const fields=Object.entries(item.payload);
      if(item.payload.parentStoryId)fields.sort(([a],[b])=>(b==='parentStoryId')-(a==='parentStoryId'));
      for(const [field,value] of fields){
        if(field==='assignments'&&item.payload.parentStoryId){
          // The one assignee and their allocation form a single atomic value.
          if(JSON.stringify(old?.payload.assignments)!==JSON.stringify(value))patches.push({path:[field],value});
        }else if(field==='assignments'){
          const previous=old?.payload.assignments||{};
          for(const member of new Set([...Object.keys(previous),...Object.keys(value)])){
            if(previous[member]!==value[member])patches.push(member in value?{path:['assignments',member],value:value[member]}:{path:['assignments',member],remove:true});
          }
        }else if(JSON.stringify(old?.payload[field])!==JSON.stringify(value))patches.push({path:[field],value});
      }
      const action=item.deleted?'delete':old?.deleted?'restore':'patch';
      if(!old||patches.length||old.deleted!==item.deleted)operations.push({id,kind:item.kind,action,patches});
    }
    return operations;
  }
  function applyOperation(entities,op){
    const old=entities.get(op.id);
    if(old?.deleted&&op.action==='patch')return entities;
    const item=structuredClone(old||{id:op.id,kind:op.kind,deleted:false,payload:op.kind==='task'?{name:'Новая задача',product:'',start:0,end:0,position:0,assignments:{}}:op.kind==='epic'?{}:{color:'#739653'}});
    for(const patch of op.patches){
      if(old?.kind==='task'&&!old.payload.sprintStart&&old.payload.timeframeLocked===true&&patch.path.length===1&&['start','end'].includes(patch.path[0]))continue;
      const target=patch.path.length===2?(item.payload[patch.path[0]]??={}):item.payload;
      const field=patch.path.at(-1);
      if(patch.remove)delete target[field];else target[field]=structuredClone(patch.value);
    }
    if(op.action==='delete')item.deleted=true;
    if(op.action==='restore')item.deleted=false;
    entities.set(item.id,item);return entities;
  }
  function toPlan(entities){
    const tasks=[],trash=[],productColors={},productDetails={},epicDetails={};
    for(const entity of entities.values()){
      if(entity.kind==='product'){
        if(!entity.deleted){
          const name=entity.id.slice(2),details={};
          if(/^#[0-9a-f]{6}$/i.test(entity.payload.color))Object.defineProperty(productColors,name,{value:entity.payload.color,enumerable:true,configurable:true});
          for(const field of ['description','result','name'])if(typeof entity.payload[field]==='string')details[field]=entity.payload[field];
          if(Object.keys(details).length)Object.defineProperty(productDetails,name,{value:details,enumerable:true,configurable:true});
        }
        continue;
      }
      if(entity.kind==='epic'){
        if(!entity.deleted){
          const details={};for(const field of ['description','result','name'])if(typeof entity.payload[field]==='string')details[field]=entity.payload[field];
          Object.defineProperty(epicDetails,entity.id.slice(2),{value:details,enumerable:true,configurable:true});
        }
        continue;
      }
      const p=entity.payload;
      if(typeof p.name!=='string'||typeof p.product!=='string'||!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<0||p.end<p.start||p.end>23||!p.assignments||typeof p.assignments!=='object')continue;
      const task={id:entity.id.slice(2),year:2027,name:p.name,product:p.product,start:p.start,end:p.end,position:p.position||0,assignments:Object.entries(p.assignments).filter(([id,pct])=>Number.isFinite(pct)&&pct>=0&&pct<=100).map(([id,pct])=>({id,pct}))};
      for(const field of ['description','result','epic','sprintStart','leader','parentStoryId'])if(typeof p[field]==='string')task[field]=p[field];
      if(!p.parentStoryId&&typeof p.catalogEpicId==='string'&&p.catalogEpicId)task.catalogEpicId=p.catalogEpicId;
      if(!p.sprintStart&&typeof p.timeframeLocked==='boolean')task.timeframeLocked=p.timeframeLocked;
      if(p.sprintStart&&!p.parentStoryId&&storyTypes.includes(p.storyType))task.storyType=p.storyType;
      if(priorityCodes.includes(p.priority))task.priority=p.priority;
      if(entity.deleted)trash.push({task,index:0,deletedAt:entity.updated_at||''});else tasks.push(task);
    }
    tasks.sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
    trash.sort((a,b)=>a.deletedAt.localeCompare(b.deletedAt));
    return {tasks:groupProductTasks(tasks),trash,productColors,productDetails,...(Object.keys(epicDetails).length?{epicDetails}:{})};
  }
  const productKey=t=>t.catalogProductId||t.product.trim(),epicKey=t=>t.catalogEpicId||(t.epic||'').trim();
  function groupProductTasks(tasks){
    const products=new Map();
    for(const task of tasks){const key=productKey(task);if(!products.has(key))products.set(key,[]);products.get(key).push(task);}
    return [...products.values()].flat();
  }
  function groupEpicTasks(tasks){
    const products=new Map();
    for(const task of tasks){
      const product=productKey(task),epic=epicKey(task);
      if(!products.has(product))products.set(product,new Map());
      const epics=products.get(product);
      if(!epics.has(epic))epics.set(epic,[]);
      epics.get(epic).push(task);
    }
    return [...products.values()].flatMap(epics=>[...epics.values()].flatMap(list=>{
      const stories=list.filter(t=>!t.parentStoryId),children=list.filter(t=>t.parentStoryId);
      const ids=new Set(stories.map(t=>t.id));
      return [...stories.flatMap(story=>[story,...children.filter(t=>t.parentStoryId===story.id)]),...children.filter(t=>!ids.has(t.parentStoryId))];
    }));
  }
  function reorderProductTasks(tasks,sourceId,targetId,after=false,byEpic=false){
    const source=tasks.find(t=>t.id===sourceId),target=tasks.find(t=>t.id===targetId);
    if(!source||!target||source===target||productKey(source)!==productKey(target)||(byEpic&&(epicKey(source)!==epicKey(target)||(source.parentStoryId||'')!==(target.parentStoryId||''))))return tasks;
    const grouped=(byEpic?groupEpicTasks:groupProductTasks)(tasks),reordered=grouped.filter(t=>t.id!==sourceId);
    reordered.splice(reordered.findIndex(t=>t.id===targetId)+(after?1:0),0,source);
    if(reordered.every((t,i)=>t===tasks[i]))return tasks;
    // Persist the entire contiguous order so a refresh cannot split product groups.
    return (byEpic?groupEpicTasks(reordered):reordered).map((t,i)=>t.position===i*1024?t:{...t,position:i*1024});
  }
  function summarizeProducts(tasks){
    const products=new Map();
    for(const task of tasks){
      const product=productKey(task),summary=products.get(product);
      if(summary){summary.start=Math.min(summary.start,task.start);summary.end=Math.max(summary.end,task.end);}
      else products.set(product,{product,start:task.start,end:task.end,firstTaskId:task.id});
    }
    return [...products.values()];
  }
  function taskRange(tasks,anchorId,targetId){
    const a=tasks.findIndex(t=>t.id===anchorId),b=tasks.findIndex(t=>t.id===targetId);
    return b<0?[]:a<0?[targetId]:tasks.slice(Math.min(a,b),Math.max(a,b)+1).map(t=>t.id);
  }
  function moveTaskDates(tasks,origins,delta,lastSlot=23){
    const live=new Set(tasks.filter(t=>t.sprintStart||t.timeframeLocked!==true).map(t=>t.id)),selected=origins.filter(t=>live.has(t.id));
    if(!selected.length)return tasks;
    const d=Math.max(-Math.min(...selected.map(t=>t.start)),Math.min(lastSlot-Math.max(...selected.map(t=>t.end)),Math.round(delta)));
    const dates=new Map(selected.map(t=>[t.id,{start:t.start+d,end:t.end+d}]));
    return tasks.map(t=>{const next=dates.get(t.id);return next&&(t.start!==next.start||t.end!==next.end)?{...t,...next}:t;});
  }
  // Sprint dates remain calendar offsets in storage. The working grid projects only
  // Monday–Friday, so existing dates are not silently rewritten when the view changes.
  function workingRange(start,end,slots){
    const indexes=slots.map((offset,index)=>({offset,index})).filter(x=>x.offset>=start&&x.offset<=end);
    if(indexes.length)return {start:indexes[0].index,end:indexes.at(-1).index,count:indexes.length};
    // Legacy weekend-only stories stay visible at the next available workday (or
    // the last workday of the period), marked with zero working days until moved.
    const next=slots.findIndex(offset=>offset>=start),index=next<0?slots.length-1:next;
    return {start:index,end:index,count:0};
  }
  // Parent story dates are derived from all of its active tasks, not the visible
  // subset. The stored dates remain the editable fallback when it has no tasks.
  function storyTimeframe(task,tasks){
    const children=task.parentStoryId?[]:tasks.filter(t=>t.parentStoryId===task.id);
    if(!children.length)return {start:task.start,end:task.end,derived:false};
    return {start:Math.min(...children.map(t=>t.start)),end:Math.max(...children.map(t=>t.end)),derived:true};
  }
  function moveWorkingTaskDates(tasks,origins,delta,slots){
    const parents=new Set(tasks.filter(t=>t.parentStoryId).map(t=>t.parentStoryId));
    const live=new Set(tasks.filter(t=>t.parentStoryId||!parents.has(t.id)).map(t=>t.id)),selected=origins.filter(t=>live.has(t.id)).map(t=>({...t,range:workingRange(t.start,t.end,slots)}));
    if(!selected.length||!slots.length)return tasks;
    const d=Math.max(-Math.min(...selected.map(t=>t.range.start)),Math.min(slots.length-1-Math.max(...selected.map(t=>t.range.end)),Math.round(delta)));
    const dates=new Map(selected.map(t=>[t.id,d===0?{start:t.start,end:t.end}:{start:slots[t.range.start+d],end:slots[t.range.end+d]}]));
    return tasks.map(t=>{const next=dates.get(t.id);return next&&(t.start!==next.start||t.end!==next.end)?{...t,...next}:t;});
  }
  function resizeWorkingTaskDates(start,end,edge,delta,slots){
    if(!delta||!slots.length)return {start,end};
    const range=workingRange(start,end,slots);
    const from=edge==='left'?Math.max(0,Math.min(range.end,range.start+delta)):range.start;
    const to=edge==='right'?Math.max(range.start,Math.min(slots.length-1,range.end+delta)):range.end;
    return {start:slots[from],end:slots[to]};
  }
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function pathValue(entity,path){return path.reduce((value,key)=>value?.[key],entity?.payload);}
  function undoChanges(before,after){
    return diffEntities(before,after).map(op=>{
      const old=before.get(op.id),next=after.get(op.id),lifecycle=!old||old.deleted!==next.deleted;
      const inverse=op.patches.map(p=>{const value=pathValue(old,p.path);return value===undefined?{path:p.path,remove:true}:{path:p.path,value};});
      return {id:op.id,kind:op.kind,expected_deleted:next.deleted,
        ...(lifecycle?{expected_payload:structuredClone(next.payload)}:{}),
        checks:lifecycle?[]:op.patches.map(p=>{const value=pathValue(next,p.path);return value===undefined?{path:p.path,missing:true}:{path:p.path,value};}),
        action:!old?'delete':old.deleted?'delete':next.deleted?'restore':'patch',patches:!old?[]:inverse};
    });
  }
  class UndoHistory {
    constructor(limit=5){this.limit=limit;this.entries=[];this.key=null;}
    end(){this.key=null;}
    record(before,after,key=null){
      const changes=undoChanges(before,after);if(!changes.length)return;
      const last=this.entries.at(-1);
      const canMerge=key&&key===this.key&&last&&!last.operation&&changes.every(change=>{
        const previous=last.changes.find(c=>c.id===change.id);
        return !change.expected_payload&&(!previous||(!previous.expected_payload&&previous.checks.every(check=>{
          const value=pathValue(before.get(change.id),check.path);return check.missing?value===undefined:equal(value,check.value);
        })));
      });
      if(canMerge){
        for(const change of changes){
          const previous=last.changes.find(c=>c.id===change.id);
          if(!previous){last.changes.push(change);continue;}
          for(let i=0;i<change.checks.length;i++){
            const check=change.checks[i],index=previous.checks.findIndex(c=>equal(c.path,check.path));
            if(index<0){previous.checks.push(check);previous.patches.push(change.patches[i]);}else previous.checks[index]=check;
          }
        }
      }else{this.entries.push({changes});if(this.entries.length>this.limit)this.entries.shift();}
      this.key=key;
    }
    peek(){return this.entries.at(-1);}
    pop(){this.key=null;return this.entries.pop();}
  }
  const api={toEntities,diffEntities,applyOperation,toPlan,groupProductTasks,groupEpicTasks,reorderProductTasks,UndoHistory,undoChanges,summarizeProducts,taskRange,moveTaskDates,workingRange,moveWorkingTaskDates,resizeWorkingTaskDates,storyTimeframe,priorityKey,storyTypes,storyTypeKey};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TrackerSyncCore=api;
})(globalThis);
