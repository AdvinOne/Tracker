const groups=[['PO','Product Owner'],['Тимлид','Тимлид'],['UX','Дизайн'],['Арт','Арт'],['LX','Методисты'],['FE','Фронтенд'],['BE','Бэкенд'],['QA','Тестирование'],['ML','Machine Learning']];
const team=[['sa','Сергей','Агапов','PO'],['ak','Алина','Козловцева','Тимлид'],['my','Мария','Юферова','UX'],['aa','Александра','Альбицкая','Арт'],['dg','Диляра','Голубятникова','Арт'],['fb','Феодора','Бобкова','LX'],['ad','Алена','Должкова','LX'],['as','Анастасия','Скворцова','FE'],['al','Алексей','Литвинов','FE'],['ek','Евгений','Колосков','QA'],['sg','Сабина','Грачева','QA'],['au','Андрей','Устинов','ML'],['rg','Роман','Голов','BE'],['dl','Дмитрий','Лыков','BE']].map(([id,first,last,role],i)=>({id,first,last,role,color:['#e9eddc','#eee4df','#e2e9ee','#ece4ee','#f1e7d9','#e3ece7'][i%6]}));
const $=id=>document.getElementById(id);
const year=2027;
const isSprint=new URLSearchParams(location.search).get('mode')==='sprint';
const totalSlots=isSprint?14:24,visibleSprints=isSprint?10:12,lastSlot=totalSlots-1;
const key=isSprint?'rhythm-sprint-plan-v1':'rhythm-plan-2027-v2';
const viewKey=name=>isSprint?name+'-sprint':name;
const boardConfig=isSprint?{...TRACKER_CLOUD,scope:'sprint',entityTable:'tracker_sprint_entities',mutateRpc:'tracker_sprint_mutate',undoRpc:'tracker_sprint_undo'}:TRACKER_CLOUD;
const dateISO=date=>date.toISOString().slice(0,10);
function validSprintDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T12:00:00Z');return Number.isFinite(+date)&&dateISO(date)===value&&value>='0001-01-01'&&value<='9999-12-18';
}
const sprintCadenceAnchor='2026-12-14',legacySprintStart='2026-12-07',dayMs=864e5,sprintMs=14*dayMs;
const sprintAnchorMs=Date.parse(sprintCadenceAnchor+'T12:00:00Z');
function cadenceDistance(value){return Date.parse(value+'T12:00:00Z')-sprintAnchorMs;}
function scheduledSprintStart(value){return validSprintDate(value)&&cadenceDistance(value)%sprintMs===0;}
function canonicalSprintStart(value){return value===legacySprintStart?sprintCadenceAnchor:value;}
const earliestSprintStart=dateISO(new Date(sprintAnchorMs+Math.ceil(cadenceDistance('0001-01-01')/sprintMs)*sprintMs));
const latestSprintStart=dateISO(new Date(sprintAnchorMs+Math.floor(cadenceDistance('9999-12-18')/sprintMs)*sprintMs));
function defaultSprintStart(){
  const now=new Date(),today=dateISO(new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate(),12)));
  return dateISO(new Date(sprintAnchorMs+Math.floor(cadenceDistance(today)/sprintMs)*sprintMs));
}
let sprintStart=defaultSprintStart();
if(isSprint)try{
  const stored=canonicalSprintStart(localStorage.getItem('rhythm-sprint-date-v1'));
  if(scheduledSprintStart(stored))sprintStart=stored;
  localStorage.setItem('rhythm-sprint-date-v1',sprintStart);
}catch{}
function sprintDate(offset,start=sprintStart){const date=new Date(start+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+offset);return date;}
const weekDays=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
function workingOffsets(){return Array.from({length:14},(_,i)=>i).filter(i=>![0,6].includes(sprintDate(i).getUTCDay()));}
function visibleOffsets(){return isSprint?workingOffsets():Array.from({length:visibleSprints},(_,j)=>base+j);}
function weekBreak(slots,j){return isSprint&&j>0&&slots[j]-slots[j-1]>1;}
function gridMarkup(){const slots=visibleOffsets();return slots.map((offset,j)=>`<div class="${offset===selected?'selected':''}${weekBreak(slots,j)?' week-break':''}"></div>`).join('')}
function workingWeekGroups(slots){
  const groups=[];
  for(let j=0;j<slots.length;j++){if(j===0||weekBreak(slots,j))groups.push([]);groups.at(-1).push(slots[j]);}
  return groups;
}
function workingRange(start,end,slots=workingOffsets()){return TrackerSyncCore.workingRange(start,end,slots);}
function moveDates(list,origins,delta){return isSprint?TrackerSyncCore.moveWorkingTaskDates(list,origins,delta,workingOffsets()):TrackerSyncCore.moveTaskDates(list,origins,delta,lastSlot);}

function timeframeLocked(t){return !isSprint&&t?.timeframeLocked===true;}
function isChildTask(t){return isSprint&&!!t?.parentStoryId}
function parentStory(t,list=tasks){return isChildTask(t)?list.find(story=>story.id===t.parentStoryId&&!isChildTask(story)):null;}
function childTasks(story,list=tasks){return isSprint&&story&&!isChildTask(story)?list.filter(t=>t.parentStoryId===story.id):[];}
function effectiveTimeframe(t){return isSprint?TrackerSyncCore.storyTimeframe(t,tasks):{start:t.start,end:t.end,derived:false};}
function dateEditingBlocked(t){return timeframeLocked(t)||!!(isSprint&&t&&childTasks(t).length);}
function groupTasks(list){return (isSprint?TrackerSyncCore.groupEpicTasks:TrackerSyncCore.groupProductTasks)(projectCatalogLinks(list))}

let hadLocalPlan=false,hadCloudCache=false,hasPreCloudBackup=false;
try{if(!isSprint){hadLocalPlan=!!(localStorage.getItem(key)||localStorage.getItem('rhythm-task-v1'));hadCloudCache=!!localStorage.getItem('rhythm-cloud-'+TRACKER_CLOUD.boardId)}}catch{}
const initial={id:'TASK-001',name:'Обновление личного кабинета',product:'Личный кабинет',start:0,end:1,assignments:[{id:'ek',pct:50},{id:'my',pct:90},{id:'aa',pct:30}]};
function validTask(t){return t&&typeof t.name==='string'&&typeof t.product==='string'&&Number.isInteger(t.start)&&Number.isInteger(t.end)&&t.start>=0&&t.end>=t.start&&t.end<totalSlots&&Array.isArray(t.assignments)&&(!isSprint||(validSprintDate(t.sprintStart)&&typeof t.epic==='string'&&!!t.epic.trim()&&!!t.product.trim()))}
function cleanTask(t){
  const seen=new Set(),task={...t,id:typeof t.id==='string'&&t.id?t.id:crypto.randomUUID(),year,assignments:t.assignments.filter(a=>a&&team.some(p=>p.id===a.id)&&Number.isFinite(a.pct)&&a.pct>=0&&a.pct<=100&&!seen.has(a.id)&&seen.add(a.id))};
  if(isSprint)task.sprintStart=canonicalSprintStart(task.sprintStart);
  if(isSprint||typeof task.timeframeLocked!=='boolean')delete task.timeframeLocked;
  if(!isSprint||isChildTask(task)||!TrackerSyncCore.storyTypes.includes(task.storyType))delete task.storyType;
  if(isSprint&&Object.hasOwn(task,'leader')&&!task.assignments.some(a=>a.id===task.leader))task.leader='';
  return task;
}
let tasks=[],otherSprintTasks=[],trash=[],activeTaskId=null,sprintAssignmentTaskId=null;
const sharedCatalogEnabled=!!(window.TrackerBacklogCore&&window.SharedTracker);
let catalogPlan={products:[],epics:[]},catalogCloud=null,catalogStatus='loading',planStatus='loading';
function catalogProduct(id){return catalogPlan.products.find(p=>p.id===id);}
function catalogEpic(id){return catalogPlan.epics.find(e=>e.id===id);}
function linkedEpic(t){return catalogEpic(t?.catalogEpicId);}
function taskDisplayName(t){return (!isSprint&&linkedEpic(t)?.name)||t?.name||'';}
function catalogItemForInfo(key,kind){
  if(kind==='task')return isSprint?null:linkedEpic(tasks.find(t=>t.id===key));
  if(kind==='product')return catalogProduct(key);
  const pair=parseEpicKey(key);return pair?catalogEpic(pair[1]):null;
}
function writeCatalog(item,field,value){
  if(!item||item[field]===value)return;
  if(item.deleted){showUndoNotice('Эпик или продукт архивирован.');return;}
  item[field]=value;
  if(catalogCloud?.ready){catalogCloud.actionKey='catalog:'+item.id+':'+field;catalogCloud.capture(catalogPlan);}
}
function renameCatalog(item,name){
  if(item?.deleted)return 'Эпик или продукт архивирован.';
  if(!item||!name||name.length>(item.productId?120:80))return 'Укажите корректное название.';
  const peers=item.productId?catalogPlan.epics.filter(e=>e.productId===item.productId):catalogPlan.products;
  if(peers.some(e=>e.id!==item.id&&!e.deleted&&labelMatches(e.name,name)))return 'Такое название уже существует.';
  catalogCloud?.endAction();writeCatalog(item,'name',name);catalogCloud?.endAction();renderDerived();return null;
}
function projectCatalogLinks(list){
  for(const t of list){const e=linkedEpic(t);if(e)t.catalogProductId=e.productId;else delete t.catalogProductId;}
  return list;
}
function allTasks(){return isSprint?[...otherSprintTasks,...tasks]:tasks}
function setPeriodTasks(list){
  if(isSprint){
    const stories=new Map(list.filter(t=>!isChildTask(t)).map(t=>[t.id,t]));
    for(const task of list){const parent=stories.get(task.parentStoryId);if(parent)Object.assign(task,{product:parent.product,epic:parent.epic,sprintStart:parent.sprintStart,catalogEpicId:parent.catalogEpicId});}
    tasks=list.filter(t=>t.sprintStart===sprintStart);otherSprintTasks=list.filter(t=>t.sprintStart!==sprintStart);
  }
  else tasks=list;
}
let selectedTaskIds=new Set(),selectionAnchor=null;
let productColors=new Map(),productDetails=new Map(),epicDetails=new Map(),hiddenProducts=new Set();
let productFilterSignature='';
let hiddenPriorities=new Set(),priorityPicker=null,hiddenStoryTypes=new Set();
const storyTypeOptions=[['discovery','dis','Discovery'],['delivery','del','Delivery'],['','—','Без типа']];
let sharedRouteHandled=null,focusedStoryId=null,preFocusActiveTaskId=null;
// Collapse is a personal view preference, scoped to each sprint and stable epic key.
const collapsedEpicsKey='rhythm-sprint-collapsed-epics-v1';
const collapsedEpics=new Set();
if(isSprint)try{
  const stored=JSON.parse(localStorage.getItem(collapsedEpicsKey));
  if(Array.isArray(stored))for(const id of stored)if(typeof id==='string'){
    try{const pair=JSON.parse(id);if(Array.isArray(pair)&&pair.length===2&&pair[0]===legacySprintStart){collapsedEpics.add(JSON.stringify([sprintCadenceAnchor,pair[1]]));continue;}}catch{}
    collapsedEpics.add(id);
  }
}catch{}
try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved&&Array.isArray(saved.tasks)){
    const ids=new Set();setPeriodTasks(saved.tasks.filter(validTask).map(cleanTask).filter(t=>!ids.has(t.id)&&ids.add(t.id)));
    trash=Array.isArray(saved.trash)?saved.trash.filter(x=>validTask(x.task)).map(x=>({...x,task:cleanTask(x.task)})):[];
    activeTaskId=saved.activeTaskId;
    if(saved.productColors&&typeof saved.productColors==='object')productColors=new Map(Object.entries(saved.productColors).filter(([k,v])=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)));
    if(saved.productDetails&&typeof saved.productDetails==='object')productDetails=new Map(Object.entries(saved.productDetails));
    if(isSprint&&saved.epicDetails&&typeof saved.epicDetails==='object')epicDetails=new Map(Object.entries(saved.epicDetails));
    if(Array.isArray(saved.hiddenPriorities))hiddenPriorities=new Set(saved.hiddenPriorities.filter(v=>['M','S','C','W',''].includes(v)));
    if(isSprint&&Array.isArray(saved.hiddenStoryTypes))hiddenStoryTypes=new Set(saved.hiddenStoryTypes.filter(v=>TrackerSyncCore.storyTypes.includes(v)));
    if(Array.isArray(saved.hiddenProducts))hiddenProducts=new Set(saved.hiddenProducts.filter(p=>typeof p==='string'));
  }else if(!isSprint){const legacy=JSON.parse(localStorage.getItem('rhythm-task-v1'));tasks=[cleanTask(validTask(legacy)?{...legacy,id:'TASK-001'}:structuredClone(initial))]}
}catch{if(!isSprint)tasks=[cleanTask(structuredClone(initial))]}
if(!tasks.some(t=>t.id===activeTaskId))activeTaskId=tasks[0]?.id??null;
let localPlanBeforeCloud={tasks:structuredClone(tasks),trash:[],productColors:Object.fromEntries(productColors),productDetails:Object.fromEntries(productDetails)};
try{
  const backup=isSprint?null:JSON.parse(localStorage.getItem('rhythm-pre-cloud-backup-2027'));
  if(backup&&Array.isArray(backup.tasks)){localPlanBeforeCloud=backup;hasPreCloudBackup=true;}
  else if(hadLocalPlan&&!hadCloudCache&&localPlanBeforeCloud.tasks.length){localStorage.setItem('rhythm-pre-cloud-backup-2027',JSON.stringify(localPlanBeforeCloud));hasPreCloudBackup=true;}
}catch{}
let cloud=null,cloudApplying=false,cloudDeferred=false;
let base=0,selected=isSprint?workingOffsets()[0]:0;
function currentTask(){return tasks.find(t=>t.id===activeTaskId)}
function allocationTask(){return isSprint?tasks.find(t=>t.id===sprintAssignmentTaskId):currentTask()}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function person(id){return team.find(p=>p.id===id)}
function av(p){return `<div class="avatar" style="background:${p.color}">${p.first[0]}${p.last[0]}</div>`}
const months=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const short=['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
function sprintText(i){if(isSprint){const date=sprintDate(i);return `${date.getUTCDate()} ${short[date.getUTCMonth()]} · ${weekDays[date.getUTCDay()]}`}return `${i%2?'16–'+new Date(year,Math.floor(i/2)+1,0).getDate():'1–15'} ${short[Math.floor(i/2)]} · С${i+1}`}
function persist(shared=true){
  const planTasks=allTasks();
  try{localStorage.setItem(key,JSON.stringify({year,tasks:planTasks,trash,activeTaskId,productColors:Object.fromEntries(productColors),productDetails:Object.fromEntries(productDetails),...(isSprint?{epicDetails:Object.fromEntries(epicDetails)}:{}),hiddenProducts:[...hiddenProducts],hiddenPriorities:[...hiddenPriorities],...(isSprint?{hiddenStoryTypes:[...hiddenStoryTypes]}:{})}))}catch{}
  if(shared&&cloud&&!cloudApplying){
    const input=document.activeElement,row=input?.closest('[data-task-id]');
    cloud.actionKey=input?.dataset.infoField?`${productInfo.kind}:${productInfo.product}:${input.dataset.infoField}`:input?.dataset.field?`task:${row?.dataset.taskId}:${input.dataset.field}`:input?.dataset.kind?`allocation:${allocationTask()?.id}:${input.closest('[data-person]')?.dataset.person}`:input?.dataset.productColor!==undefined?`color:${input.dataset.productColor}`:null;
    cloud.capture({tasks:planTasks,trash,productColors:Object.fromEntries(productColors),productDetails:Object.fromEntries(productDetails),...(isSprint?{epicDetails:Object.fromEntries(epicDetails)}:{})});
  }
}
function save(){persist();renderDerived()}
function loadTone(pct){
  if(pct>100){const t=Math.min(1,(pct-100)/50);return `--load-bg:hsl(6 78% ${96-t*10}%);--load-border:hsl(6 54% ${87-t*13}%);--load-fill:hsl(6 65% ${65-t*13}%);--load-text:#a64035`;}
  const t=Math.max(0,Math.min(1,(pct-70)/30));
  return `--load-bg:hsl(44 ${Math.round(t*95)}% ${100-t*10}%);--load-border:hsl(44 ${Math.round(t*65)}% ${92-t*14}%);--load-fill:hsl(44 ${Math.round(12+t*65)}% ${73-t*18}%);--load-text:${t>0.3?'#8b681b':'#53604f'}`;
}

function productKey(t){return linkedEpic(t)?.productId||t.product.trim()}
function epicKeyFor(t){return linkedEpic(t)?.id||(t.epic||'').trim()}
function productLabel(key){return catalogProduct(key)?.name||(isSprint?(productDetails.get(key)?.name||key):key)}
function epicKey(product,epic){return JSON.stringify([product,epic]);}
function parseEpicKey(key){try{const pair=JSON.parse(key);return Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==='string'&&v)?pair:null;}catch{return null;}}
function epicLabel(product,epic){return catalogEpic(epic)?.name||epicDetails.get(epicKey(product,epic))?.name||epic;}

