(function(root){
  class TaskPriorityPicker{
    static options=[['M','Must','Обязательно'],['S','Should','Желательно'],['C','Could','Если останутся ресурсы'],['W','Won’t','Не в этом сезоне'],['','—','']];
    constructor(options){
      this.options=options;this.taskId=null;this.trigger=null;
      const menu=document.createElement('div');this.menu=menu;menu.id='priorityPicker';menu.className='priority-picker';menu.hidden=true;menu.setAttribute('popover','auto');menu.setAttribute('role','menu');menu.setAttribute('aria-label','Приоритет задачи');
      menu.innerHTML=TaskPriorityPicker.options.map(([code,label,hint])=>`<button type="button" class="priority-option" role="menuitemradio" tabindex="-1" aria-checked="false" data-priority-choice="${code}" aria-label="${code?label+': '+hint:'Снять приоритет'}"><span class="priority-letter" data-priority="${code}">${code||'—'}</span>${code?`<span>${label}<small>${hint}</small></span>`:''}<span class="priority-check" aria-hidden="true" hidden>✓</span></button>`).join('');
      document.body.append(menu);
      menu.addEventListener('click',e=>{const button=e.target.closest('[data-priority-choice]');if(!button||this.taskId===null)return;const id=this.taskId;this.options.end();this.options.write(id,button.dataset.priorityChoice);this.options.end();this.close(true);});
      menu.addEventListener('keydown',e=>{
        const buttons=[...menu.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
        if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();}
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.close(true);}
        if(e.key==='Tab')this.close(true);
      });
      menu.addEventListener('toggle',e=>{if(e.newState==='closed'){menu.hidden=true;this.trigger?.setAttribute('aria-expanded','false');this.taskId=null;}});
      document.addEventListener('pointerdown',e=>{if(!menu.showPopover&&!menu.hidden&&!menu.contains(e.target)&&!e.target.closest('[data-task-priority]'))this.close();});
      document.addEventListener('scroll',e=>{if(!menu.contains(e.target))this.close();},true);
      window.addEventListener('resize',()=>this.close());
    }
    position(){if(!this.trigger||this.menu.hidden)return;const r=this.trigger.getBoundingClientRect(),height=this.menu.offsetHeight||240,width=this.menu.offsetWidth||228;this.menu.style.left=Math.max(8,Math.min(r.left,window.innerWidth-width-8))+'px';this.menu.style.top=Math.max(8,r.bottom+height+8>window.innerHeight?r.top-height-5:r.bottom+5)+'px';}
    refresh(){
      if(this.taskId===null)return;
      const task=this.options.read(this.taskId);if(!task||!this.options.visible(task)){this.close();return;}
      this.trigger=[...document.querySelectorAll('.task-row')].find(row=>row.dataset.taskId===this.taskId)?.querySelector('[data-task-priority]');
      if(!this.trigger){this.close();return;}
      this.trigger.setAttribute('aria-expanded',String(!this.menu.hidden));
      const value=root.TrackerSyncCore.priorityKey(task);
      for(const button of this.menu.querySelectorAll('[data-priority-choice]')){const checked=button.dataset.priorityChoice===value;button.setAttribute('aria-checked',String(checked));button.querySelector('.priority-check').hidden=!checked;}
      this.position();
    }
    open(id,trigger){
      this.close();this.options.end();this.taskId=id;this.trigger=trigger;this.menu.hidden=false;
      if(this.menu.showPopover)this.menu.showPopover();else this.menu.removeAttribute('popover');
      this.refresh();if(this.taskId!==null)this.menu.querySelector('[aria-checked="true"]').focus();
    }
    close(focus=false){
      const trigger=this.trigger;this.taskId=null;
      if(this.menu.hidePopover&&this.menu.matches(':popover-open'))this.menu.hidePopover();
      this.menu.hidden=true;trigger?.setAttribute('aria-expanded','false');
      if(focus&&trigger?.isConnected&&!trigger.closest('[hidden]'))trigger.focus({preventScroll:true});
    }
  }
  root.TaskPriorityPicker=TaskPriorityPicker;
})(globalThis);
