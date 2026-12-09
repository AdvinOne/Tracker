(function(root){
  const core=root.TrackerBacklogCore,$=id=>document.getElementById(id),main=document.querySelector('main');
  const productKey='rhythm-backlog-product-v1',priorityKey='rhythm-backlog-priorities-v1';
  const palette=['#739653','#638bb8','#a578b4','#c79846','#57a49a','#c57e80','#8d8fab'];
  let plan={products:[],epics:[]},activeProduct=null,hiddenPriorities=new Set(),cloud=null,ready=!root.SharedTracker,detailId=null,draftEffort=0,routeHandled=null,editingProductId=null,recentDeletedProductId=null;
  try{
    activeProduct=localStorage.getItem(productKey);
    const saved=JSON.parse(localStorage.getItem(priorityKey));
    if(Array.isArray(saved))hiddenPriorities=new Set(saved.filter(v=>core.codes.includes(v)));
  }catch{}
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const liveProducts=()=>plan.products.filter(p=>!p.deleted);
  const findEpic=id=>plan.epics.find(e=>e.id===id&&!e.deleted&&liveProducts().some(p=>p.id===e.productId));
  // Planning is derived from stable catalog references, never stored as a second status.
  let planningFlags=new Map(),planningAvailable=false,planningRequest=null,planningTimer=null,planningStarted=false,planningStopped=false;
  function planningState(id){
    if(!planningAvailable)return {key:'unknown',label:'—',title:'Статус планирования пока не загружен'};
    const flags=planningFlags.get(id);
    if(!flags)return {key:'backlog',label:'Backlog',title:'Эпик не запланирован'};
    return {key:'planned',label:'Запланирован',title:flags.in_season&&flags.in_sprint?'Есть в сезоне и спринте':flags.in_season?'Есть в сезоне':'Есть в спринте'};
  }
  function planningBadge(id){
    const state=planningState(id);
    return '<span class="backlog-planning-status" data-planning-status="'+state.key+'" title="'+esc(state.title)+'" aria-label="'+esc(state.title)+'">'+state.label+'</span>';
  }
  function updatePlanningBadges(){
    for(const row of $('backlogRows').querySelectorAll('[data-backlog-epic]')){
      const badge=row.querySelector('[data-planning-status]');if(!badge)continue;const state=planningState(row.dataset.backlogEpic);
      badge.dataset.planningStatus=state.key;badge.textContent=state.label;badge.title=state.title;badge.setAttribute('aria-label',state.title);
    }
  }
  async function refreshPlanningStatus(){
    if(!planningStarted||planningStopped||!root.trackerClient?.rpc)return;
    if(planningRequest)return planningRequest;
    planningRequest=(async()=>{
      try{
        const {data,error}=await root.trackerClient.rpc('tracker_catalog_planned_epics',{p_board:root.TRACKER_CLOUD.boardId});
        if(error)throw error;
        if(planningStopped)return;
        planningFlags=new Map((data||[]).filter(row=>typeof row.epic_id==='string'&&(row.in_season||row.in_sprint)).map(row=>[row.epic_id,row]));
        planningAvailable=true;
      }catch{if(!planningStopped)planningAvailable=false;}
      finally{planningRequest=null;if(!planningStopped)updatePlanningBadges();}
    })();
    return planningRequest;
  }
  function startPlanningStatus(){
    if(!root.trackerClient?.rpc)return;
    planningStarted=true;refreshPlanningStatus();
    planningTimer=setInterval(()=>{if(document.visibilityState==='visible')refreshPlanningStatus();},30000);
  }
  window.addEventListener('online',()=>refreshPlanningStatus());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshPlanningStatus();});
  window.addEventListener('offline',()=>{planningAvailable=false;updatePlanningBadges();});
  const nextPosition=list=>Math.max(0,...list.map(e=>e.position||0))+1024;
  const options=(selected)=>core.priorities.map(([value,label])=>'<option value="'+value+'"'+(value===selected?' selected':'')+'>'+label+'</option>').join('');
  const productOptions=(selected,create=false)=>liveProducts().map(p=>'<option value="'+esc(p.id)+'"'+(p.id===selected?' selected':'')+'>'+esc(p.name)+'</option>').join('')+(create?'<option value="new"'+(selected==='new'?' selected':'')+'>＋ Новый продукт</option>':'');
  const effortLabel=value=>value?value+' из 5':'Не оценено';
  function effortDots(value,context,id=''){
    return '<div class="backlog-effort" role="group" aria-label="Effort: '+effortLabel(value)+'">'+[1,2,3,4,5].map(n=>'<button type="button" class="backlog-effort-dot'+(n<=value?' is-filled':'')+'" data-effort-context="'+context+'" data-effort="'+n+'" data-epic-id="'+esc(id)+'" aria-label="Трудозатраты '+n+' из 5" aria-pressed="'+(n===value)+'" title="'+n+' из 5"><span aria-hidden="true"></span></button>').join('')+'</div>';
  }
  function rememberView(){try{if(activeProduct)localStorage.setItem(productKey,activeProduct);else localStorage.removeItem(productKey);localStorage.setItem(priorityKey,JSON.stringify([...hiddenPriorities]));}catch{}}
  function ensureProduct(){const products=liveProducts();if(!products.some(p=>p.id===activeProduct))activeProduct=products[0]?.id??null;}
  function render(){
    ensureProduct();
    $('backlogProducts').innerHTML=liveProducts().map(p=>'<div class="backlog-product-wrap'+(p.id===activeProduct?' is-active':'')+'"><button type="button" class="backlog-product" data-backlog-product="'+esc(p.id)+'" aria-pressed="'+(p.id===activeProduct)+'"><span class="backlog-product-dot" style="background:'+esc(p.color)+'" aria-hidden="true"></span>'+esc(p.name)+'</button>'+(p.id===activeProduct?'<button type="button" class="backlog-product-settings" data-backlog-product-info="'+esc(p.id)+'" aria-label="Управление продуктом: '+esc(p.name)+'" title="Редактировать или удалить продукт">ⓘ</button>':'')+'</div>').join('');
    $('backlogPriorities').innerHTML=core.priorities.map(([value,label])=>'<button type="button" class="priority-filter" data-backlog-filter="'+value+'" aria-pressed="'+!hiddenPriorities.has(value)+'" aria-label="Показать '+(value?label:'без приоритета')+'">'+label+'</button>').join('');
    const rows=core.visibleEpics(plan,activeProduct,hiddenPriorities);
    $('backlogRows').innerHTML=rows.map(e=>'<div class="backlog-row" data-backlog-epic="'+esc(e.id)+'"><select class="backlog-priority" data-backlog-priority="'+esc(e.id)+'" data-priority="'+e.priority+'" aria-label="Приоритет эпика '+esc(e.name)+'">'+options(e.priority)+'</select><button type="button" class="backlog-epic-name" data-backlog-info="'+esc(e.id)+'">'+esc(e.name)+'</button>'+effortDots(e.effort,'row',e.id)+planningBadge(e.id)+'<button type="button" class="product-info-button backlog-info" data-backlog-info="'+esc(e.id)+'" aria-label="Информация об эпике: '+esc(e.name)+'" title="Информация об эпике">ⓘ</button></div>').join('');
    $('backlogEmpty').hidden=!!rows.length;
    $('backlogEmpty').textContent=!activeProduct?'Добавьте первый эпик и продукт.':plan.epics.some(e=>e.productId===activeProduct&&!e.deleted)?'Нет эпиков с выбранными приоритетами.':'Добавьте первый эпик для этого продукта.';
  }
  function endAction(){cloud?.endAction();}
  function persist(){cloud?.capture(plan);}
  function changeEpic(id,changes,{reveal=false}={}){
    const e=findEpic(id);if(!e)return;
    endAction();Object.assign(e,changes);
    if(reveal){activeProduct=e.productId;hiddenPriorities.delete(e.priority);rememberView();}
    persist();endAction();render();renderDetailMeta();
  }
  function renderDetailMeta(){
    const item=findEpic(detailId),meta=$('backlogInfoMeta');
    if(!item||!meta)return;
    meta.querySelector('[data-detail-product]').innerHTML=productOptions(item.productId);
    meta.querySelector('[data-detail-priority]').innerHTML=options(item.priority);
    meta.querySelector('[data-detail-priority]').dataset.priority=item.priority;
    meta.querySelector('[data-detail-effort]').innerHTML=effortDots(item.effort,'detail',item.id);
  }
  const info=new root.ProductInfo({
    fields:[['description','Описание'],['result','Результат']],
    read:id=>findEpic(id)||{},
    write:(id,field,value)=>{const item=findEpic(id);if(!item||!['description','result'].includes(field))return;item[field]=value;if(cloud)cloud.actionKey='backlog:'+id+':'+field;persist();},
    readTitle:id=>findEpic(id)?.name,
    rename:(id,name)=>{const item=findEpic(id);if(!item)return 'Эпик больше недоступен.';if(!name||name.length>120)return 'Укажите название эпика.';if(plan.epics.some(e=>e.id!==id&&e.productId===item.productId&&!e.deleted&&e.name.trim().toLocaleLowerCase('ru')===name.trim().toLocaleLowerCase('ru')))return 'Эпик с таким названием уже существует.';changeEpic(id,{name});return null;},
    end:endAction,
    closed:()=>{detailId=null;if(location.hash){history.replaceState(null,'',location.pathname+location.search);routeHandled=null;}}
  });
  const meta=document.createElement('div');meta.id='backlogInfoMeta';meta.className='story-info-context backlog-info-meta';
  meta.innerHTML='<label><span>Продукт</span><select data-detail-product aria-label="Продукт эпика"></select></label><label><span>Приоритет</span><select class="backlog-priority" data-detail-priority aria-label="Приоритет эпика"></select></label><div><span>Effort</span><div data-detail-effort></div></div>';
  info.dialog.querySelector('.product-info-heading').after(meta);
  const remove=document.createElement('button');remove.type='button';remove.className='backlog-remove-epic';remove.textContent='Удалить эпик';info.dialog.querySelector('.product-info-footer').append(remove);
  remove.onclick=()=>{const item=findEpic(detailId);if(!item)return;endAction();item.deleted=true;persist();endAction();info.close();render();notice('Эпик удалён · Ctrl/⌘+Z — отменить');};
  meta.addEventListener('change',e=>{
    if(e.target.matches('[data-detail-product]')&&liveProducts().some(p=>p.id===e.target.value)){const item=findEpic(detailId),id=e.target.value;if(item&&plan.epics.some(other=>other.id!==item.id&&other.productId===id&&!other.deleted&&other.name.trim().toLocaleLowerCase('ru')===item.name.trim().toLocaleLowerCase('ru'))){notice('В продукте уже есть эпик с таким названием.');renderDetailMeta();return;}changeEpic(detailId,{productId:id},{reveal:true});}
    if(e.target.matches('[data-detail-priority]'))changeEpic(detailId,{priority:core.priority(e.target.value)});
  });
  function openInfo(id,trigger=null,edit=false){
    const e=findEpic(id);if(!e)return;detailId=id;renderDetailMeta();info.open(id,trigger,{kind:'epic',title:e.name});if(edit)info.setEditing(true);
  }
  function setProductDeleteConfirmation(show){
    $('backlogProductDeleteConfirm').hidden=!show;$('backlogProductActions').hidden=show;
    $('editBacklogProductName').disabled=show;
    if(show){
      const item=liveProducts().find(p=>p.id===editingProductId),count=plan.epics.filter(e=>e.productId===item?.id&&!e.deleted).length;
      $('backlogProductDeleteMessage').textContent='Удалить продукт «'+(item?.name||'')+'»'+(count?' и скрыть все его эпики ('+count+')':'')+'? Это действие можно отменить.';
      $('cancelBacklogProductDelete').focus();
    }
  }
  function openProductSettings(id){
    const item=liveProducts().find(p=>p.id===id);if(!item||!ready)return;
    editingProductId=id;$('editBacklogProductName').value=item.name;$('backlogProductError').hidden=true;setProductDeleteConfirmation(false);
    $('backlogProductDialog').showModal();$('editBacklogProductName').focus();$('editBacklogProductName').select();
  }
  function closeProductSettings(){if($('backlogProductDialog').open)$('backlogProductDialog').close();editingProductId=null;}
  $('closeBacklogProduct').onclick=$('cancelBacklogProduct').onclick=closeProductSettings;
  $('backlogProductDialog').addEventListener('close',()=>{editingProductId=null;});
  $('backlogProductForm').onsubmit=e=>{
    e.preventDefault();if(!$('backlogProductDeleteConfirm').hidden)return;
    const item=liveProducts().find(p=>p.id===editingProductId),name=$('editBacklogProductName').value.trim(),fail=text=>{$('backlogProductError').textContent=text;$('backlogProductError').hidden=false;};
    if(!item)return fail('Продукт больше недоступен.');
    if(!name||name.length>80)return fail('Укажите название продукта.');
    if(liveProducts().some(p=>p.id!==item.id&&p.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru')))return fail('Продукт с таким названием уже существует.');
    if(item.name!==name){endAction();item.name=name;persist();endAction();render();renderDetailMeta();}
    closeProductSettings();
  };
  $('deleteBacklogProduct').onclick=()=>setProductDeleteConfirmation(true);
  $('cancelBacklogProductDelete').onclick=()=>setProductDeleteConfirmation(false);
  $('confirmBacklogProductDelete').onclick=()=>{
    const item=liveProducts().find(p=>p.id===editingProductId);if(!item){closeProductSettings();return;}
    endAction();item.deleted=true;recentDeletedProductId=item.id;persist();endAction();
    if(detailId&&!findEpic(detailId))info.close();
    closeProductSettings();ensureProduct();rememberView();render();notice('Продукт удалён · Ctrl/⌘+Z — отменить');
  };
  function renderDraftEffort(){$('backlogEpicEffort').innerHTML=effortDots(draftEffort,'draft');}
  function updateNewProduct(){
    const isNew=$('backlogProduct').value==='new';$('newBacklogProductField').hidden=!isNew;$('newBacklogProduct').required=isNew;
  }
  function openCreate(){
    if(!ready)return;
    const selected=activeProduct||'new';$('backlogProduct').innerHTML=productOptions(selected,true);
    $('backlogProduct').value=selected;$('newBacklogProduct').value='';updateNewProduct();
    $('backlogEpicName').value='';$('backlogEpicPriority').innerHTML=options('');draftEffort=0;renderDraftEffort();$('backlogEpicError').hidden=true;$('backlogEpicDialog').showModal();(selected==='new'?$('newBacklogProduct'):$('backlogEpicName')).focus();
  }
  function closeCreate(){if($('backlogEpicDialog').open)$('backlogEpicDialog').close();}
  $('addBacklogEpic').onclick=openCreate;$('backlogProduct').onchange=updateNewProduct;$('closeBacklogEpic').onclick=$('cancelBacklogEpic').onclick=closeCreate;
  $('backlogEpicForm').onsubmit=e=>{
    e.preventDefault();if(!ready)return;
    const name=$('backlogEpicName').value.trim(),choice=$('backlogProduct').value;
    const fail=text=>{$('backlogEpicError').textContent=text;$('backlogEpicError').hidden=false;};
    if(!name||name.length>120)return fail('Укажите название эпика.');
    let product=liveProducts().find(p=>p.id===choice);
    if(choice==='new'){
      const name=$('newBacklogProduct').value.trim();if(!name||name.length>80)return fail('Укажите название продукта.');
      product=liveProducts().find(p=>p.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru'));
      if(!product){product={id:crypto.randomUUID(),name,color:palette[liveProducts().length%palette.length],position:nextPosition(plan.products),deleted:false};plan.products.push(product);}
    }
    if(!product)return fail('Выберите продукт.');
    if(plan.epics.some(e=>e.productId===product.id&&!e.deleted&&e.name.trim().toLocaleLowerCase('ru')===name.trim().toLocaleLowerCase('ru')))return fail('Эпик с таким названием уже существует.');
    const item={id:crypto.randomUUID(),productId:product.id,name,priority:core.priority($('backlogEpicPriority').value),effort:draftEffort,description:'',position:nextPosition(plan.epics),deleted:false};
    endAction();plan.epics.push(item);activeProduct=product.id;hiddenPriorities.delete(item.priority);rememberView();persist();endAction();closeCreate();render();
    openInfo(item.id,null,true);
  };
  document.addEventListener('click',e=>{
    const settings=e.target.closest('[data-backlog-product-info]');if(settings){openProductSettings(settings.dataset.backlogProductInfo);return;}
    const p=e.target.closest('[data-backlog-product]');if(p){activeProduct=p.dataset.backlogProduct;rememberView();render();return;}
    const f=e.target.closest('[data-backlog-filter]');if(f){const v=f.dataset.backlogFilter;hiddenPriorities.has(v)?hiddenPriorities.delete(v):hiddenPriorities.add(v);rememberView();render();return;}
    const show=e.target.closest('[data-backlog-info]');if(show){openInfo(show.dataset.backlogInfo,show);return;}
    const dot=e.target.closest('[data-effort-context]');if(dot){
      const n=Number(dot.dataset.effort),context=dot.dataset.effortContext;if(!Number.isInteger(n)||n<1||n>5)return;
      if(context==='draft'){draftEffort=draftEffort===n?0:n;renderDraftEffort();return;}
      const item=findEpic(dot.dataset.epicId);if(item)changeEpic(item.id,{effort:item.effort===n?0:n});
    }
  });
  $('backlogRows').addEventListener('change',e=>{const id=e.target.dataset.backlogPriority;if(id)changeEpic(id,{priority:core.priority(e.target.value)});});
  let noticeTimer;
  function notice(text){$('undoNotice').textContent=text;$('undoNotice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('undoNotice').hidden=true,4000);}
  function openShared(){
    if(!ready||main.hidden||!location.hash||routeHandled===location.hash)return;
    const params=new URLSearchParams(location.hash.slice(1)),id=params.get('epic');if(!id)return;routeHandled=location.hash;
    const item=findEpic(id);if(!item){notice('Эпик по этой ссылке больше недоступен.');return;}
    activeProduct=item.productId;hiddenPriorities.delete(item.priority);rememberView();render();openInfo(item.id);
  }
  function applyCloudPlan(next){
    plan=next;ensureProduct();render();
    if(editingProductId&&!liveProducts().some(p=>p.id===editingProductId))closeProductSettings();
    if(detailId){if(findEpic(detailId)){info.refresh();renderDetailMeta();}else info.close();}
    return true;
  }
  function status(value){
    const labels={loading:'● Подключение…',saving:'● Сохраняется…',saved:'● Сохранено в общей базе',offline:'● Нет сети — изменения на устройстве',retrying:'● Нет связи с базой — повторяем'};
    $('saveState').textContent=labels[value]||labels.loading;$('saveState').hidden=value==='saved';$('saveState').dataset.status=value;info.status($('saveState').textContent);
    if(cloud?.ready){ready=true;main.inert=false;openShared();}
  }
  document.addEventListener('keydown',async e=>{
    if(!(e.ctrlKey||e.metaKey)||e.shiftKey||e.key.toLowerCase()!=='z'||e.target.closest('input,textarea,[contenteditable=true]')||!cloud||main.hidden)return;
    e.preventDefault();const result=await cloud.undo();if(result==='undone'&&recentDeletedProductId&&liveProducts().some(p=>p.id===recentDeletedProductId)){activeProduct=recentDeletedProductId;recentDeletedProductId=null;rememberView();render();}notice(({undone:'Действие отменено',empty:'Нет действий для отмены',conflict:'Отмена пропущена: данные уже изменились',offline:'Не удалось отменить. Проверьте связь.'})[result]||'');
  });
  for(const link of document.querySelectorAll('[data-plan-mode]'))link.addEventListener('click',async e=>{
    if(e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;if(link.getAttribute('aria-current')==='page'){e.preventDefault();return;}
    if(cloud?.pending?.length){e.preventDefault();await cloud.flush();if(cloud.pending.length){notice('Дождитесь сохранения изменений.');return;}location.href=link.href;}
  });
  window.addEventListener('hashchange',()=>{routeHandled=null;openShared();});
  window.addEventListener('tracker-auth-lost',()=>{planningStopped=true;clearInterval(planningTimer);cloud?.stop();if(info.dialog.open)info.close();closeCreate();closeProductSettings();});
  $('logoutButton').onclick=async()=>{try{$('logoutButton').disabled=true;if(cloud?.pending?.length){await cloud.flush();if(cloud.pending.length)throw new Error('Дождитесь сохранения изменений.');}await root.trackerSignOut();}catch(e){$('logoutButton').disabled=false;notice(e.message);}};
  render();
  if(root.SharedTracker){main.inert=true;root.trackerAuthReady.then(()=>{cloud=new root.SharedTracker({...root.TRACKER_CLOUD,scope:'backlog',entityTable:'tracker_backlog_entities',mutateRpc:'tracker_backlog_mutate',undoRpc:'tracker_backlog_undo',codec:core},applyCloudPlan,status);cloud.start();startPlanningStatus();});}
  else openShared();
})(globalThis);