function sameTaskGroup(a,b){return !!a&&!!b&&productKey(a)===productKey(b)&&(!isSprint||(epicKeyFor(a)===epicKeyFor(b)&&(a.parentStoryId||'')===(b.parentStoryId||'')))}
function productColor(name){
  if(catalogProduct(name))return catalogProduct(name).color;
  if(!productColors.has(name)){
    const palette=['#739653','#638bb8','#a578b4','#c79846','#57a49a','#c57e80','#8d8fab'];
    productColors.set(name,palette[productColors.size%palette.length]);
  }
  return productColors.get(name);
}
function matchesFilters(t){return !hiddenProducts.has(productKey(t))&&!hiddenPriorities.has(TrackerSyncCore.priorityKey(t))}
function visibleTask(t){
  if(!isSprint)return matchesFilters(t);
  if(focusedStoryId)return t.id===focusedStoryId||t.parentStoryId===focusedStoryId;
  const story=isChildTask(t)?parentStory(t):t;
  if(!story||hiddenStoryTypes.has(TrackerSyncCore.storyTypeKey(story)))return false;
  if(isChildTask(t))return matchesFilters(t);
  return matchesFilters(t)||childTasks(t).some(matchesFilters);
}
function epicCollapseKey(key,period=sprintStart){return JSON.stringify([period,key]);}
function epicCollapsed(key){return isSprint&&collapsedEpics.has(epicCollapseKey(key));}
function persistCollapsedEpics(){
  try{localStorage.setItem(collapsedEpicsKey,JSON.stringify([...collapsedEpics]))}catch{}
}
function setEpicCollapsed(key,collapsed){
  if(!isSprint)return;
  const id=epicCollapseKey(key);
  if(collapsed)collapsedEpics.add(id);else collapsedEpics.delete(id);
  persistCollapsedEpics();
}
function migrateEpicCollapsePreferences(list){
  if(!isSprint||!collapsedEpics.size)return;
  // The plan and catalog can arrive in either order. Consume a legacy key only
  // once we can resolve it, so subsequent syncs cannot undo a manual expansion.
  let changed=false;
  for(const t of list){
    const item=linkedEpic(t);if(!item)continue;
    const legacy=epicCollapseKey(epicKey(t.product.trim(),(t.epic||'').trim()),t.sprintStart);
    const canonical=epicCollapseKey(epicKey(item.productId,item.id),t.sprintStart);
    if(legacy===canonical||!collapsedEpics.delete(legacy))continue;
    collapsedEpics.add(canonical);changed=true;
  }
  if(changed)persistCollapsedEpics();
}
function displayedTask(t){return visibleTask(t)&&(!isSprint||!!focusedStoryId||!epicCollapsed(epicKey(productKey(t),epicKeyFor(t))));}
function resetStoryFocus(){
  if(!focusedStoryId)return;
  focusedStoryId=null;activeTaskId=preFocusActiveTaskId;preFocusActiveTaskId=null;
  selectedTaskIds.clear();selectionAnchor=null;
}
function renderStoryFocus(){
  if(!isSprint)return;
  const focused=tasks.find(t=>t.id===focusedStoryId&&!isChildTask(t));
  $('storyFocusChip').hidden=!focused;
  $('storyFocusChip').title=focused?focused.name:'';
  for(const button of document.querySelectorAll('[data-product-toggle],[data-priority-filter],[data-story-type-filter]'))button.disabled=!!focused;
}
function toggleStoryFocus(id=null){
  if(!isSprint)return;
  const story=id?tasks.find(t=>t.id===id&&!isChildTask(t)):null;
  if(id&&!story)return;
  if(!id||focusedStoryId===id){resetStoryFocus();}
  else{
    if(!focusedStoryId)preFocusActiveTaskId=activeTaskId;
    focusedStoryId=id;activeTaskId=id;selectedTaskIds.clear();selectionAnchor=null;
  }
  priorityPicker?.close();ensureVisibleSelection();renderDerived();
}
$('clearStoryFocus').onclick=()=>toggleStoryFocus();
function renderProductFilters(){
  const names=[...new Set(tasks.filter(t=>!isChildTask(t)||parentStory(t)).map(productKey))];
  const signature=JSON.stringify(names.map(name=>[name,hiddenProducts.has(name),productLabel(name)]));
  if(signature===productFilterSignature){
    for(const input of $('productFilters').querySelectorAll('[data-product-color]')){
      const color=productColor(input.dataset.productColor);
      if(document.activeElement!==input)input.value=color;
      input.closest('.product-filter').style.setProperty('--product-color',color);
    }
    return;
  }
  productFilterSignature=signature;
  $('productFilters').innerHTML=names.map(name=>`<div class="product-filter ${hiddenProducts.has(name)?'is-off':''}" style="--product-color:${productColor(name)}"><input type="color" class="product-color" data-product-color="${esc(name)}" value="${productColor(name)}" aria-label="Цвет продукта ${esc(productLabel(name)||'Без продукта')}" title="Цвет: ${esc(productLabel(name)||'Без продукта')}"><button class="product-toggle" data-product-toggle="${esc(name)}" aria-pressed="${!hiddenProducts.has(name)}" title="${esc(productLabel(name)||'Без продукта')}">${esc(productLabel(name)||'Без продукта')}</button></div>`).join('');
}
$('priorityFilters').innerHTML=TaskPriorityPicker.options.map(([code,label])=>`<button type="button" class="priority-filter" data-priority-filter="${code}" aria-pressed="${!hiddenPriorities.has(code)}" aria-label="${code?'Показать задачи '+label:'Показать задачи без приоритета'}">${label}</button>`).join('');
$('priorityFilters').addEventListener('click',e=>{
  const button=e.target.closest('[data-priority-filter]');if(!button||focusedStoryId)return;
  const code=button.dataset.priorityFilter;
  if(hiddenPriorities.has(code))hiddenPriorities.delete(code);else hiddenPriorities.add(code);
  priorityPicker?.close();ensureVisibleSelection();$('personPicker').hidden=true;renderAllocations();persist();
});
if(isSprint){
  const filters=$('storyTypeFilters');filters.hidden=false;
  filters.innerHTML=storyTypeOptions.map(([code,label,title])=>`<button type="button" class="priority-filter story-type-filter" data-story-type-filter="${code}" aria-pressed="${!hiddenStoryTypes.has(code)}" aria-label="Показать стори: ${title}" title="${title}">${label}</button>`).join('');
  filters.addEventListener('click',e=>{
    const button=e.target.closest('[data-story-type-filter]');if(!button||focusedStoryId)return;
    const code=button.dataset.storyTypeFilter;
    if(hiddenStoryTypes.has(code))hiddenStoryTypes.delete(code);else hiddenStoryTypes.add(code);
    priorityPicker?.close();ensureVisibleSelection();$('personPicker').hidden=true;renderAllocations();persist(false);
  });
}
function ensureVisibleSelection(){
  if(focusedStoryId&&!tasks.some(t=>t.id===focusedStoryId&&!isChildTask(t)))resetStoryFocus();
  if(!tasks.some(t=>t.id===activeTaskId&&displayedTask(t)))activeTaskId=tasks.find(displayedTask)?.id??null;
}
$('productFilters').addEventListener('click',e=>{
  const button=e.target.closest('[data-product-toggle]');if(!button||focusedStoryId)return;
  const name=button.dataset.productToggle;
  if(hiddenProducts.has(name))hiddenProducts.delete(name);else hiddenProducts.add(name);
  ensureVisibleSelection();$('personPicker').hidden=true;renderAllocations();persist();
});
$('productFilters').addEventListener('input',e=>{
  if(!e.target.matches('[data-product-color]')||!/^#[0-9a-f]{6}$/i.test(e.target.value))return;
  const catalogItem=catalogProduct(e.target.dataset.productColor);if(catalogItem)writeCatalog(catalogItem,'color',e.target.value);else productColors.set(e.target.dataset.productColor,e.target.value);
  e.target.closest('.product-filter').style.setProperty('--product-color',e.target.value);
  renderDerived();persist();
});

function calculateSprintLoads(taskList,members){
  // Sprint assignment percentages describe intensity during the story's working days.
  // Sum the workload in percentage-days, then divide by the sprint's working days.
  const slots=isSprint?workingOffsets():null;
  const loads=Array.from({length:isSprint?1:totalSlots},()=>({totals:Object.fromEntries(members.map(p=>[p.id,0]))}));
  for(const task of taskList){
    if(!isSprint&&!['M','S','C'].includes(TrackerSyncCore.priorityKey(task)))continue;
    if(isSprint&&(isChildTask(task)?!parentStory(task,taskList):childTasks(task,taskList).length>0))continue;
    const first=isSprint?0:task.start,last=isSprint?0:task.end;
    const weight=isSprint?workingRange(task.start,task.end,slots).count:1;
    for(let i=first;i<=last;i++)for(const a of task.assignments){
      if(Object.hasOwn(loads[i].totals,a.id))loads[i].totals[a.id]+=a.pct*weight;
    }
  }
  if(isSprint)for(const id of Object.keys(loads[0].totals))loads[0].totals[id]=Math.round(loads[0].totals[id]/slots.length*1e8)/1e8;
  return loads.map(load=>({...load,average:members.length?Object.values(load.totals).reduce((sum,pct)=>sum+pct,0)/members.length:0,overloaded:members.filter(p=>load.totals[p.id]>100)}));
}
function renderSprintIndicators(loads){
  for(const cell of $('sprints').children){
    const i=Number(cell.dataset.sprint),load=loads[i],over=load.overloaded.length>0;
    const meter=cell.querySelector('.sprint-load');
    meter.setAttribute('aria-valuenow',String(Math.min(100,Math.round(load.average))));
    meter.setAttribute('aria-valuetext',`Средняя загрузка команды ${Math.round(load.average)}%`);
    meter.style.cssText=loadTone(load.average);
    cell.querySelector('.sprint-load-fill').style.width=`${Math.min(100,load.average)}%`;
    cell.querySelector('.sprint-overload').hidden=!over;
    cell.title=`${isSprint?sprintText(i):'Спринт '+(i+1)}${over?' · Перегружены: '+load.overloaded.map(p=>p.first+' '+p.last).join(', '):''}`;
  }
}
function renderSummary(loads){
  const totals=loads[isSprint?0:selected].totals;
  $('average').innerHTML=`${Math.round(Object.values(totals).reduce((n,p)=>n+p,0)/team.length)}<small>%</small>`;
  $('teamCount').textContent=`${team.length} человек`;
  $('people').innerHTML=groups.map(([role,label])=>{const members=team.filter(p=>p.role===role);if(!members.length)return '';return `<section class="competency-group" aria-label="${label}"><div class="competency-label" title="${label}">${role}<span>${members.length}</span></div><div class="competency-people">${members.map(p=>{const pct=totals[p.id],pctText=isSprint?pct.toLocaleString('ru-RU',{maximumFractionDigits:2,useGrouping:false}):pct;return `<div class="person-card ${pct>100?'over':pct>=80?'full':''}" data-member="${p.id}" style="${loadTone(pct)}" title="${p.last} ${p.first} · ${p.role} · ${pctText}%"><span class="load-value">${pctText}%</span><b>${p.first}</b><small>${p.last}</small><div class="load-meter"><i style="width:${Math.min(100,pct)}%"></i></div></div>`}).join('')}</div></section>`}).join('');
}
function renderTimeline(){
  $('prev').disabled=isSprint?sprintStart===earliestSprintStart:base===0;$('next').disabled=isSprint?sprintStart===latestSprintStart:base===totalSlots-visibleSprints;
  const slots=visibleOffsets();
  if(isSprint){
    const groups=workingWeekGroups(slots);
    $('months').innerHTML=groups.map((week,j)=>`<div class="${j?'week-break':''}" style="grid-column:span ${week.length}">${sprintText(week[0]).split(' ·')[0]} – ${sprintText(week.at(-1)).split(' ·')[0]}</div>`).join('');
    const stops=['transparent 0%'];
    for(let j=1;j<slots.length;j++)if(weekBreak(slots,j)){const x=j/slots.length*100;stops.push(`transparent calc(${x}% - 2px)`,`#dce5d6 calc(${x}% - 2px)`,`#dce5d6 calc(${x}% + 2px)`,`transparent calc(${x}% + 2px)`);}
    stops.push('transparent 100%');document.querySelector('.timeline').style.setProperty('--week-break-gradient',`linear-gradient(to right,${stops.join(',')})`);
  }else $('months').innerHTML=Array.from({length:6},(_,i)=>`<div>${months[base/2+i]}</div>`).join('');
  $('sprints').innerHTML=slots.map((i,j)=>{const date=isSprint?sprintDate(i):null;return `<div class="sprint-cell ${selected===i?'selected':''}${weekBreak(slots,j)?' week-break':''}" data-sprint="${i}"><b title="${isSprint?sprintText(i):'Спринт '+(i+1)}">${isSprint?date.getUTCDate():'С'+(i+1)}</b><small>${isSprint?weekDays[date.getUTCDay()]:sprintText(i).split(' ·')[0]}</small>${isSprint?'':'<span class="sprint-overload" hidden role="img" aria-label="Есть участники с загрузкой больше 100%"></span><div class="sprint-load" role="progressbar" aria-label="Загрузка команды" aria-valuemin="0" aria-valuemax="100"><i class="sprint-load-fill"></i></div>'}</div>`}).join('');
  if(isSprint)$('summaryPeriod').textContent='За спринт: '+sprintText(0).split(' ·')[0]+' – '+sprintText(11).split(' ·')[0];
  else{$('summarySprint').innerHTML=Array.from({length:totalSlots},(_,i)=>`<option value="${i}">${sprintText(i)}</option>`).join('');$('summarySprint').value=selected;}
  renderRows();renderDerived();
}
function renderRows(){
  tasks=groupTasks(tasks);
  $('taskRows').innerHTML=tasks.map(t=>`<div class="task-row ${t.id===activeTaskId?'is-active':''}" data-task-id="${esc(t.id)}"><div class="task-info"><button class="task-reorder" aria-label="Изменить порядок задачи ${esc(taskDisplayName(t)||'Без названия')}" title="Перетащить в пределах продукта · Alt + ↑/↓">⠿</button><input class="task-name" data-field="name" aria-label="Название задачи" maxlength="120" value="${esc(taskDisplayName(t))}"><div class="product-line">${isSprint?'':`<span class="product-dot"></span><input data-field="product" aria-label="Продукт" placeholder="Продукт" maxlength="80" value="${esc(productLabel(productKey(t)))}" ${linkedEpic(t)?'readonly':''}>`}<span class="unassigned-label" hidden>Не назначено</span></div>${isSprint&&!isChildTask(t)?'<button type="button" class="story-focus-button" data-story-focus aria-pressed="false" aria-label="Фокус на стори" title="Фокус на стори"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3"/></svg></button>':''}${isSprint&&!isChildTask(t)?`<select class="story-type-select" data-story-type aria-label="Тип стори">${storyTypeOptions.map(([code,label,title])=>`<option value="${code}" title="${title}">${label}</option>`).join('')}</select>`:''}${!isSprint?'<button type="button" class="timeframe-lock-button" data-timeframe-lock aria-pressed="false" aria-label="Зафиксировать сроки"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="3.5" y="7" width="9" height="7" rx="1.5"/><path class="timeframe-shackle" d="M5.5 7V5a2.5 2.5 0 0 1 5 0"/><path d="M8 10v1.5"/></svg></button>':''}<button class="task-priority-button" data-task-priority aria-label="Выбрать приоритет задачи ${esc(taskDisplayName(t)||'Без названия')}" aria-haspopup="menu" aria-expanded="false" aria-controls="priorityPicker">—</button><button class="task-info-button" data-task-info aria-label="Информация о задаче: ${esc(taskDisplayName(t)||'Без названия')}" title="Информация о задаче">ⓘ</button><button class="delete-task" data-delete aria-label="Удалить задачу ${esc(taskDisplayName(t)||'Без названия')}" title="Удалить задачу">×</button></div><div class="track"><div class="grid">${gridMarkup()}</div><div class="task-bar" tabindex="0" role="slider" aria-label="Положение задачи ${esc(taskDisplayName(t)||'Без названия')}"><div class="resize-handle left" data-edge="left"></div><div class="bar-content">${isSprint?'<span class="bar-text"><strong class="bar-name"></strong><small class="bar-leader" hidden></small></span>':'<strong class="bar-name"></strong>'}<span class="bar-unassigned" hidden title="Исполнитель не назначен" aria-label="Исполнитель не назначен">!</span><span class="bar-duration"></span></div><div class="resize-handle right" data-edge="right"></div></div><div class="empty-plan" hidden>В другом периоде</div></div></div>`).join('');
  $('emptyTasks').hidden=tasks.length>0;

}
function renderProductSummaries(){
  if(isSprint){renderSprintSummaries();return;}
  const container=$('taskRows');
  if(document.activeElement?.dataset.field!=='product'){
    tasks=groupTasks(tasks);
    const taskRows=[...container.querySelectorAll('.task-row')];
    if(taskRows.some((row,i)=>row.dataset.taskId!==tasks[i]?.id)){
      const byId=new Map(taskRows.map(row=>[row.dataset.taskId,row]));
      tasks.forEach(task=>{const row=byId.get(task.id);if(row)container.append(row);});
    }
  }
  const headers=new Map([...container.querySelectorAll('.product-summary')].map(row=>[row.dataset.productSummary,row]));
  const rows=new Map([...container.querySelectorAll('.task-row')].map(row=>[row.dataset.taskId,row]));
  for(const summary of TrackerSyncCore.summarizeProducts(tasks.filter(visibleTask))){
    let row=headers.get(summary.product);
    if(!row){
      row=document.createElement('div');row.className='product-summary';row.dataset.productSummary=summary.product;
      row.innerHTML='<div class="product-summary-label"><span class="product-summary-name"></span><button type="button" class="product-info-button">ⓘ</button></div><div class="track"><div class="grid"></div><div class="product-summary-bar" role="img"><span></span></div></div>';
    }
    headers.delete(summary.product);
    const first=rows.get(summary.firstTaskId);
    if(first&&first.previousElementSibling!==row)container.insertBefore(row,first);
    row.hidden=false;row.style.setProperty('--product-color',productColor(summary.product));
    const label=productLabel(summary.product)||'Без продукта';
    row.querySelector('.product-summary-name').textContent=label;
    const info=row.querySelector('.product-info-button');info.dataset.productInfo=summary.product;
    info.setAttribute('aria-label',`Информация о продукте: ${label}`);info.title='Информация о продукте';
    row.querySelector('.product-summary-label').title=label;
    const grid=row.querySelector('.grid');
    if(grid.dataset.selected!==String(selected)||grid.dataset.base!==String(base)){
      grid.innerHTML=gridMarkup();grid.dataset.selected=selected;grid.dataset.base=base;
    }
    const bar=row.querySelector('.product-summary-bar'),from=Math.max(summary.start,base),to=Math.min(summary.end,base+visibleSprints-1);
    bar.hidden=from>to;bar.style.left=`calc(${(from-base)/visibleSprints*100}% + 5px)`;bar.style.width=`calc(${(to-from+1)/visibleSprints*100}% - 10px)`;
    bar.querySelector('span').textContent=label;
    const range=`${label}: ${sprintText(summary.start)} — ${sprintText(summary.end)}`;
    bar.setAttribute('aria-label',range);bar.title=range;
  }
  for(const row of headers.values())row.remove();
}
// Sprint rows use the same task interactions and a second read-only aggregate level.
function renderSprintSummaries(){
  const container=$('taskRows');
  tasks=groupTasks(tasks);
  const taskRows=[...container.querySelectorAll('.task-row')],rows=new Map(taskRows.map(row=>[row.dataset.taskId,row]));
  if(taskRows.some((row,i)=>row.dataset.taskId!==tasks[i]?.id))tasks.forEach(task=>{const row=rows.get(task.id);if(row)container.append(row);});
  const products=new Map([...container.querySelectorAll('[data-product-summary]')].map(row=>[row.dataset.productSummary,row]));
  const epics=new Map([...container.querySelectorAll('[data-epic-summary]')].map(row=>[row.dataset.epicSummary,row]));
  function header(map,key,product,label,list,first,isEpic){
    let row=map.get(key);
    if(!row){
      row=document.createElement('div');row.className='product-summary'+(isEpic?' epic-summary':'');
      if(isEpic)row.dataset.epicSummary=key;else row.dataset.productSummary=key;
      row.innerHTML='<div class="product-summary-label">'+(isEpic?'<button type="button" class="epic-toggle" data-epic-toggle aria-expanded="true"><span aria-hidden="true"></span></button><span class="epic-label">ЭПИК</span>':'')+'<span class="product-summary-name"></span>'+'<button type="button" class="product-info-button">ⓘ</button>'+'</div><div class="track"><div class="grid"></div><div class="product-summary-bar" role="img"><span></span></div></div>';
    }
    map.delete(key);
    if(first&&first.previousElementSibling!==row)container.insertBefore(row,first);
    row.style.setProperty('--product-color',productColor(product));
    row.querySelector('.product-summary-name').textContent=label;row.querySelector('.product-summary-label').title=label;
    if(isEpic){
      const toggle=row.querySelector('[data-epic-toggle]'),expanded=!!focusedStoryId||!epicCollapsed(key);
      toggle.disabled=!!focusedStoryId;
      toggle.dataset.epicToggle=key;toggle.setAttribute('aria-expanded',String(expanded));
      toggle.setAttribute('aria-label',(expanded?'Свернуть эпик: ':'Развернуть эпик: ')+label);
      toggle.title=expanded?'Свернуть стори':'Развернуть стори';
    }
    const info=row.querySelector('.product-info-button');
    if(info){
      if(isEpic)info.dataset.epicInfo=key;else info.dataset.productInfo=product;
      info.setAttribute('aria-label',(isEpic?'Информация об эпике: ':'Информация о продукте: ')+label);
      info.title=isEpic?'Информация об эпике':'Информация о продукте';
    }
    const grid=row.querySelector('.grid');
    const stamp=sprintStart+':'+selected;
    if(grid.dataset.stamp!==stamp){grid.innerHTML=gridMarkup();grid.dataset.stamp=stamp;}
    const slots=workingOffsets(),ranges=list.map(effectiveTimeframe),start=Math.min(...ranges.map(t=>t.start)),end=Math.max(...ranges.map(t=>t.end)),bar=row.querySelector('.product-summary-bar'),projected=workingRange(start,end,slots);
    bar.style.left=`calc(${projected.start/visibleSprints*100}% + 5px)`;bar.style.width=`calc(${(projected.end-projected.start+1)/visibleSprints*100}% - 10px)`;
    bar.querySelector('span').textContent=label;
    const range=projected.count?`${label}: ${sprintText(slots[projected.start])} — ${sprintText(slots[projected.end])}`:`${label}: только выходные`;bar.setAttribute('aria-label',range);bar.title=range;
    return row;
  }
  const visible=tasks.filter(visibleTask),byProduct=new Map();
  for(const task of visible){const product=productKey(task);if(!byProduct.has(product))byProduct.set(product,[]);byProduct.get(product).push(task);}
  for(const [product,list] of byProduct){
    const byEpic=new Map();
    for(const task of list){const epic=epicKeyFor(task);if(!byEpic.has(epic))byEpic.set(epic,[]);byEpic.get(epic).push(task);}
    let firstEpic=null;
    for(const [epic,sub] of byEpic){
      const row=header(epics,epicKey(product,epic),product,epicLabel(product,epic),sub,rows.get(sub[0].id),true);
      if(!firstEpic)firstEpic=row;
    }
    header(products,product,product,productLabel(product),list,firstEpic,false);
  }
  for(const row of [...products.values(),...epics.values()])row.remove();
}
function renderDerived(){
  projectCatalogLinks(tasks);renderProductSummaries();
  const sprintLoads=calculateSprintLoads(tasks,team);
  renderProductFilters();renderPriorityFilters();renderStoryTypeFilters();renderStoryFocus();renderSummary(sprintLoads);if(!isSprint)renderSprintIndicators(sprintLoads);
  const visibleIds=new Set(tasks.filter(displayedTask).map(t=>t.id));
  const lastVisibleChildren=new Map();
  if(isSprint)for(const task of tasks)if(isChildTask(task)&&visibleIds.has(task.id))lastVisibleChildren.set(task.parentStoryId,task.id);
  if(isSprint&&selectionAnchor&&!visibleIds.has(selectionAnchor))selectionAnchor=null;
  selectedTaskIds=new Set([...selectedTaskIds].filter(id=>visibleIds.has(id)));
  $('clearTaskSelection').hidden=selectedTaskIds.size<2;
  $('clearTaskSelection').textContent=`Выбрано: ${selectedTaskIds.size} ×`;
  const hasLiveItems=tasks.some(t=>!isChildTask(t)||parentStory(t));
  $('emptyTasks').hidden=hasLiveItems;
  $('noMatchingTasks').hidden=!hasLiveItems||tasks.some(visibleTask);

  for(const row of $('taskRows').children){
    const t=tasks.find(t=>t.id===row.dataset.taskId);if(!t)continue;
    if(!isSprint){const name=row.querySelector('.task-name'),product=row.querySelector('[data-field=product]');if(document.activeElement!==name)name.value=taskDisplayName(t);if(product){product.readOnly=!!linkedEpic(t);if(document.activeElement!==product)product.value=productLabel(productKey(t));}}
    row.hidden=!displayedTask(t);row.style.setProperty('--product-color',productColor(productKey(t)));
    row.classList.toggle('is-active',t.id===activeTaskId);
    row.classList.toggle('is-child-task',isChildTask(t));
    row.classList.toggle('is-last-child-task',isChildTask(t)&&lastVisibleChildren.get(t.parentStoryId)===t.id);
    row.classList.toggle('has-child-tasks',childTasks(t).length>0);
    const lockButton=row.querySelector('[data-timeframe-lock]');
    if(lockButton){
      const locked=timeframeLocked(t);
      row.classList.toggle('is-timeframe-locked',locked);
      lockButton.setAttribute('aria-pressed',String(locked));
      lockButton.title=locked?'Разблокировать сроки':'Зафиксировать сроки';
      lockButton.setAttribute('aria-label',lockButton.title+': '+(taskDisplayName(t)||'Без названия'));
      lockButton.querySelector('.timeframe-shackle').setAttribute('d',locked?'M5.5 7V5a2.5 2.5 0 0 1 5 0v2':'M5.5 7V5a2.5 2.5 0 0 1 5 0');
      lockButton.hidden=!locked&&t.id!==activeTaskId;
      const bar=row.querySelector('.task-bar');
      bar.setAttribute('aria-readonly',String(locked));
      for(const handle of bar.querySelectorAll('[data-edge]'))handle.hidden=locked;
    }
    const focusButton=row.querySelector('[data-story-focus]');
    if(focusButton){
      const active=focusedStoryId===t.id;focusButton.setAttribute('aria-pressed',String(active));
      focusButton.setAttribute('aria-label',(active?'Снять фокус со стори: ':'Фокус на стори: ')+(taskDisplayName(t)||'Без названия'));
      focusButton.title=active?'Снять фокус':'Фокус на стори';
    }
    const typeSelect=row.querySelector('[data-story-type]');
    if(typeSelect){
      const type=TrackerSyncCore.storyTypeKey(t),title=storyTypeOptions.find(([code])=>code===type)[2];
      typeSelect.value=type;typeSelect.dataset.type=type;typeSelect.title=title;
      typeSelect.setAttribute('aria-label',`Тип стори ${taskDisplayName(t)||'Без названия'}: ${title}`);
    }
    row.classList.toggle('is-multiselected',selectedTaskIds.size>1&&selectedTaskIds.has(t.id));
    const unassigned=t.assignments.length===0;
    row.classList.toggle('is-unassigned',unassigned);
    row.querySelector('.unassigned-label').hidden=!unassigned;
    row.querySelector('.bar-unassigned').hidden=!unassigned;
    const frame=effectiveTimeframe(t),bar=row.querySelector('.task-bar'),slots=isSprint?workingOffsets():null,projected=isSprint?workingRange(frame.start,frame.end,slots):null;
    if(isSprint){row.classList.toggle('is-story-aggregate',frame.derived);bar.setAttribute('aria-readonly',String(frame.derived));for(const handle of bar.querySelectorAll('[data-edge]'))handle.hidden=frame.derived;}
    const from=isSprint?projected.start:Math.max(t.start,base)-base,to=isSprint?projected.end:Math.min(t.end,base+visibleSprints-1)-base;
    bar.hidden=from>to;row.querySelector('.empty-plan').hidden=from<=to;
    bar.style.left=`calc(${from/visibleSprints*100}% + 5px)`;bar.style.width=`calc(${(to-from+1)/visibleSprints*100}% - 10px)`;
    bar.querySelector('.bar-name').textContent=taskDisplayName(t)||'Без названия';bar.querySelector('.bar-duration').textContent=`${isSprint?projected.count:t.end-t.start+1} ${isSprint?'дн.':'спр.'}`;
    const weekendOnly=isSprint&&projected.count===0;row.classList.toggle('is-weekend-only',weekendOnly);
    const leader=isSprint?person(isChildTask(t)?t.assignments[0]?.id:t.leader):null;
    if(isSprint){
      const label=bar.querySelector('.bar-leader');label.textContent=leader?.first||'';label.hidden=!leader;
      bar.classList.toggle('has-leader',!!leader);
    }
    bar.setAttribute('aria-label',`Положение задачи ${taskDisplayName(t)||'Без названия'}${leader?' — '+(isChildTask(t)?'исполнитель: ':'лидер: ')+leader.first:''}${unassigned?' — исполнитель не назначен':''}${weekendOnly?' — только выходные, перенесите на рабочий день':''}`);
    if(timeframeLocked(t))bar.setAttribute('aria-label',bar.getAttribute('aria-label')+' — сроки зафиксированы');
    if(frame.derived)bar.setAttribute('aria-label',bar.getAttribute('aria-label')+' — сроки по задачам');
    bar.title=frame.derived?'Сроки определяются вложенными задачами':timeframeLocked(t)?'Сроки зафиксированы — нажмите замок слева для изменения':weekendOnly?'Сторя была запланирована только на выходные. Перенесите её на рабочий день.':unassigned?'Исполнитель не назначен':leader?(isChildTask(t)?'Исполнитель: ':'Лидер: ')+leader.first:'';
    bar.setAttribute('aria-valuemin','1');bar.setAttribute('aria-valuemax',String(isSprint?visibleSprints:totalSlots));bar.setAttribute('aria-valuenow',isSprint?projected.start+1:t.start+1);bar.setAttribute('aria-valuetext',isSprint?(weekendOnly?'Только выходные':`${sprintText(slots[projected.start])} — ${sprintText(slots[projected.end])}`):`Спринты ${t.start+1}–${t.end+1}`);
    const priority=TrackerSyncCore.priorityKey(t),priorityButton=row.querySelector('[data-task-priority]');
    priorityButton.textContent=priority||'—';priorityButton.dataset.priority=priority;
    const priorityName=TaskPriorityPicker.options.find(p=>p[0]===priority)[1];
    priorityButton.setAttribute('aria-label',`Приоритет задачи ${taskDisplayName(t)||'Без названия'}: ${priorityName}`);priorityButton.title=priorityName;
    row.querySelector('[data-task-info]').setAttribute('aria-label',`Информация о задаче: ${taskDisplayName(t)||'Без названия'}`);
    row.querySelector('[data-delete]').setAttribute('aria-label',`Удалить задачу ${taskDisplayName(t)||'Без названия'}`);
  }
  priorityPicker?.refresh();
  const assignedTask=allocationTask();
  $('selectedTaskName').textContent=taskDisplayName(assignedTask)||'Без названия';
  if(isSprint){
    const select=$('taskLeader'),single=isChildTask(assignedTask);
    select.disabled=!assignedTask;
    select.setAttribute('aria-label',single?'Исполнитель':'Лидер');
    $('leaderControl').querySelector('label').textContent=single?'Исполнитель':'Лидер';
    if(document.activeElement!==select)select.value=single?assignedTask.assignments[0]?.id||'':assignedTask?.leader||'';
    $('addPerson').hidden=single;
    for(const button of $('allocations').querySelectorAll('[data-remove]'))button.hidden=single;
    if($('storyWorkloadNote'))$('storyWorkloadNote').hidden=!assignedTask||single||!childTasks(assignedTask).length;
  }
  document.querySelector('.detail-panel').hidden=!assignedTask;
}
function renderAllocations(){
  const state=allocationTask();
  $('allocations').dataset.taskId=state?.id||'';
  if(isSprint)$('taskLeader').value=isChildTask(state)?state.assignments[0]?.id||'':state?.leader||'';
  $('allocations').innerHTML=state?groups.map(([role,label])=>{const assigned=state.assignments.filter(a=>person(a.id).role===role);if(!assigned.length)return '';return `<section class="allocation-group" aria-label="${label}"><div class="allocation-group-label">${role}</div>${assigned.map(a=>{const p=person(a.id);return `<div class="allocation-row" data-person="${a.id}"><div class="allocation-person">${av(p)}<div>${p.first} ${p.last}</div></div><div class="allocation-input"><input type="range" min="0" max="100" step="5" value="${a.pct}" data-kind="range" aria-label="Загрузка ${p.first}"><div class="percent-box"><input type="number" min="0" max="100" value="${a.pct}" data-kind="number" aria-label="Процент загрузки ${p.first}"><span>%</span></div></div><button class="remove-person" data-remove="${a.id}" aria-label="Убрать ${p.first}">×</button></div>`}).join('')}</section>`}).join(''):'';
  renderDerived();
}
function selectTask(id){if(activeTaskId===id)return;activeTaskId=id;$('personPicker').hidden=true;renderAllocations();persist()}
function selectForMove(id,event){
  if(event.shiftKey){
    const anchor=selectionAnchor||activeTaskId||id;
    selectedTaskIds=new Set([...selectedTaskIds,...TrackerSyncCore.taskRange(tasks.filter(displayedTask),anchor,id)]);
    selectionAnchor=anchor;
  }else if(event.ctrlKey||event.metaKey){
    if(selectedTaskIds.has(id))selectedTaskIds.delete(id);else selectedTaskIds.add(id);
    selectionAnchor=id;
  }else{
    if(!selectedTaskIds.has(id))selectedTaskIds=new Set([id]);
    selectionAnchor=id;
  }
  selectTask(id);renderDerived();
}
$('clearTaskSelection').onclick=()=>{selectedTaskIds.clear();selectionAnchor=activeTaskId;renderDerived();};
// Modifiers select rows without starting a resize, reorder, or text selection.
let selectionClickId=null;
$('taskRows').addEventListener('pointerdown',e=>{
  const row=e.target.closest('[data-task-id]');if(!row||e.button!==0||e.target.closest('[data-delete],[data-task-info],[data-task-priority],[data-story-focus],[data-story-type],[data-timeframe-lock]'))return;
  if(e.target.matches('input')&&document.activeElement===e.target)return;
  selectForMove(row.dataset.taskId,e);
  if(e.shiftKey||e.ctrlKey||e.metaKey){
    selectionClickId=row.dataset.taskId;e.preventDefault();e.stopImmediatePropagation();
  }else selectionClickId=null;
},true);
$('taskRows').addEventListener('click',e=>{
  if(selectionClickId&&e.target.closest('[data-task-id]')?.dataset.taskId===selectionClickId){selectionClickId=null;e.preventDefault();e.stopImmediatePropagation();}
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!drag&&!rowDrag&&!e.target.closest('dialog')){if(focusedStoryId){toggleStoryFocus();return;}selectedTaskIds.clear();selectionAnchor=activeTaskId;renderDerived();}
});
function addTask(){
  if(isSprint){toggleSprintAddMenu();return;}
  if(sharedCatalogEnabled&&catalogCloud?.ready){openStoryEditor();return;}
  const task={id:crypto.randomUUID(),year,position:Math.max(0,...tasks.map(t=>t.position||0))+1024,name:'Новая задача',product:currentTask()?.product||'',start:selected,end:selected,assignments:[]};
  hiddenProducts.delete(productKey(task));hiddenPriorities.delete(TrackerSyncCore.priorityKey(task));tasks.push(task);activeTaskId=task.id;renderRows();renderAllocations();persist();
  const row=[...$('taskRows').children].find(r=>r.dataset.taskId===task.id);row.scrollIntoView({block:'nearest',inline:'nearest'});const input=row.querySelector('.task-name');input.focus();input.select();
}
function deleteTask(id){
  const index=tasks.findIndex(t=>t.id===id);if(index<0)return;
  trash.push({task:tasks[index],index});tasks.splice(index,1);
  if(activeTaskId===id)activeTaskId=tasks[Math.min(index,tasks.length-1)]?.id??null;ensureVisibleSelection();
  $('personPicker').hidden=true;renderRows();renderAllocations();persist();
}
$('addTask').onclick=addTask;$('emptyTasks').onclick=()=>isSprint?openStoryEditor():addTask();
$('taskRows').addEventListener('click',e=>{const row=e.target.closest('[data-task-id]');if(!row)return;if(e.target.closest('[data-task-info],[data-task-priority],[data-story-focus],[data-story-type],[data-timeframe-lock]'))return;if(e.target.closest('[data-delete]')){deleteTask(row.dataset.taskId);return;}selectTask(row.dataset.taskId)});
$('taskRows').addEventListener('focusin',e=>{if(e.target.closest('[data-task-info],[data-task-priority],[data-story-focus],[data-story-type],[data-timeframe-lock]'))return;const row=e.target.closest('[data-task-id]');if(row)selectTask(row.dataset.taskId)});
$('taskRows').addEventListener('click',e=>{
  const button=e.target.closest('[data-timeframe-lock]');if(isSprint||!button)return;
  const task=tasks.find(t=>t.id===button.closest('[data-task-id]')?.dataset.taskId);if(!task)return;
  cloud?.endAction();task.timeframeLocked=!timeframeLocked(task);activeTaskId=task.id;
  renderAllocations();persist();cloud?.endAction();
});
$('taskRows').addEventListener('input',e=>{const field=e.target.dataset.field;if(!field)return;const t=tasks.find(t=>t.id===e.target.closest('[data-task-id]').dataset.taskId);if(!isSprint&&linkedEpic(t))return;t[field]=e.target.value;save()});
$('taskRows').addEventListener('focusout',e=>{if(e.target.dataset.field==='product')setTimeout(()=>renderDerived(),0);});
$('taskRows').addEventListener('change',e=>{
  if(isSprint&&e.target.matches('[data-story-type]')){
    const task=tasks.find(t=>t.id===e.target.closest('[data-task-id]')?.dataset.taskId),value=e.target.value;
    if(!task||isChildTask(task)||!TrackerSyncCore.storyTypes.includes(value)||TrackerSyncCore.storyTypeKey(task)===value)return;
    cloud?.endAction();task.storyType=value;hiddenStoryTypes.delete(value);
    ensureVisibleSelection();renderAllocations();persist();cloud?.endAction();return;
  }
  if(!isSprint&&e.target.dataset.field==='name'){
    const task=tasks.find(t=>t.id===e.target.closest('[data-task-id]')?.dataset.taskId),item=linkedEpic(task);
    if(item){const error=renameCatalog(item,e.target.value.trim());if(error)showUndoNotice(error);e.target.value=item.name;renderDerived();return;}
  }
  if(e.target.dataset.field!=='product')return;
  tasks=groupTasks(tasks);
  const rows=new Map([...$('taskRows').querySelectorAll('.task-row')].map(row=>[row.dataset.taskId,row]));
  tasks.forEach(task=>$('taskRows').append(rows.get(task.id)));
  renderDerived();persist();
});
$('allocations').addEventListener('input',e=>{if(!e.target.dataset.kind)return;const state=allocationTask();if(!state)return;const row=e.target.closest('[data-person]'),a=state.assignments.find(a=>a.id===row.dataset.person);if(!a)return;a.pct=Math.max(0,Math.min(100,Number(e.target.value)||0));for(const input of row.querySelectorAll('input'))if(input!==e.target)input.value=a.pct;save()});
$('allocations').addEventListener('change',e=>{if(e.target.dataset.kind){const a=allocationTask()?.assignments.find(a=>a.id===e.target.closest('[data-person]').dataset.person);if(a)e.target.value=a.pct;}});
$('allocations').onclick=e=>{const btn=e.target.closest('[data-remove]');if(btn){const state=allocationTask();if(!state||isChildTask(state))return;state.assignments=state.assignments.filter(a=>a.id!==btn.dataset.remove);if(isSprint&&state.leader===btn.dataset.remove)state.leader='';renderAllocations();save()}};
function assignTaskLeader(id){
  const task=allocationTask();if(!isSprint||!task||(id&&!person(id)))return;
  if(isChildTask(task)){
    if((task.assignments[0]?.id||'')===id)return;
    cloud?.endAction();task.assignments=id?[{id,pct:task.assignments[0]?.pct??50}]:[];renderAllocations();persist();cloud?.endAction();return;
  }
  if((task.leader||'')===id)return;
  cloud?.endAction();
  if(id&&!task.assignments.some(a=>a.id===id))task.assignments.push({id,pct:50});
  task.leader=id;
  $('personPicker').hidden=true;renderAllocations();persist();cloud?.endAction();
}
function options(){
  const state=allocationTask();if(!state)return;
  const q=$('personSearch').value.toLowerCase(),people=team.filter(p=>!state.assignments.some(a=>a.id===p.id)&&`${p.first} ${p.last} ${p.role}`.toLowerCase().includes(q));
  $('personOptions').innerHTML=groups.map(([role,label])=>{const members=people.filter(p=>p.role===role);if(!members.length)return '';return `<div class="picker-group-label" title="${label}">${role}</div>${members.map(p=>`<button data-add="${p.id}">${esc(p.first)} ${esc(p.last)}</button>`).join('')}`}).join('')||'<p style="padding:12px">Участники не найдены</p>';
}
$('addPerson').onclick=()=>{if(!allocationTask()||isChildTask(allocationTask()))return;$('personPicker').hidden=!$('personPicker').hidden;options();if(!$('personPicker').hidden)$('personSearch').focus()};
$('personSearch').oninput=options;
$('personOptions').onclick=e=>{const id=e.target.closest('[data-add]')?.dataset.add,state=allocationTask();if(id&&state&&!isChildTask(state)&&!state.assignments.some(a=>a.id===id)){state.assignments.push({id,pct:50});$('personPicker').hidden=true;renderAllocations();save()}};
document.addEventListener('click',e=>{if(!e.target.closest('.add-person'))$('personPicker').hidden=true});document.addEventListener('keydown',e=>{if(e.key==='Escape')$('personPicker').hidden=true});
$('summarySprint').onchange=e=>{if(isSprint)return;selected=+e.target.value;base=Math.floor(selected/visibleSprints)*visibleSprints;renderTimeline()};
$('sprints').onclick=e=>{const cell=e.target.closest('[data-sprint]');if(cell){selected=+cell.dataset.sprint;renderTimeline()}};
function updateSprintDates(){
  $('sprintStart').value=sprintStart;$('sprintEnd').value=dateISO(sprintDate(11));
}
function switchSprintPeriod(next){
  if(!isSprint)return;
  if(!scheduledSprintStart(next)){updateSprintDates();return;}
  if(next===sprintStart){updateSprintDates();return;}
  cloud?.endAction();
  resetStoryFocus();const previous=allTasks();sprintStart=next;setPeriodTasks(previous);
  selected=workingOffsets()[0];base=0;selectedTaskIds.clear();selectionAnchor=null;activeTaskId=null;
  ensureVisibleSelection();$('personPicker').hidden=true;priorityPicker?.close();updateSprintDates();
  try{localStorage.setItem('rhythm-sprint-date-v1',sprintStart)}catch{}
  renderTimeline();renderAllocations();persist(false);
}
function navigate(delta){if(isSprint){switchSprintPeriod(dateISO(sprintDate(delta)));return;}base=Math.max(0,Math.min(totalSlots-visibleSprints,base+delta));selected=base;renderTimeline()}
$('prev').onclick=()=>navigate(isSprint?-14:-visibleSprints);$('next').onclick=()=>navigate(isSprint?14:visibleSprints);
let drag=null,rowDrag=null;
function moveTaskWithinProduct(sourceId,targetId,after){
  const next=TrackerSyncCore.reorderProductTasks(tasks,sourceId,targetId,after,isSprint);
  if(next===tasks)return;
  tasks=next;renderRows();renderAllocations();persist();
}
function clearRowDrop(){
  for(const info of $('taskRows').querySelectorAll('.drop-before,.drop-after'))info.classList.remove('drop-before','drop-after');
}
function updateRowDrop(){
  if(!rowDrag?.started)return;
  clearRowDrop();rowDrag.targetId=null;
  const info=document.elementFromPoint(rowDrag.x,rowDrag.y)?.closest('.task-info');
  const row=info?.closest('[data-task-id]'),target=tasks.find(t=>t.id===row?.dataset.taskId);
  const source=tasks.find(t=>t.id===rowDrag.id);
  const allowed=target&&source&&target.id!==source.id&&sameTaskGroup(target,source);
  rowDrag.ghost.classList.toggle('is-blocked',!allowed);
  if(!allowed)return;
  const rect=info.getBoundingClientRect();rowDrag.targetId=target.id;rowDrag.after=rowDrag.y>rect.top+rect.height/2;
  info.classList.add(rowDrag.after?'drop-after':'drop-before');
}
function scrollRowDrag(){
  if(!rowDrag?.started)return;
  const scroller=document.querySelector('.timeline-scroll'),rect=scroller.getBoundingClientRect();
  if(rowDrag.x>=rect.left&&rowDrag.x<=rect.right&&rowDrag.y>=rect.top&&rowDrag.y<=rect.bottom){
    const top=rect.top+document.querySelector('.timeline-head').offsetHeight+document.querySelector('.sprint-head').offsetHeight+24;
    const speed=rowDrag.y<top?-Math.min(14,(top-rowDrag.y)/3):rowDrag.y>rect.bottom-28?Math.min(14,(rowDrag.y-rect.bottom+28)/3):0;
    if(speed){scroller.scrollTop+=speed;updateRowDrop();}
  }
  rowDrag.frame=requestAnimationFrame(scrollRowDrag);
}
function finishRowDrag(commit=false){
  if(!rowDrag)return;
  const state=rowDrag;rowDrag=null;
  cancelAnimationFrame(state.frame);state.ghost?.remove();clearRowDrop();
  document.body.classList.remove('reordering-task');
  $('taskRows').querySelector('.is-reordering')?.classList.remove('is-reordering');
  if($('taskRows').hasPointerCapture(state.pointerId))$('taskRows').releasePointerCapture(state.pointerId);
  if(commit&&state.started&&state.targetId)moveTaskWithinProduct(state.id,state.targetId,state.after);
  if(commit&&!state.started&&state.input){state.input.focus();}
  if(state.started){const grip=[...$('taskRows').children].find(r=>r.dataset.taskId===state.id)?.querySelector('.task-reorder');grip?.focus({preventScroll:true});}
  if(cloudDeferred){cloudDeferred=false;cloud?.refresh().catch(()=>{});}
}
$('taskRows').addEventListener('pointerdown',e=>{
  const info=e.target.closest('.task-info');
  if(!info||e.button!==0||e.target.closest('[data-delete],[data-task-info],[data-task-priority],[data-story-focus],[data-story-type],[data-timeframe-lock],[data-field="product"]'))return;
  // A focused title keeps normal text editing and selection.
  const input=e.target.closest('.task-name');if(input&&document.activeElement===input)return;
  const row=info.closest('[data-task-id]');selectTask(row.dataset.taskId);
  rowDrag={id:row.dataset.taskId,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,input,started:false};
  $('taskRows').setPointerCapture(e.pointerId);e.preventDefault();
});
$('taskRows').addEventListener('pointermove',e=>{
  if(!rowDrag||rowDrag.pointerId!==e.pointerId)return;
  rowDrag.x=e.clientX;rowDrag.y=e.clientY;
  if(!rowDrag.started&&Math.hypot(e.clientX-rowDrag.startX,e.clientY-rowDrag.startY)<5)return;
  e.preventDefault();
  if(!rowDrag.started){
    rowDrag.started=true;document.body.classList.add('reordering-task');
    [...$('taskRows').children].find(r=>r.dataset.taskId===rowDrag.id)?.classList.add('is-reordering');
    rowDrag.ghost=document.createElement('div');rowDrag.ghost.className='task-drag-preview';
    rowDrag.ghost.textContent=tasks.find(t=>t.id===rowDrag.id)?.name||'Без названия';
    document.body.append(rowDrag.ghost);scrollRowDrag();
  }
  rowDrag.ghost.style.left=`${e.clientX+14}px`;rowDrag.ghost.style.top=`${e.clientY+12}px`;updateRowDrop();
});
$('taskRows').addEventListener('pointerup',()=>finishRowDrag(true));
$('taskRows').addEventListener('pointercancel',()=>finishRowDrag());
$('taskRows').addEventListener('lostpointercapture',()=>finishRowDrag());
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&rowDrag){e.preventDefault();finishRowDrag();}});
$('taskRows').addEventListener('keydown',e=>{
  if(!e.target.closest('.task-reorder')||!e.altKey||e.ctrlKey||e.metaKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  const source=tasks.find(t=>t.id===e.target.closest('[data-task-id]').dataset.taskId);
  const siblings=tasks.filter(t=>sameTaskGroup(t,source)),index=siblings.indexOf(source),target=siblings[index+(e.key==='ArrowUp'?-1:1)];
  if(target){moveTaskWithinProduct(source.id,target.id,e.key==='ArrowDown');[...$('taskRows').children].find(r=>r.dataset.taskId===source.id)?.querySelector('.task-reorder').focus({preventScroll:true});}
});
$('taskRows').addEventListener('pointerdown',e=>{
  const bar=e.target.closest('.task-bar');if(!bar||e.button!==0)return;
  const t=tasks.find(t=>t.id===bar.closest('[data-task-id]').dataset.taskId);selectTask(t.id);
  if(dateEditingBlocked(t))return;
  const edge=e.target.closest('[data-edge]')?.dataset.edge;
  const ids=edge?new Set([t.id]):selectedTaskIds.has(t.id)?selectedTaskIds:new Set([t.id]);
  cloud?.endAction();
  drag={id:t.id,x:e.clientX,start:t.start,end:t.end,edge,origins:tasks.filter(t=>ids.has(t.id)&&!dateEditingBlocked(t)).map(({id,start,end})=>({id,start,end})),width:bar.closest('.track').getBoundingClientRect().width,bar,pointerId:e.pointerId};
  bar.focus();bar.setPointerCapture(e.pointerId);e.preventDefault();
});
$('taskRows').addEventListener('pointermove',e=>{
  if(!drag||drag.pointerId!==e.pointerId)return;
  const t=tasks.find(t=>t.id===drag.id);if(!t)return;
  const delta=Math.round((e.clientX-drag.x)/(drag.width/visibleSprints));
  if(isSprint&&drag.edge)Object.assign(t,TrackerSyncCore.resizeWorkingTaskDates(drag.start,drag.end,drag.edge,delta,workingOffsets()));
  else if(drag.edge==='left')t.start=Math.max(0,Math.min(drag.end,drag.start+delta));
  else if(drag.edge==='right')t.end=Math.max(drag.start,Math.min(lastSlot,drag.end+delta));
  else tasks=moveDates(tasks,drag.origins,delta);
  renderDerived();
});
function finishDrag(commit=true){
  if(!drag)return;
  const state=drag;drag=null;
  if(!commit)tasks=moveDates(tasks,state.origins,0);
  if(state.bar.hasPointerCapture(state.pointerId))state.bar.releasePointerCapture(state.pointerId);
  if(commit)save();else renderDerived();
  cloud?.endAction();
  if(cloudDeferred){cloudDeferred=false;cloud?.refresh().catch(()=>{});}
}
$('taskRows').addEventListener('pointerup',()=>finishDrag());
$('taskRows').addEventListener('pointercancel',()=>finishDrag(false));
$('taskRows').addEventListener('lostpointercapture',()=>finishDrag(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();finishDrag(false);}});
$('taskRows').addEventListener('keydown',e=>{
  if(!e.target.closest('.task-bar')||e.altKey||e.ctrlKey||e.metaKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  const id=e.target.closest('[data-task-id]').dataset.taskId;
  if(dateEditingBlocked(tasks.find(t=>t.id===id)))return;
  const ids=selectedTaskIds.has(id)?selectedTaskIds:new Set([id]);
  cloud?.endAction();
  tasks=moveDates(tasks,tasks.filter(t=>ids.has(t.id)&&!dateEditingBlocked(t)),e.key==='ArrowLeft'?-1:1);save();cloud?.endAction();
});
if(!isSprint)document.querySelector('main').classList.add('season-mode');
if(isSprint){
  document.querySelector('main').classList.add('sprint-mode');
  $('sprintDates').hidden=false;$('prev').setAttribute('aria-label','Предыдущий спринт');$('next').setAttribute('aria-label','Следующий спринт');
  $('taskColumnLabel').textContent='ПРОДУКТ / ЭПИК / СТОРЯ / ЗАДАЧА';$('addTask').textContent='＋';$('addTask').setAttribute('aria-label','Добавить сторю или задачу');$('emptyTasks').textContent='＋ Добавить первую сторю';
  document.querySelector('label[for="summarySprint"]').hidden=true;$('summarySprint').hidden=true;$('summaryPeriod').hidden=false;
  document.querySelector('.allocation-header span:nth-child(2)').textContent='ЗАГРУЗКА В ДНИ СТОРИ';
  $('leaderControl').hidden=false;
  $('taskLeader').innerHTML='<option value="">Не назначен</option>'+team.map(p=>`<option value="${p.id}">${esc(p.first+' '+p.last)}</option>`).join('');
  $('taskLeader').onchange=e=>assignTaskLeader(e.target.value);
  for(const a of document.querySelectorAll('[data-plan-mode]'))if(a.dataset.planMode==='sprint')a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  $('sprintStart').min=earliestSprintStart;$('sprintStart').max=latestSprintStart;$('sprintStart').step='14';
  updateSprintDates();
  $('sprintStart').addEventListener('change',e=>{
    const value=e.target.value;
    if(!scheduledSprintStart(value)){updateSprintDates();showUndoNotice('Выберите начало спринта по двухнедельному расписанию.');return;}
    switchSprintPeriod(value);
  });
  $('sprintEnd').addEventListener('change',updateSprintDates);
}
ensureVisibleSelection();renderTimeline();renderAllocations();persist();

const zoom={x:100,y:100};
try{const stored=JSON.parse(localStorage.getItem(viewKey('rhythm-zoom-v1')));if(stored){if(Number.isFinite(stored.x))zoom.x=Math.max(50,Math.min(300,stored.x));if(Number.isFinite(stored.y))zoom.y=Math.max(75,Math.min(250,stored.y));}}catch{}
const sheet=document.querySelector('.timeline'),sheetScroll=document.querySelector('.timeline-scroll');
const defaultTaskColumnWidth=240,minTaskColumnWidth=180,maxTaskColumnWidth=960;
const columnWidthKey=viewKey('rhythm-task-column-width-v1'),columnResize=$('taskColumnResize');
let taskColumnWidth=defaultTaskColumnWidth,columnDrag=null;
try{const stored=JSON.parse(localStorage.getItem(columnWidthKey));if(Number.isFinite(stored))taskColumnWidth=Math.max(minTaskColumnWidth,Math.min(maxTaskColumnWidth,Math.round(stored)));}catch{}
function columnWidthLimit(){return sheetScroll.clientWidth?Math.max(minTaskColumnWidth,Math.min(maxTaskColumnWidth,sheetScroll.clientWidth-100)):maxTaskColumnWidth}
function effectiveColumnWidth(){return Math.min(taskColumnWidth,columnWidthLimit())}
function sizeTimeline(){
  const column=effectiveColumnWidth();
  // Keep the sprint grid tied to the original viewport baseline, not the resized column.
  const width=column+Math.max(480,sheetScroll.clientWidth-defaultTaskColumnWidth)*zoom.x/100;
  sheet.style.setProperty('--task-column-width',`${column}px`);
  sheet.style.width=`${width}px`;
  columnResize.setAttribute('aria-valuemax',String(columnWidthLimit()));
  columnResize.setAttribute('aria-valuenow',String(column));
  columnResize.setAttribute('aria-valuetext',`${column} пикс.`);
  return width;
}
function saveColumnWidth(){try{localStorage.setItem(columnWidthKey,JSON.stringify(taskColumnWidth))}catch{}}
function setColumnWidth(width){
  taskColumnWidth=Math.max(minTaskColumnWidth,Math.min(columnWidthLimit(),Math.round(width)));
  sizeTimeline();
}
columnResize.addEventListener('pointerdown',e=>{
  if(e.button!==0||columnDrag)return;
  e.preventDefault();columnResize.focus({preventScroll:true});
  columnDrag={id:e.pointerId,x:e.clientX,width:effectiveColumnWidth(),original:taskColumnWidth};
  columnResize.setPointerCapture(e.pointerId);
  document.body.classList.add('resizing-task-column');
});
columnResize.addEventListener('pointermove',e=>{
  if(columnDrag?.id!==e.pointerId)return;
  setColumnWidth(columnDrag.width+e.clientX-columnDrag.x);
});
function finishColumnResize(commit){
  if(!columnDrag)return;
  const drag=columnDrag;columnDrag=null;
  document.body.classList.remove('resizing-task-column');
  if(columnResize.hasPointerCapture(drag.id))columnResize.releasePointerCapture(drag.id);
  if(commit)saveColumnWidth();else{taskColumnWidth=drag.original;sizeTimeline();}
}
columnResize.addEventListener('pointerup',e=>{if(columnDrag?.id===e.pointerId)finishColumnResize(true)});
for(const event of ['pointercancel','lostpointercapture'])columnResize.addEventListener(event,e=>{if(columnDrag?.id===e.pointerId)finishColumnResize(false)});
columnResize.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&columnDrag){e.preventDefault();finishColumnResize(false);return;}
  if(columnDrag||e.altKey||e.ctrlKey||e.metaKey||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const step=e.shiftKey?50:10;
  setColumnWidth(e.key==='Home'?minTaskColumnWidth:e.key==='End'?columnWidthLimit():effectiveColumnWidth()+(e.key==='ArrowRight'?step:-step));
  saveColumnWidth();
});
function applyZoom(persist=true){
  const oldWidth=sheet.offsetWidth;
  const center=oldWidth?(sheetScroll.scrollLeft+sheetScroll.clientWidth/2)/oldWidth:0;
  const width=sizeTimeline();
  sheet.style.setProperty('--row-height',`${Math.round(32*zoom.y/100)}px`);
  sheet.classList.toggle('extra-dense',zoom.y<90);
  if(Math.abs(oldWidth-width)>1&&!columnDrag)sheetScroll.scrollLeft=Math.max(0,center*width-sheetScroll.clientWidth/2);
  $('zoomX').value=zoom.x;$('zoomY').value=zoom.y;
  $('zoomXValue').textContent=`${zoom.x}%`;$('zoomYValue').textContent=`${zoom.y}%`;
  if(persist)try{localStorage.setItem(viewKey('rhythm-zoom-v1'),JSON.stringify(zoom))}catch{}
}
$('zoomX').addEventListener('input',e=>{zoom.x=+e.target.value;applyZoom()});
$('zoomY').addEventListener('input',e=>{zoom.y=+e.target.value;applyZoom()});
function resetZoom(){zoom.x=100;zoom.y=100;applyZoom();sheetScroll.scrollLeft=0;}
$('resetZoom').addEventListener('click',resetZoom);
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target.closest('input,textarea,select,[contenteditable="true"]'))return;
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Digit0','Numpad0'].includes(e.code))return;
  e.preventDefault();
  if(e.code==='Digit0'||e.code==='Numpad0'){resetZoom();return;}
  if(e.code==='ArrowLeft')zoom.x=Math.max(50,zoom.x-10);
  if(e.code==='ArrowRight')zoom.x=Math.min(300,zoom.x+10);
  if(e.code==='ArrowUp')zoom.y=Math.min(250,zoom.y+5);
  if(e.code==='ArrowDown')zoom.y=Math.max(75,zoom.y-5);
  applyZoom();
});
new ResizeObserver(()=>applyZoom(false)).observe(sheetScroll);
applyZoom(false);

let teamLoadCollapsed=true;
try{teamLoadCollapsed=localStorage.getItem(viewKey('rhythm-team-load-collapsed'))!=='false'}catch{}
function renderTeamLoadCollapse(){
  $('teamLoadBody').hidden=teamLoadCollapsed;
  $('toggleTeamLoad').setAttribute('aria-expanded',String(!teamLoadCollapsed));
  document.querySelector('.overview').classList.toggle('is-collapsed',teamLoadCollapsed);
}
$('toggleTeamLoad').addEventListener('click',()=>{
  teamLoadCollapsed=!teamLoadCollapsed;renderTeamLoadCollapse();
  try{localStorage.setItem(viewKey('rhythm-team-load-collapsed'),String(teamLoadCollapsed))}catch{}
});
renderTeamLoadCollapse();

let assigneesCollapsed=true;
try{assigneesCollapsed=localStorage.getItem(viewKey('rhythm-assignees-collapsed-v2'))!=='false'}catch{}
function renderAssigneeCollapse(){
  $('assigneesBody').hidden=assigneesCollapsed;
  $('toggleAssignees').setAttribute('aria-expanded',String(!assigneesCollapsed));
  document.querySelector('.detail-panel').classList.toggle('is-collapsed',assigneesCollapsed);
  if(assigneesCollapsed)$('personPicker').hidden=true;
}
document.querySelector('.detail-heading').addEventListener('click',()=>{
  assigneesCollapsed=!assigneesCollapsed;renderAssigneeCollapse();
  try{localStorage.setItem(viewKey('rhythm-assignees-collapsed-v2'),String(assigneesCollapsed))}catch{}
});
renderAssigneeCollapse();

let taskColumnPinned=true;
try{taskColumnPinned=localStorage.getItem(viewKey('rhythm-task-column-pinned'))!=='false'}catch{}
function renderColumnPin(){
  sheet.classList.toggle('is-column-pinned',taskColumnPinned);
  $('pinTaskColumn').setAttribute('aria-pressed',String(taskColumnPinned));
  const label=taskColumnPinned?'Открепить колонку задач':'Закрепить колонку задач';
  $('pinTaskColumn').setAttribute('aria-label',label);$('pinTaskColumn').title=label;
  $('pinTaskColumn').querySelector('.lock-shackle').setAttribute('d',taskColumnPinned?'M5 7V5a3 3 0 0 1 6 0v2':'M5 7V5a3 3 0 0 1 6 0');
}
$('pinTaskColumn').addEventListener('click',()=>{
  taskColumnPinned=!taskColumnPinned;renderColumnPin();
  try{localStorage.setItem(viewKey('rhythm-task-column-pinned'),String(taskColumnPinned))}catch{}
});
renderColumnPin();

// Transfer is explicit: a visitor's stale local cache must never replace a shared plan.
const isLocalHost=['127.0.0.1','localhost'].includes(location.hostname);
const migrationKey='rhythm-imported-'+TRACKER_CLOUD.boardId;
let canMigrate=false;
try{canMigrate=!isSprint&&isLocalHost&&hasPreCloudBackup&&localPlanBeforeCloud.tasks.length>0&&localStorage.getItem(migrationKey)!=='true'}catch{}
$('migrateLocalPlan').hidden=!canMigrate;
function syncStatus(status,source='plan'){
  if(source==='catalog')catalogStatus=status;else planStatus=status;
  if(sharedCatalogEnabled){
    const states=[planStatus,catalogStatus];status=states.includes('offline')?'offline':states.includes('retrying')?'retrying':states.includes('saving')?'saving':states.includes('loading')?'loading':'saved';
  }
  const labels={loading:'● Подключение…',saving:'● Сохраняется…',saved:'● Сохранено в общей базе',offline:'● Нет сети — изменения на устройстве',retrying:'● Нет связи с базой — повторяем'};
  $('saveState').textContent=labels[status]||labels.loading;
  $('saveState').dataset.status=status;
  $('saveState').hidden=status==='saved';
  productInfo.status(labels[status]||labels.loading);
  if(cloud?.ready&&!cloud.undoing&&(!sharedCatalogEnabled||catalogCloud?.ready)){document.querySelector('main').inert=false;openSharedDetails();}

}
function applyCloudPlan(plan){
  if(drag||rowDrag){cloudDeferred=true;return false;}
  cloudApplying=true;
  try{
    const oldIds=tasks.filter(visibleTask).map(t=>t.id).join('|');
    setPeriodTasks(projectCatalogLinks(plan.tasks.filter(validTask).map(cleanTask)));
    migrateEpicCollapsePreferences(allTasks());
    trash=plan.trash.filter(x=>validTask(x.task)).map(x=>({...x,task:cleanTask(x.task)}));
    productColors=new Map(Object.entries(plan.productColors));
    productDetails=new Map(Object.entries(plan.productDetails||{}));
    if(isSprint)epicDetails=new Map(Object.entries(plan.epicDetails||{}));
    if(productInfo.kind==='task'&&productInfo.product!==null){
      const task=tasks.find(t=>t.id===productInfo.product);
      if(task&&(!isChildTask(task)||parentStory(task))){productInfo.dialog.querySelector('h2').textContent=taskDisplayName(task)||'Без названия';renderStoryInfo(task);}else productInfo.close();
    }
    productInfo.refresh();
    ensureVisibleSelection();
    const newIds=tasks.filter(visibleTask).map(t=>t.id).join('|');
    const hasRows=[...$('taskRows').querySelectorAll('.task-row')].map(r=>r.dataset.taskId).join('|')===tasks.map(t=>t.id).join('|');
    if(!hasRows||oldIds!==newIds)renderRows();
    else for(const row of $('taskRows').querySelectorAll('.task-row')){
      const task=tasks.find(t=>t.id===row.dataset.taskId);
      for(const input of row.querySelectorAll('[data-field]'))if(document.activeElement!==input)input.value=input.dataset.field==='name'?taskDisplayName(task):input.dataset.field==='product'?productLabel(productKey(task)):task[input.dataset.field];
    }
    const editingAllocation=$('allocations').contains(document.activeElement)||(isSprint&&document.activeElement===$('taskLeader'));
    if(!editingAllocation)renderAllocations();else renderDerived();

    persist();
  }finally{cloudApplying=false;}
  return true;
}
$('migrateLocalPlan').onclick=()=>{
  if(!cloud?.ready)return;
  const merged=new Map(tasks.map(t=>[t.id,t]));
  localPlanBeforeCloud.tasks.forEach((t,index)=>merged.set(t.id,{...t,position:t.position??index*1024}));
  tasks=[...merged.values()];
  for(const [name,color] of Object.entries(localPlanBeforeCloud.productColors))productColors.set(name,color);
  for(const [name,details] of Object.entries(localPlanBeforeCloud.productDetails||{}))productDetails.set(name,details);
  activeTaskId=tasks[0]?.id??null;renderRows();renderAllocations();persist();
  canMigrate=false;$('migrateLocalPlan').hidden=true;
  try{localStorage.setItem(migrationKey,'true')}catch{}
};
if(window.TRACKER_CLOUD&&window.SharedTracker){
  document.querySelector('main').inert=true;
  trackerAuthReady.then(()=>{
    if(sharedCatalogEnabled){
      catalogCloud=new SharedTracker({...TRACKER_CLOUD,scope:'backlog',entityTable:'tracker_backlog_entities',mutateRpc:'tracker_backlog_mutate',undoRpc:'tracker_backlog_undo',codec:TrackerBacklogCore},next=>{
        catalogPlan=next;
        const planTasks=allTasks();
        for(const t of planTasks){const item=linkedEpic(t);if(!item)continue;if(hiddenProducts.has(t.product.trim())){hiddenProducts.add(item.productId);hiddenProducts.delete(t.product.trim());}}
        migrateEpicCollapsePreferences(planTasks);
        if(cloud?.ready&&!drag&&!rowDrag){projectCatalogLinks(planTasks);ensureVisibleSelection();renderAllocations();if(productInfo.dialog.open)productInfo.refresh();}
        return true;
      },status=>syncStatus(status,'catalog'));
      catalogCloud.start();
    }
    cloud=new SharedTracker(boardConfig,applyCloudPlan,syncStatus);
    cloud.start();
  });
  window.addEventListener('tracker-auth-lost',()=>{cloud?.stop();catalogCloud?.stop();document.querySelector('main').hidden=true;});
  $('logoutButton').onclick=async()=>{
    $('logoutButton').disabled=true;
    try{
      for(const tracker of [catalogCloud,cloud])if(tracker?.pending.length){await tracker.flush();if(tracker.pending.length)throw new Error('Дождитесь сохранения изменений перед выходом.');}
      await window.trackerSignOut();
    }catch(error){$('saveState').hidden=false;$('saveState').textContent=error.message;$('logoutButton').disabled=false;}
  };
}else{
  $('saveState').textContent='Общая база не подключена';
}

let undoNoticeTimer;
function showUndoNotice(message){
  $('undoNotice').textContent=message;$('undoNotice').hidden=false;
  clearTimeout(undoNoticeTimer);undoNoticeTimer=setTimeout(()=>$('undoNotice').hidden=true,4000);
}
async function undoLastAction(){
  if(!cloud||cloud.undoing||drag||rowDrag)return;
  document.querySelector('main').inert=true;
  try{
    const target=catalogCloud?.history?.peek()&&(catalogCloud.history.peek()?.timestamp||0)>=(cloud.history?.peek()?.timestamp||0)?catalogCloud:cloud;
    const result=await target.undo();
    const messages={undone:'Действие отменено',empty:'Нет действий для отмены',conflict:'Отмена пропущена: эти данные уже изменились',offline:'Не удалось отменить. Проверьте связь и попробуйте снова.'};
    if(messages[result])showUndoNotice(messages[result]);
  }finally{document.querySelector('main').inert=!cloud?.ready;}
}
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||e.code!=='KeyZ'||e.repeat)return;
  if(e.target.closest('input:not([type="range"]):not([type="color"]),textarea,select,[contenteditable="true"]'))return;
  if(document.querySelector('main').hidden)return;
  e.preventDefault();undoLastAction();
});
for(const event of ['change','focusin','pointerdown'])document.addEventListener(event,()=>{cloud?.endAction();catalogCloud?.endAction();});

const productInfo=new ProductInfo({
  read:(name,kind)=>catalogItemForInfo(name,kind)||(kind==='task'?tasks.find(t=>t.id===name)||{}:kind==='epic'?epicDetails.get(name)||{}:productDetails.get(name)||{}),
  write:(name,field,value,kind)=>{
    const shared=catalogItemForInfo(name,kind);if(shared){writeCatalog(shared,field,value);return;}
    if(kind==='task'){const task=tasks.find(t=>t.id===name);if(!task)return;task[field]=value;}
    else if(kind==='epic')epicDetails.set(name,{...epicDetails.get(name),[field]:value});
    else productDetails.set(name,{...productDetails.get(name),[field]:value});
    persist();
  },
  ...((isSprint||sharedCatalogEnabled)?{readTitle:readInfoTitle,rename:renameInfo}:{}),
  end:()=>{cloud?.endAction();catalogCloud?.endAction();},
  closed:()=>{
    if(isSprint)setSprintAssignmentContext(null);
    if(!document.querySelector('main').hidden&&(new URLSearchParams(location.hash.slice(1)).has('task')||new URLSearchParams(location.hash.slice(1)).has('product')||new URLSearchParams(location.hash.slice(1)).has('epic'))){
      history.replaceState(null,'',location.pathname+location.search);sharedRouteHandled=null;
    }
  }
});
$('taskRows').addEventListener('click',e=>{
  const focus=e.target.closest('[data-story-focus]');
  if(isSprint&&focus){toggleStoryFocus(focus.closest('[data-task-id]').dataset.taskId);return;}
  const toggle=e.target.closest('[data-epic-toggle]');
  if(isSprint&&toggle){
    if(focusedStoryId)return;
    const key=toggle.dataset.epicToggle;
    setEpicCollapsed(key,!epicCollapsed(key));
    priorityPicker?.close();ensureVisibleSelection();renderDerived();persist(false);
    return;
  }
  const button=e.target.closest('[data-product-info]');
  if(button)openProductInfo(button.dataset.productInfo,button);
  const epicButton=e.target.closest('[data-epic-info]');if(isSprint&&epicButton)openEpicInfo(epicButton.dataset.epicInfo,epicButton);
  const taskButton=e.target.closest('[data-task-info]');
  if(taskButton){const task=tasks.find(t=>t.id===taskButton.closest('[data-task-id]').dataset.taskId);if(task)openTaskInfo(task,taskButton);}
});
window.addEventListener('tracker-auth-lost',()=>productInfo.close());

function renderStoryTypeFilters(){
  if(isSprint)for(const button of $('storyTypeFilters').querySelectorAll('[data-story-type-filter]'))button.setAttribute('aria-pressed',String(!hiddenStoryTypes.has(button.dataset.storyTypeFilter)));
}
function renderPriorityFilters(){
  for(const button of $('priorityFilters').querySelectorAll('[data-priority-filter]'))button.setAttribute('aria-pressed',String(!hiddenPriorities.has(button.dataset.priorityFilter)));
}

priorityPicker=new TaskPriorityPicker({
  read:id=>tasks.find(t=>t.id===id),visible:displayedTask,end:()=>cloud?.endAction(),
  write:(id,value)=>{const task=tasks.find(t=>t.id===id);if(!task||TrackerSyncCore.priorityKey(task)===value)return;task.priority=value;ensureVisibleSelection();renderAllocations();persist();}
});
$('taskRows').addEventListener('click',e=>{
  const button=e.target.closest('[data-task-priority]');if(button)priorityPicker.open(button.closest('[data-task-id]').dataset.taskId,button);
});
window.addEventListener('tracker-auth-lost',()=>priorityPicker.close());


// In sprint mode, product and epic are reusable names scoped to the sprint board.
// The catalog also includes soft-deleted stories, so a previously used epic is reusable.
const newCatalogValue='new',catalogPrefix='existing:';
let editingStoryId=null;
function catalogTasks(){return [...allTasks(),...trash.map(entry=>entry.task)]}
function catalogProducts(){if(sharedCatalogEnabled&&catalogCloud?.ready)return catalogPlan.products.filter(p=>!p.deleted||tasks.some(t=>t.id===editingStoryId&&linkedEpic(t)?.productId===p.id)).map(p=>p.id).sort((a,b)=>productLabel(a).localeCompare(productLabel(b),'ru'));return [...new Set([...catalogTasks().map(productKey),...productColors.keys(),...productDetails.keys()].filter(Boolean))].sort((a,b)=>productLabel(a).localeCompare(productLabel(b),'ru'))}
function catalogEpics(product){
  if(sharedCatalogEnabled&&catalogCloud?.ready)return catalogPlan.epics.filter(e=>(!e.deleted||tasks.some(t=>t.id===editingStoryId&&t.catalogEpicId===e.id))&&e.productId===product).map(e=>e.id).sort((a,b)=>epicLabel(product,a).localeCompare(epicLabel(product,b),'ru'));
  const fromTasks=catalogTasks().filter(t=>productKey(t)===product).map(t=>epicKeyFor(t));
  const fromDetails=[...epicDetails.keys()].map(parseEpicKey).filter(pair=>pair&&pair[0]===product).map(pair=>pair[1]);
  return [...new Set([...fromTasks,...fromDetails].filter(Boolean))].sort((a,b)=>epicLabel(product,a).localeCompare(epicLabel(product,b),'ru'))
}
function labelMatches(a,b){return a.trim().toLocaleLowerCase('ru')===b.trim().toLocaleLowerCase('ru')}
function findCatalogKey(name,choices,label){return choices.find(key=>labelMatches(label(key),name));}
function catalogSelect(select,choices,preferred,newLabel,label=key=>key){
  select.replaceChildren();
  for(const value of choices){const option=document.createElement('option');option.value=catalogPrefix+value;option.textContent=label(value);select.append(option);}
  const option=document.createElement('option');option.value=newCatalogValue;option.textContent=newLabel;select.append(option);
  select.value=choices.includes(preferred)?catalogPrefix+preferred:choices.length?catalogPrefix+choices[0]:newCatalogValue;
}
function selectedExisting(select,choices){const key=select.value.slice(catalogPrefix.length);return select.value.startsWith(catalogPrefix)&&choices.includes(key)?key:null;}
function storyProductValue(){
  const choices=catalogProducts(),select=$('storyProduct');
  return select.value===newCatalogValue?findCatalogKey($('newStoryProduct').value,choices,productLabel):selectedExisting(select,choices);
}
function resolveCatalog(select,newInput,choices,label){
  if(select.value!==newCatalogValue)return {key:selectedExisting(select,choices)||''};
  const name=newInput.value.trim();
  const existing=findCatalogKey(name,choices,label);
  if(existing)return {key:existing};
  if(!name)return {key:''};
  // A renamed group's old key remains its stable identity. Reusing the old display name creates a distinct key.
  const key=sharedCatalogEnabled&&catalogCloud?.ready?crypto.randomUUID():choices.some(k=>labelMatches(k,name))?'@'+crypto.randomUUID():name;
  return {key,name};
}
function updateNewEpicInput(){
  const create=$('storyEpic').value===newCatalogValue;
  $('newStoryEpicField').hidden=!create;$('newStoryEpic').required=create;
}
function populateStoryEpics(preferred){
  const product=storyProductValue();catalogSelect($('storyEpic'),catalogEpics(product),preferred,'＋ Новый эпик',epic=>epicLabel(product,epic));$('newStoryEpic').value='';updateNewEpicInput();
}
function updateStoryProduct(preferred){
  const create=$('storyProduct').value===newCatalogValue;
  $('newStoryProductField').hidden=!create;$('newStoryProduct').required=create;populateStoryEpics(preferred);
}
function openStoryEditor(task=null){
  if(!isSprint&&!sharedCatalogEnabled)return;
  editingStoryId=task?.id??null;const current=currentTask(),context=task||parentStory(current)||current;
  $('storyDialogHeading').textContent=isSprint?(task?'Редактировать сторю':'Новая сторя'):(task?'Выбрать эпик':'Добавить эпик в сезон');
  catalogSelect($('storyProduct'),catalogProducts(),context?productKey(context):undefined,'＋ Новый продукт',productLabel);
  $('newStoryProduct').value='';updateStoryProduct(context?epicKeyFor(context):undefined);
  $('storyName').value=task?.name||'';$('storyError').hidden=true;
  $('storyDialog').showModal();if($('newStoryProduct').required)$('newStoryProduct').focus();else if(isSprint)$('storyName').focus();else $('storyEpic').focus();
}
let editingSprintTaskId=null;
function closeSprintAddMenu(){const menu=$('sprintAddMenu');if(menu){menu.hidden=true;$('addTask').setAttribute('aria-expanded','false');}}
function toggleSprintAddMenu(){
  const menu=$('sprintAddMenu');if(!menu)return;
  if(!menu.hidden){closeSprintAddMenu();return;}
  $('addTaskOption').disabled=!tasks.some(t=>!isChildTask(t));
  menu.hidden=false;$('addTask').setAttribute('aria-expanded','true');$('addStoryOption').focus();
}
function closeSprintTaskEditor(){if($('sprintTaskDialog')?.open)$('sprintTaskDialog').close();}
function openSprintTaskEditor(task=null){
  const stories=tasks.filter(t=>!isChildTask(t));if(!stories.length)return;
  editingSprintTaskId=task?.id??null;
  const parent=task?parentStory(task):parentStory(currentTask())||currentTask();
  $('sprintTaskHeading').textContent=task?'Редактировать задачу':'Новая задача';
  const list=$('parentStory');list.replaceChildren();
  for(const story of stories){const option=document.createElement('option');option.value=story.id;option.textContent=productLabel(productKey(story))+' / '+epicLabel(productKey(story),epicKeyFor(story))+' / '+story.name;list.append(option);}
  list.value=stories.some(t=>t.id===parent?.id)?parent.id:stories[0].id;
  $('sprintTaskName').value=task?.name||'';
  $('sprintTaskAssignee').innerHTML='<option value="">Не назначен</option>'+team.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.first+' '+p.last)+'</option>').join('');
  $('sprintTaskAssignee').value=task?.assignments[0]?.id||'';
  $('sprintTaskPercent').value=task?.assignments[0]?.pct??50;updateSprintTaskPercent();$('sprintTaskError').hidden=true;
  $('sprintTaskDialog').showModal();$('sprintTaskName').focus();
}
function updateSprintTaskPercent(){$('sprintTaskPercent').disabled=!$('sprintTaskAssignee').value;}
function saveSprintTask(e){
  e.preventDefault();
  const parent=tasks.find(t=>t.id===$('parentStory').value&&!isChildTask(t)),name=$('sprintTaskName').value.trim(),id=$('sprintTaskAssignee').value,pct=Number($('sprintTaskPercent').value);
  const fail=message=>{$('sprintTaskError').textContent=message;$('sprintTaskError').hidden=false;};
  if(!parent||!name||name.length>120||(id&&(!person(id)||!Number.isFinite(pct)||pct<0||pct>100)))return fail('Выберите сторю, укажите название и, если есть исполнитель, загрузку от 0 до 100%.');
  let task=editingSprintTaskId?tasks.find(t=>t.id===editingSprintTaskId&&isChildTask(t)):null;
  if(editingSprintTaskId&&!task)return fail('Задача больше недоступна.');
  cloud?.endAction();
  const fields={name,parentStoryId:parent.id,product:parent.product,epic:parent.epic,sprintStart:parent.sprintStart,catalogEpicId:parent.catalogEpicId,assignments:id?[{id,pct}]:[]};
  if(task)Object.assign(task,fields);
  else{task={...fields,id:crypto.randomUUID(),year,position:Math.max(0,...tasks.map(t=>t.position||0))+1024,start:selected,end:selected};tasks.push(task);}
  if(focusedStoryId&&focusedStoryId!==parent.id)resetStoryFocus();
  activeTaskId=task.id;
  if(!focusedStoryId){hiddenProducts.delete(productKey(parent));hiddenStoryTypes.delete(TrackerSyncCore.storyTypeKey(parent));hiddenPriorities.delete(TrackerSyncCore.priorityKey(task));setEpicCollapsed(epicKey(productKey(parent),epicKeyFor(parent)),false);}
  ensureVisibleSelection();closeSprintTaskEditor();renderRows();renderAllocations();persist();cloud?.endAction();
  if(productInfo.kind==='task'&&productInfo.product===task.id&&productInfo.dialog.open){productInfo.dialog.querySelector('h2').textContent=name;renderStoryInfo(task);productInfo.refresh();}
  else [...$('taskRows').querySelectorAll('.task-row')].find(row=>row.dataset.taskId===task.id)?.scrollIntoView?.({block:'nearest',inline:'nearest'});
}
function closeStoryEditor(){if($('storyDialog')?.open)$('storyDialog').close();}
function renderStoryInfo(task){
  if(!isSprint){const context=productInfo.dialog.querySelector('.season-catalog-context');if(context){context.hidden=!task;if(task)context.querySelector('b').textContent=productLabel(productKey(task));}return;}
  const meta=productInfo.dialog.querySelector('.story-info-context');if(!meta)return;
  meta.hidden=!task;
  if(task){
    meta.querySelector('[data-story-product-label]').textContent=productLabel(productKey(task));
    meta.querySelector('[data-story-epic-label]').textContent=epicLabel(productKey(task),epicKeyFor(task));
    const parent=parentStory(task);
    meta.querySelector('[data-parent-story-context]').hidden=!parent;
    meta.querySelector('[data-parent-story-label]').textContent=parent?.name||'';
  }
}
function setSprintAssignmentContext(task){
  if(!isSprint)return;
  sprintAssignmentTaskId=task?.id??null;
  $('personPicker').hidden=true;
  if(task){assigneesCollapsed=false;renderAssigneeCollapse();}
  renderAllocations();
}
function openTaskInfo(task,trigger){
  if(!isSprint&&sharedCatalogEnabled){const meta=productInfo.dialog.querySelector('.season-catalog-context');if(meta){meta.hidden=false;meta.querySelector('b').textContent=productLabel(productKey(task));}}
  renderStoryInfo(task);setSprintAssignmentContext(task);productInfo.open(task.id,trigger,{kind:'task',title:taskDisplayName(task)||'Без названия'});
}
function openProductInfo(name,trigger){const meta=productInfo.dialog.querySelector('.season-catalog-context');if(meta)meta.hidden=true;renderStoryInfo(null);setSprintAssignmentContext(null);productInfo.open(name,trigger,{title:productLabel(name)||'Без продукта'});}
function openEpicInfo(key,trigger){
  const pair=parseEpicKey(key);if(!pair)return;
  renderStoryInfo(null);setSprintAssignmentContext(null);productInfo.open(key,trigger,{kind:'epic',title:epicLabel(...pair)});
}
function readInfoTitle(key,kind){
  if(kind==='task')return taskDisplayName(tasks.find(t=>t.id===key));
  if(kind==='product')return productLabel(key);
  const pair=parseEpicKey(key);return pair?epicLabel(...pair):undefined;
}
function renameInfo(key,name,kind){
  const shared=catalogItemForInfo(key,kind);if(shared)return renameCatalog(shared,name);
  if(!name||name.length>(kind==='product'?80:120))return 'Укажите корректное название.';
  if(kind==='task'){
    const task=tasks.find(t=>t.id===key);if(!task)return 'Эта сторя больше недоступна.';
    cloud?.endAction();task.name=name;
    const input=[...$('taskRows').querySelectorAll('.task-row')].find(row=>row.dataset.taskId===key)?.querySelector('.task-name');
    if(input)input.value=name;
  }else if(kind==='product'){
    if(catalogProducts().some(k=>k!==key&&labelMatches(productLabel(k),name)))return 'Продукт с таким названием уже существует.';
    cloud?.endAction();productDetails.set(key,{...productDetails.get(key),name});
  }else if(kind==='epic'){
    const pair=parseEpicKey(key);if(!pair)return 'Эпик недоступен.';
    const [product,epic]=pair;
    if(catalogEpics(product).some(k=>k!==epic&&labelMatches(epicLabel(product,k),name)))return 'В этом продукте уже есть эпик с таким названием.';
    cloud?.endAction();epicDetails.set(key,{...epicDetails.get(key),name});
  }else return 'Не удалось изменить название.';
  renderDerived();persist();cloud?.endAction();return null;
}

if(isSprint){
  document.body.append($('storyDialogTemplate').content.cloneNode(true),$('sprintTaskTemplate').content.cloneNode(true));
  const plus=$('addTask'),menu=document.createElement('div');
  menu.id='sprintAddMenu';menu.className='sprint-add-menu';menu.hidden=true;
  menu.innerHTML='<button type="button" id="addStoryOption">Сторя</button><button type="button" id="addTaskOption">Задача</button>';
  const wrap=document.createElement('div');wrap.className='sprint-add-wrap';plus.before(wrap);wrap.append(plus,menu);
  plus.setAttribute('aria-expanded','false');plus.setAttribute('aria-controls',menu.id);
  $('addStoryOption').onclick=()=>{closeSprintAddMenu();openStoryEditor();};
  $('addTaskOption').onclick=()=>{closeSprintAddMenu();openSprintTaskEditor();};
  document.addEventListener('click',e=>{if(!e.target.closest('.sprint-add-wrap'))closeSprintAddMenu();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){closeSprintAddMenu();plus.focus();}});
  $('closeSprintTaskDialog').onclick=$('cancelSprintTaskDialog').onclick=closeSprintTaskEditor;
  $('sprintTaskDialog').addEventListener('close',()=>{editingSprintTaskId=null;});
  $('sprintTaskForm').onsubmit=saveSprintTask;
  $('sprintTaskAssignee').onchange=updateSprintTaskPercent;
  window.addEventListener('tracker-auth-lost',closeSprintTaskEditor);
  const meta=document.createElement('div');meta.className='story-info-context';meta.hidden=true;
  meta.innerHTML='<div><span>Продукт</span><b data-story-product-label></b></div><div><span>Эпик</span><b data-story-epic-label></b></div><div data-parent-story-context hidden><span>Сторя</span><b data-parent-story-label></b></div><button class="sheet-button" type="button">Изменить</button>';
  productInfo.dialog.querySelector('.product-info-heading').after(meta);
  const assignmentPanel=document.querySelector('.detail-panel');
  const workloadNote=document.createElement('p');workloadNote.id='storyWorkloadNote';workloadNote.className='story-workload-note';workloadNote.hidden=true;workloadNote.textContent='Загрузка за спринт считается по задачам этой стори.';assignmentPanel.querySelector('.allocation').prepend(workloadNote);
  assignmentPanel.classList.add('sprint-info-assignments');assignmentPanel.hidden=true;
  meta.after(assignmentPanel);
  meta.querySelector('button').onclick=()=>{const task=tasks.find(t=>t.id===productInfo.product);if(task){if(isChildTask(task))openSprintTaskEditor(task);else openStoryEditor(task);}};
}
if(isSprint||sharedCatalogEnabled){
  if(!isSprint){document.body.append($('storyDialogTemplate').content.cloneNode(true));const meta=document.createElement('div');meta.className='story-info-context season-catalog-context';meta.hidden=true;meta.innerHTML='<div><span>Продукт</span><b></b></div><button type=button class=sheet-button>Выбрать эпик</button>';productInfo.dialog.querySelector('.product-info-heading').after(meta);meta.querySelector('button').onclick=()=>{const task=tasks.find(t=>t.id===productInfo.product);if(task)openStoryEditor(task);};$('storyName').required=false;$('storyName').hidden=true;$('storyForm').querySelector('label[for=storyName]').hidden=true;}
  $('storyProduct').onchange=()=>{$('newStoryProduct').value='';updateStoryProduct();};
  $('newStoryProduct').addEventListener('change',()=>populateStoryEpics());
  $('storyEpic').onchange=()=>{updateNewEpicInput();if($('newStoryEpic').required)$('newStoryEpic').focus();};
  $('closeStoryDialog').onclick=closeStoryEditor;$('cancelStoryDialog').onclick=closeStoryEditor;
  $('storyDialog').addEventListener('close',()=>{editingStoryId=null;});
  $('storyForm').onsubmit=async e=>{
    e.preventDefault();
    const productChoice=resolveCatalog($('storyProduct'),$('newStoryProduct'),catalogProducts(),productLabel),product=productChoice.key;
    const epicChoice=resolveCatalog($('storyEpic'),$('newStoryEpic'),catalogEpics(product),epic=>epicLabel(product,epic)),epic=epicChoice.key,name=$('storyName').value.trim();
    const fail=message=>{$('storyError').textContent=message;$('storyError').hidden=false;};
    if(!product||product.length>80||(productChoice.name?.length||0)>80||!epic||epic.length>120||(epicChoice.name?.length||0)>120||(isSprint&&(!name||name.length>120))){fail(isSprint?'Укажите продукт, эпик и название стори.':'Укажите продукт и эпик.');return;}
    let task=editingStoryId?tasks.find(t=>t.id===editingStoryId):null;
    if(editingStoryId&&!task){fail('Эта запись больше недоступна.');return;}
    if(sharedCatalogEnabled&&catalogCloud?.ready){
      const submit=e.currentTarget.querySelector('button[type=submit]');if(submit.disabled)return;
      if(!isSprint&&tasks.some(t=>t.id!==task?.id&&t.catalogEpicId===epic)){fail('Этот эпик уже есть в сезоне.');return;}
      submit.disabled=true;
      try{
        catalogCloud.endAction();
        let p=catalogProduct(product),item=catalogEpic(epic);
        if(!p){p={id:product,name:productChoice.name,color:['#739653','#638bb8','#a578b4','#c79846','#57a49a','#c57e80','#8d8fab'][catalogPlan.products.length%7],position:Math.max(0,...catalogPlan.products.map(x=>x.position||0))+1024,deleted:false};catalogPlan.products.push(p);}
        if(!item){item={id:epic,productId:p.id,name:epicChoice.name,description:'',result:'',priority:'',effort:0,position:Math.max(0,...catalogPlan.epics.map(x=>x.position||0))+1024,deleted:false};catalogPlan.epics.push(item);}
        if(!p.name||!item.name||((p.deleted||item.deleted)&&task?.catalogEpicId!==item.id)||item.productId!==p.id){fail('Эпик или продукт больше недоступен.');return;}
        catalogCloud.capture(catalogPlan);catalogCloud.endAction();await catalogCloud.flush();
        if(catalogCloud.pending.length){fail('Не удалось сохранить справочник. Повторите после подключения.');return;}
        cloud?.endAction();
        const fields={product:p.name,catalogEpicId:item.id,...(isSprint?{epic:item.name,name}:{name:item.name})};
        if(task){Object.assign(task,fields);if(isSprint)for(const child of childTasks(task))Object.assign(child,{product:p.name,epic:item.name,catalogEpicId:item.id});}
        else{task={id:crypto.randomUUID(),year,position:Math.max(0,...tasks.map(t=>t.position||0))+1024,start:selected,end:selected,assignments:[],...fields,...(isSprint?{sprintStart}: {})};resetStoryFocus();tasks.push(task);hiddenPriorities.delete('');hiddenStoryTypes.delete('');}
        activeTaskId=task.id;hiddenProducts.delete(p.id);if(isSprint)setEpicCollapsed(epicKey(p.id,item.id),false);
        projectCatalogLinks(tasks);ensureVisibleSelection();closeStoryEditor();renderRows();renderAllocations();persist();cloud?.endAction();
        if(productInfo.dialog.open&&productInfo.kind==='task'&&productInfo.product===task.id){renderStoryInfo(task);productInfo.refresh();}
      }catch(error){fail('Не удалось сохранить эпик. Повторите попытку.');}finally{submit.disabled=false;}
      return;
    }
    cloud?.endAction();
    if(productChoice.name&&productChoice.name!==product)productDetails.set(product,{...productDetails.get(product),name:productChoice.name});
    if(epicChoice.name&&epicChoice.name!==epic){const key=epicKey(product,epic);epicDetails.set(key,{...epicDetails.get(key),name:epicChoice.name});}
    if(task){Object.assign(task,{name,product,epic});for(const child of childTasks(task))Object.assign(child,{product,epic});}
    else{
      task={id:crypto.randomUUID(),year,sprintStart,position:Math.max(0,...tasks.map(t=>t.position||0))+1024,name,product,epic,start:selected,end:selected,assignments:[]};
      resetStoryFocus();tasks.push(task);activeTaskId=task.id;hiddenPriorities.delete('');hiddenStoryTypes.delete('');
    }
    if(!focusedStoryId){setEpicCollapsed(epicKey(product,epic),false);hiddenProducts.delete(product);}
    ensureVisibleSelection();
    closeStoryEditor();renderRows();renderAllocations();persist();cloud?.endAction();
    if(productInfo.kind==='task'&&productInfo.product===task.id&&productInfo.dialog.open){productInfo.dialog.querySelector('h2').textContent=name;renderStoryInfo(task);productInfo.refresh();}
    else [...$('taskRows').querySelectorAll('.task-row')].find(row=>row.dataset.taskId===task.id)?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  };
  window.addEventListener('tracker-auth-lost',closeStoryEditor);
}
for(const link of document.querySelectorAll('[data-plan-mode]'))link.addEventListener('click',async e=>{
  if(e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
  if(link.getAttribute('aria-current')==='page'){e.preventDefault();return;}
  if(cloud?.pending?.length||catalogCloud?.pending?.length){
    e.preventDefault();await catalogCloud?.flush();await cloud?.flush();
    if(cloud?.pending.length||catalogCloud?.pending.length){showUndoNotice('Дождитесь сохранения изменений перед переключением.');return;}
    location.href=link.href;
  }
});


// A shared link selects a document only after authorized shared data has loaded.
function openSharedDetails(){
  if(document.querySelector('main').hidden||(window.SharedTracker&&!cloud?.ready))return;
  const hash=location.hash;
  if(!hash||hash===sharedRouteHandled)return;
  sharedRouteHandled=hash;
  const params=new URLSearchParams(hash.slice(1)),entries=[...params];
  if(entries.length!==1||!(isSprint?['task','product','epic']:['task','product']).includes(entries[0][0]))return;
  const [kind,id]=entries[0];
  if(kind==='task'){
    const task=allTasks().find(t=>t.id===id);
    if(task&&(!isChildTask(task)||parentStory(task,allTasks()))){
      if(isSprint){
        if(task.sprintStart!==sprintStart)switchSprintPeriod(task.sprintStart);
        if(focusedStoryId&&focusedStoryId!==(task.parentStoryId||task.id))toggleStoryFocus();
        const key=epicKey(productKey(task),epicKeyFor(task));
        if(epicCollapsed(key)){setEpicCollapsed(key,false);renderDerived();}
      }
      openTaskInfo(task,null);return;
    }
  }else if(kind==='epic'){
    const pair=parseEpicKey(id);if(pair){const old=allTasks().find(t=>t.product===pair[0]&&t.epic===pair[1]&&linkedEpic(t));if(old){openEpicInfo(epicKey(productKey(old),epicKeyFor(old)),null);return;}if(epicDetails.has(id)||catalogEpic(pair[1])||catalogEpics(pair[0]).includes(pair[1])){openEpicInfo(id,null);return;}}
  }else if(allTasks().some(t=>productKey(t)===id||t.product===id)||catalogProduct(id)||productDetails.has(id)||productColors.has(id)){
    const old=allTasks().find(t=>t.product===id&&linkedEpic(t));openProductInfo(old?productKey(old):id,null);return;
  }
  if(productInfo.dialog.open)productInfo.close();
  showUndoNotice('Объект по этой ссылке больше недоступен.');
}
window.addEventListener('hashchange',()=>{sharedRouteHandled=null;openSharedDetails();});
if(!window.SharedTracker)openSharedDetails();
