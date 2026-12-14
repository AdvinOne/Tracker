const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom'),core=require('../dist/sync-core');
const seasonKey='rhythm-plan-2027-v2',sprintKey='rhythm-sprint-plan-v1',start='2026-12-14';
const seasonPlan={tasks:[{id:'season',name:'Season task',product:'Same product',start:0,end:23,position:0,assignments:[{id:'sa',pct:80}]}],trash:[],activeTaskId:'season',productColors:{'Same product':'#ff0000'}};
const story=(id,epic,a,b,date=start,product='Same product')=>({id,name:'Story '+id,product,epic,sprintStart:date,start:a,end:b,position:Number(id.replace(/\D/g,''))*1024,assignments:[{id:'sa',pct:60}],priority:'M'});
const sprintPlan={tasks:[story('s1','Epic A',0,3),story('s2','Epic B',1,2),story('s3','Epic A',2,7),story('s4','Epic A',0,0,'2026-12-28'),story('s5','Other epic',1,4,start,'Other product')],trash:[],activeTaskId:'s1',productColors:{'Same product':'#739653','Other product':'#638bb8'}};
function setup({mode='sprint',data=sprintPlan,cloud=false,hash='',collapsed=[],storedStart=start,catalogData=null}={}){
  const dom=new JSDOM(fs.readFileSync('dist/index.html','utf8'),{url:'https://advinone.github.io/Tracker/'+(mode==='sprint'?'?mode=sprint':'')+hash,runScripts:'outside-only'}),w=dom.window,d=w.document;
  w.TRACKER_CLOUD={boardId:'test'};w.ResizeObserver=class{observe(){}};w.TextEncoder=TextEncoder;w.structuredClone=structuredClone;d.queryCommandState=()=>false;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'))}};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  const local=w.localStorage;local.setItem(seasonKey,JSON.stringify(seasonPlan));local.setItem('rhythm-sprint-date-v1',storedStart);if(data)local.setItem(sprintKey,JSON.stringify(data));local.setItem('rhythm-sprint-collapsed-epics-v1',JSON.stringify(collapsed));
  d.querySelector('main').hidden=false;
  if(cloud){
    w.trackerAuthReady=Promise.resolve();
    w.SharedTracker=class{constructor(config,change,status){this.config=config;this.change=change;this.status=status;this.ready=true;this.captures=[];this.pending=[];if(config.scope==='backlog')w.catalogShared=this;else w.shared=this;}start(){if(this.config.scope==='backlog')this.change(structuredClone(catalogData));this.status('saved');}capture(plan){this.captures.push(structuredClone(plan));}flush(){return Promise.resolve();}endAction(){}stop(){}};
  }
  for(const f of ['sync-core.js','product-info.js','priorities.js',...(catalogData?['backlog-core.js']:[]),'app.js'])w.eval(fs.readFileSync('dist/'+f,'utf8'));
  return {dom,w,d,local,q:s=>d.querySelector(s),qa:s=>[...d.querySelectorAll(s)],saved:()=>JSON.parse(local.getItem(sprintKey)),change:(element,value)=>{element.value=value;element.dispatchEvent(new w.Event('change',{bubbles:true}));},submit:()=>d.querySelector('#storyForm').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}))};
}
test('Sprint calendar keeps 14 calendar dates but shows ten workdays, with breaks between workweeks',()=>{
  const t=setup();try{
    assert.equal(t.qa('.sprint-cell').length,10);assert.equal(t.q('#sprintStart').value,start);assert.equal(t.q('#sprintEnd').value,'2026-12-25');assert.equal(t.qa('.sprint-cell.week-break').length,1);
    assert.deepEqual(t.qa('.sprint-cell').map(x=>Number(x.dataset.sprint)),[0,1,2,3,4,7,8,9,10,11]);
    assert.equal(t.qa('.task-row').length,4);assert.equal(t.q('[data-task-id="season"]'),null);assert.equal(t.q('[data-task-id="s4"]'),null);
    t.q('#next').click();assert.equal(t.q('#sprintStart').value,'2026-12-28');assert.deepEqual(t.qa('.task-row').map(x=>x.dataset.taskId),['s4']);
    t.q('#prev').click();assert.equal(t.qa('.task-row').length,4);assert.equal(t.saved().tasks.length,5);
    t.change(t.q('#sprintStart'),'2026-12-28');assert.equal(t.q('#sprintEnd').value,'2027-01-08');assert.equal(t.qa('.sprint-cell b').at(-1).textContent,'8');
    assert.equal(t.q('#sprintStart').step,'14');assert.equal(t.q('#sprintEnd').readOnly,true);
    t.change(t.q('#sprintStart'),'2026-12-07');assert.equal(t.q('#sprintStart').value,'2026-12-28');
    t.change(t.q('#sprintStart'),'2027-01-20');assert.equal(t.q('#sprintStart').value,'2026-12-28');
    t.change(t.q('#sprintEnd'),'2027-02-02');assert.equal(t.q('#sprintEnd').value,'2027-01-08');
    t.change(t.q('#sprintStart'),'2027-01-11');assert.equal(t.q('#sprintEnd').value,'2027-01-22');
    assert.equal(t.qa('.sprint-cell').length,10);assert.equal(t.qa('.sprint-cell.week-break').length,1);
    t.change(t.q('#sprintStart'),'2026-11-30');assert.equal(t.q('#sprintEnd').value,'2026-12-11');
    assert.deepEqual(JSON.parse(t.local.getItem(seasonKey)),seasonPlan);
  }finally{t.dom.window.close();}
});
test('Stories group into existing epics, create product-scoped new epics, and preserve other sprint tasks',()=>{
  const t=setup();try{
    assert.deepEqual(t.qa('#taskRows > *').map(row=>row.dataset.taskId||row.dataset.epicSummary||row.dataset.productSummary),['Same product','["Same product","Epic A"]','s1','s3','["Same product","Epic B"]','s2','Other product','["Other product","Other epic"]','s5']);
    t.q('#addTask').click();t.q('#addStoryOption').click();assert.equal(t.q('#storyProduct').value,'existing:Same product');assert.equal(t.q('#storyEpic').value,'existing:Epic A');
    t.q('#storyName').value='New story same epic';t.submit();assert.equal(t.qa('.epic-summary').length,3);assert.equal(t.qa('.task-row').length,5);
    const newTask=t.saved().tasks.find(x=>x.name==='New story same epic');assert.equal(newTask.epic,'Epic A');assert.equal(newTask.sprintStart,start);
    t.q('#addTask').click();t.q('#addStoryOption').click();t.change(t.q('#storyProduct'),'existing:Other product');assert.equal(t.q('#storyEpic').value,'existing:Other epic');assert.equal(t.qa('#storyEpic option').length,2);
    t.change(t.q('#storyEpic'),'new');t.q('#newStoryEpic').value='New epic';t.q('#storyName').value='Other story';t.submit();assert.equal(t.qa('.epic-summary').length,4);
    t.q('[data-task-id="s1"] [data-task-info]').click();t.q('.story-info-context button').click();t.change(t.q('#storyEpic'),'existing:Epic B');t.submit();t.q('.product-info-dialog .product-info-close').click();
    assert.equal(t.saved().tasks.find(x=>x.id==='s1').epic,'Epic B');
    t.q('#next').click();assert.equal(t.qa('.task-row').length,1);assert.equal(t.q('[data-task-id="s4"] .task-name').value,'Story s4');
    assert.deepEqual(JSON.parse(t.local.getItem(seasonKey)),seasonPlan);
  }finally{t.dom.window.close();}
});
test('Empty sprint starts empty and supports creating first product, epic and story',()=>{
  const t=setup({data:null});try{
    assert.equal(t.qa('.task-row').length,0);assert.equal(t.q('#emptyTasks').hidden,false);
    t.q('#emptyTasks').click();assert.equal(t.q('#newStoryProductField').hidden,false);
    t.q('#newStoryProduct').value='First product';t.q('#newStoryProduct').dispatchEvent(new t.w.Event('change',{bubbles:true}));assert.equal(t.q('#newStoryEpicField').hidden,false);
    t.q('#newStoryEpic').value='First epic';t.q('#storyName').value='First story';t.submit();
    assert.equal(t.qa('.task-row').length,1);assert.equal(t.qa('.epic-summary').length,1);assert.equal(t.saved().tasks[0].product,'First product');
  }finally{t.dom.window.close();}
});
test('Sprint workload is weighted by story working days, includes filtered stories, and preserves load on moves',()=>{
  const t=setup(),season=setup({mode:'season'});try{
    assert.equal(t.q('#teamCount').textContent,season.q('#teamCount').textContent);assert.equal(t.qa('[data-member]').length,14);
    assert.equal(t.q('[data-member="sa"] .load-value').textContent,'84%');
    assert.equal(t.q('#summarySprint').hidden,true);assert.equal(t.q('#summaryPeriod').textContent,'За спринт: 14 дек – 25 дек');
    assert.equal(t.qa('#sprints .sprint-load').length,0);
    t.q('[data-sprint="11"]').click();assert.equal(t.q('[data-member="sa"] .load-value').textContent,'84%');
    t.q('[data-product-toggle="Same product"]').click();assert.equal(t.q('[data-member="sa"] .load-value').textContent,'84%');assert.equal(t.q('[data-task-id="s1"]').hidden,true);
    t.q('[data-product-toggle="Same product"]').click();
    const bar=t.q('[data-task-id="s3"] .task-bar');for(let i=0;i<15;i++)bar.dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(t.saved().tasks.find(x=>x.id==='s3').end,11);
    assert.equal(t.q('[data-member="sa"] .load-value').textContent,'84%');
    t.q('#next').click();assert.equal(t.q('[data-member="sa"] .load-value').textContent,'6%');
    assert.equal(t.q('#summaryPeriod').textContent,'За спринт: 28 дек – 8 янв');
    assert.equal(season.qa('#sprints .sprint-load').length,12);assert.equal(season.q('#summarySprint').hidden,false);
    assert.equal(season.qa('.sprint-cell').length,12);assert.equal(season.qa('.epic-summary').length,0);assert.equal(season.q('[data-task-id="season"] .task-name').value,'Season task');
  }finally{t.dom.window.close();season.dom.window.close();}
});
test('Shared sprint writes contain all periods, use sprint-only storage and open shared links in the correct period',async()=>{
  const t=setup({cloud:true,hash:'#task=s4'});try{
    await Promise.resolve();assert.equal(t.w.shared.config.scope,'sprint');assert.equal(t.w.shared.config.entityTable,'tracker_sprint_entities');assert.equal(t.w.shared.config.mutateRpc,'tracker_sprint_mutate');
    t.w.shared.change(structuredClone(sprintPlan));assert.equal(t.q('#sprintStart').value,'2026-12-28');assert.equal(t.q('.product-info-dialog').open,true);assert.equal(t.q('#productInfoTitle').textContent,'Story s4');assert.equal(t.q('[data-story-epic-label]').textContent,'Epic A');
    const copied=[];t.w.navigator.clipboard={writeText:async url=>copied.push(url)};t.q('.product-info-share').click();await Promise.resolve();assert.equal(copied[0],'https://advinone.github.io/Tracker/?mode=sprint#task=s4');
    t.q('.product-info-close').click();t.q('#addTask').click();t.q('#addStoryOption').click();t.q('#storyName').value='Another story';t.submit();
    const capture=t.w.shared.captures.at(-1);assert.equal(capture.tasks.length,6);assert.equal(capture.tasks.filter(x=>x.sprintStart===start).length,4);
    assert.deepEqual(JSON.parse(t.local.getItem(seasonKey)),seasonPlan);
  }finally{t.dom.window.close();}
});
test('Sprint metadata roundtrips, independent edits/undo preserve it, and epic reordering does not cross groups',()=>{
  const tasks=[story('s1','A',0,2),story('s2','B',1,2),story('s3','A',3,4)];
  const plan={tasks,trash:[],productColors:{}};const entities=core.toEntities(plan),roundtrip=core.toPlan(entities);
  assert.equal(roundtrip.tasks[0].epic,'A');assert.equal(roundtrip.tasks[0].sprintStart,start);
  const moved=core.moveTaskDates(tasks,[tasks[2]],30,13);assert.equal(moved[2].start,12);assert.equal(moved[2].end,13);
  assert.equal(core.reorderProductTasks(tasks,'s1','s2',true,true),tasks);
  assert.deepEqual(core.groupEpicTasks(tasks).map(t=>t.id),['s1','s3','s2']);
  const after=core.toEntities({...plan,tasks:tasks.map(t=>t.id==='s1'?{...t,epic:'B'}:t)}),undo=core.undoChanges(entities,after);
  assert.deepEqual(undo[0].patches,[{path:['epic'],value:'A'}]);assert.deepEqual(undo[0].checks,[{path:['epic'],value:'B'}]);
});
test('Sprint product, epic and story rename through the same details window; labels update without moving related stories or changing links',()=>{
  const t=setup();try{
    const q=t.q,qa=t.qa,edit=()=>q('.product-info-edit').click(),close=()=>q('.product-info-dialog .product-info-close').click();
    const rename=name=>{const input=q('.product-title-input');assert.equal(input.hidden,false);input.value=name;input.dispatchEvent(new t.w.Event('input',{bubbles:true}));edit();assert.equal(input.hidden,true);};
    q('[data-product-summary="Same product"] [data-product-info]').click();assert.equal(q('#productInfoTitle').textContent,'Same product');assert.equal(q('.product-title-input').hidden,true);
    edit();rename('Renamed product');
    assert.equal(q('#productInfoTitle').textContent,'Renamed product');assert.equal(q('[data-product-toggle="Same product"]').textContent,'Renamed product');
    assert.equal(q('[data-product-summary="Same product"] .product-summary-name').textContent,'Renamed product');
    assert.equal(t.saved().tasks.find(x=>x.id==='s4').product,'Same product');assert.equal(t.saved().productDetails['Same product'].name,'Renamed product');
    close();
    const epic=qa('[data-epic-info]').find(b=>b.dataset.epicInfo==='["Same product","Epic A"]');epic.click();
    assert.equal(q('#productInfoTitle').textContent,'Epic A');edit();rename('Renamed epic');
    assert.equal(q('#productInfoTitle').textContent,'Renamed epic');assert.equal(qa('.epic-summary').find(r=>r.dataset.epicSummary==='["Same product","Epic A"]').querySelector('.product-summary-name').textContent,'Renamed epic');
    assert.equal(t.saved().epicDetails['["Same product","Epic A"]'].name,'Renamed epic');assert.equal(t.saved().tasks.find(x=>x.id==='s4').epic,'Epic A');
    edit();const rich=q('.product-info-dialog [data-info-field="description"]');rich.innerHTML='<p>Epic details</p>';rich.dispatchEvent(new t.w.Event('input',{bubbles:true}));edit();close();
    assert.equal(t.saved().epicDetails['["Same product","Epic A"]'].description,'<p>Epic details</p>');
    q('[data-task-id="s1"] [data-task-info]').click();assert.equal(q('[data-story-product-label]').textContent,'Renamed product');assert.equal(q('[data-story-epic-label]').textContent,'Renamed epic');edit();rename('Renamed story');close();
    assert.equal(q('[data-task-id="s1"] .task-name').value,'Renamed story');assert.equal(q('[data-task-id="s1"] .bar-name').textContent,'Renamed story');
    q('#next').click();assert.equal(q('[data-product-summary="Same product"] .product-summary-name').textContent,'Renamed product');assert.equal(qa('.epic-summary').find(r=>r.dataset.epicSummary==='["Same product","Epic A"]').querySelector('.product-summary-name').textContent,'Renamed epic');
    q('#addTask').click();q('#addStoryOption').click();assert.equal(q('#storyProduct').selectedOptions[0].textContent,'Renamed product');assert.equal(q('#storyEpic').selectedOptions[0].textContent,'Renamed epic');q('#cancelStoryDialog').click();
    assert.deepEqual(JSON.parse(t.local.getItem(seasonKey)),seasonPlan);
  }finally{t.dom.window.close();}
});
test('Name collision is rejected without changing groups; old display name may be reused intentionally as a distinct new group',()=>{
  const t=setup();try{
    const edit=()=>t.q('.product-info-edit').click(),input=t.q('.product-title-input');
    t.q('[data-product-summary="Same product"] [data-product-info]').click();edit();
    input.value='Other product';input.dispatchEvent(new t.w.Event('input',{bubbles:true}));edit();assert.equal(t.q('.product-title-error').hidden,false);assert.equal(input.hidden,false);
    input.value='New name';input.dispatchEvent(new t.w.Event('input',{bubbles:true}));edit();assert.equal(input.hidden,true);t.q('.product-info-dialog .product-info-close').click();
    t.q('#addTask').click();t.q('#addStoryOption').click();t.change(t.q('#storyProduct'),'new');t.q('#newStoryProduct').value='Same product';t.change(t.q('#newStoryProduct'),'Same product');t.q('#newStoryEpic').value='New epic';t.q('#storyName').value='Separate story';t.submit();
    const plan=t.saved(),newTask=plan.tasks.find(t=>t.name==='Separate story');assert.notEqual(newTask.product,'Same product');assert.equal(plan.productDetails[newTask.product].name,'Same product');assert.equal(plan.productDetails['Same product'].name,'New name');
  }finally{t.dom.window.close();}
});
test('Epic share links use stable identity; metadata and rename survive cloud roundtrip and undo without story patches',async()=>{
  const t=setup({cloud:true,hash:'#epic='+encodeURIComponent('["Same product","Epic A"]')});try{
    await Promise.resolve();t.w.shared.change(structuredClone(sprintPlan));
    assert.equal(t.q('#productInfoTitle').textContent,'Epic A');assert.equal(t.q('.product-info-dialog').open,true);
    const copied=[];t.w.navigator.clipboard={writeText:async url=>copied.push(url)};
    t.q('.product-info-share').click();await Promise.resolve();assert.equal(new URL(copied[0]).searchParams.get('mode'),'sprint');assert.equal(new URLSearchParams(new URL(copied[0]).hash.slice(1)).get('epic'),'["Same product","Epic A"]');
    t.q('.product-info-edit').click();const input=t.q('.product-title-input');input.value='New epic';input.dispatchEvent(new t.w.Event('input',{bubbles:true}));t.q('.product-info-edit').click();
    const capture=t.w.shared.captures.at(-1);assert.equal(capture.epicDetails['["Same product","Epic A"]'].name,'New epic');
    const before=core.toEntities(sprintPlan),after=core.toEntities(capture),changes=core.diffEntities(before,after);
    assert.equal(changes.length,1);assert.equal(changes[0].kind,'epic');
    assert.equal(core.toPlan(after).epicDetails['["Same product","Epic A"]'].name,'New epic');assert.equal(core.undoChanges(before,after)[0].action,'delete');
  }finally{t.dom.window.close();}
});
test('Story leader is a single responsible participant, appears by first name in the bar, and counts once in allocation',()=>{
  const t=setup(),season=setup({mode:'season'});try{
    assert.equal(t.qa('[data-story-fields]').length,0);
    assert.equal(t.q('[data-task-id="s1"] .product-line').textContent.trim(),'Не назначено');
    assert.equal(t.q('[data-task-id="s1"] .unassigned-label').hidden,true);
    assert.equal(t.q('.plan .detail-panel'),null);
    assert.equal(t.q('.product-info-dialog .detail-panel').hidden,true);
    t.q('[data-task-id="s1"] [data-task-info]').click();
    assert.equal(t.q('.product-info-dialog .detail-panel').hidden,false);
    assert.equal(t.q('#leaderControl').hidden,false);
    assert.equal(t.qa('#taskLeader option').length,15);
    assert.equal(t.q('#taskLeader').value,'');
    t.change(t.q('#taskLeader'),'sa');
    let task=t.saved().tasks.find(x=>x.id==='s1');
    assert.equal(task.leader,'sa');assert.deepEqual(task.assignments,[{id:'sa',pct:60}]);
    assert.equal(t.q('[data-task-id="s1"] .bar-leader').textContent,'Сергей');
    assert.equal(t.q('[data-task-id="s1"] .bar-leader').hidden,false);
    t.change(t.q('#taskLeader'),'my');
    task=t.saved().tasks.find(x=>x.id==='s1');
    assert.equal(task.leader,'my');assert.deepEqual(task.assignments,[{id:'sa',pct:60},{id:'my',pct:50}]);
    assert.equal(t.q('[data-task-id="s1"] .bar-leader').textContent,'Мария');
    assert.equal(t.q('[data-member="my"] .load-value').textContent,'20%');
    t.q('#allocations [data-remove="my"]').click();
    task=t.saved().tasks.find(x=>x.id==='s1');
    assert.equal(task.leader,'');assert.deepEqual(task.assignments,[{id:'sa',pct:60}]);
    assert.equal(t.q('#taskLeader').value,'');assert.equal(t.q('[data-task-id="s1"] .bar-leader').hidden,true);
    t.q('.product-info-dialog .product-info-close').click();
    t.q('[data-task-id="s2"] [data-task-info]').click();assert.equal(t.q('#taskLeader').value,'');
    assert.equal(season.q('#leaderControl').hidden,true);assert.equal(season.qa('.bar-leader').length,0);
    assert.deepEqual(JSON.parse(t.local.getItem(seasonKey)),seasonPlan);
  }finally{t.dom.window.close();season.dom.window.close();}
});
test('Leader metadata and assignment are patched and undone together; a regular assignee remains independent',()=>{
  const tasks=[story('s1','A',0,2)],before=core.toEntities({tasks,trash:[],productColors:{}});
  const next=tasks.map(t=>({...t,leader:'my',assignments:[...t.assignments,{id:'my',pct:50}]}));
  const after=core.toEntities({tasks:next,trash:[],productColors:{}}),patch=core.diffEntities(before,after);
  assert.equal(patch.length,1);assert.deepEqual(patch[0].patches,[{path:['assignments','my'],value:50},{path:['leader'],value:'my'}]);
  const roundtrip=core.toPlan(after);assert.equal(roundtrip.tasks[0].leader,'my');
  const undo=core.undoChanges(before,after);assert.deepEqual(undo[0].patches,[{path:['assignments','my'],remove:true},{path:['leader'],remove:true}]);
});
test('Sprint assignment controls belong to the opened story, not to the selected timeline row, and disappear for groups',()=>{
  const t=setup(),season=setup({mode:'season'});try{
    assert.ok(season.q('.plan .detail-panel'));assert.equal(season.q('.product-info-dialog .detail-panel'),null);
    assert.equal(t.q('.plan .detail-panel'),null);assert.equal(t.q('.sprint-info-assignments').hidden,true);
    assert.equal(t.q('.task-row.is-active').dataset.taskId,'s1');
    t.q('[data-task-id="s2"] [data-task-info]').click();
    assert.equal(t.q('.task-row.is-active').dataset.taskId,'s1');
    assert.equal(t.q('#allocations').dataset.taskId,'s2');assert.equal(t.q('#assigneesBody').hidden,false);
    t.change(t.q('#taskLeader'),'my');
    t.q('#addPerson').click();t.q('#personOptions [data-add="aa"]').click();
    const input=t.q('#allocations [data-person="aa"] [data-kind="range"]');
    input.value='75';input.dispatchEvent(new t.w.Event('input',{bubbles:true}));
    const plan=t.saved();
    assert.equal(plan.tasks.find(x=>x.id==='s1').leader,undefined);
    assert.deepEqual(plan.tasks.find(x=>x.id==='s1').assignments,[{id:'sa',pct:60}]);
    assert.equal(plan.tasks.find(x=>x.id==='s2').leader,'my');
    assert.deepEqual(plan.tasks.find(x=>x.id==='s2').assignments,[{id:'sa',pct:60},{id:'my',pct:50},{id:'aa',pct:75}]);
    assert.equal(t.q('[data-task-id="s2"] .bar-leader').textContent,'Мария');
    t.q('.product-info-dialog .product-info-close').click();
    assert.equal(t.q('.sprint-info-assignments').hidden,true);
    t.q('[data-product-summary="Same product"] [data-product-info]').click();
    assert.equal(t.q('.sprint-info-assignments').hidden,true);
    t.q('.product-info-dialog .product-info-close').click();
    t.qa('[data-epic-info]')[0].click();assert.equal(t.q('.sprint-info-assignments').hidden,true);
  }finally{t.dom.window.close();season.dom.window.close();}
});
test('Working day projection preserves existing calendar dates and skips weekends when moving or resizing stories',()=>{
  const slots=[0,1,2,3,4,7,8,9,10,11];
  assert.deepEqual(core.workingRange(4,7,slots),{start:4,end:5,count:2});
  assert.deepEqual(core.workingRange(5,6,slots),{start:5,end:5,count:0});
  assert.deepEqual(core.workingRange(12,13,slots),{start:9,end:9,count:0});
  const tasks=[story('s1','Epic A',4,7),story('s2','Epic A',8,9)];
  const moved=core.moveWorkingTaskDates(tasks,tasks,1,slots);
  assert.deepEqual(moved.map(x=>[x.start,x.end]),[[7,8],[9,10]]);
  const clamped=core.moveWorkingTaskDates(tasks,tasks,50,slots);
  assert.deepEqual(clamped.map(x=>[x.start,x.end]),[[8,9],[10,11]]);
  assert.deepEqual(core.moveWorkingTaskDates(moved,tasks,0,slots),tasks);
  assert.deepEqual(core.resizeWorkingTaskDates(4,4,'right',1,slots),{start:4,end:7});
  assert.deepEqual(core.resizeWorkingTaskDates(7,7,'left',-1,slots),{start:4,end:7});
  assert.deepEqual(core.resizeWorkingTaskDates(4,6,'right',0,slots),{start:4,end:6});
});
test('Sprint bars count working days only; weekend-only legacy tasks remain visible with zero days until moved',()=>{
  const data={...sprintPlan,tasks:[story('s1','Epic A',4,7),story('s2','Epic A',5,6)]};
  const t=setup({data});try{
    assert.equal(t.q('[data-task-id="s1"] .bar-duration').textContent,'2 дн.');
    assert.equal(t.q('[data-task-id="s2"] .bar-duration').textContent,'0 дн.');
    assert.equal(t.q('[data-task-id="s2"]').classList.contains('is-weekend-only'),true);
    assert.deepEqual(t.saved().tasks.map(x=>[x.start,x.end]),[[4,7],[5,6]]);
    t.q('[data-task-id="s1"] .task-bar').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert.deepEqual(t.saved().tasks.filter(x=>x.id==='s1').map(x=>[x.start,x.end]),[[7,8]]);
    assert.equal(t.q('[data-task-id="s1"] .bar-duration').textContent,'2 дн.');
    t.q('[data-task-id="s2"] .task-bar').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert.equal(t.q('[data-task-id="s2"] .bar-duration').textContent,'1 дн.');
    assert.equal(t.q('[data-task-id="s2"]').classList.contains('is-weekend-only'),false);
    t.q('[data-sprint="7"]').click();t.q('#addTask').click();t.q('#addStoryOption').click();t.q('#storyName').value='Monday story';t.submit();
    const created=t.saved().tasks.find(x=>x.name==='Monday story');assert.equal(created.start,7);assert.equal(created.end,7);
  }finally{t.dom.window.close();}
});
test('Half-time on one of two working weeks is 25% of the sprint; weekend-only work contributes zero',()=>{
  const fixture={...sprintPlan,tasks:[
    {...story('s1','Epic A',0,4),assignments:[{id:'my',pct:50}]},
    {...story('s2','Epic B',4,7),assignments:[{id:'sa',pct:75}]},
    {...story('s3','Epic B',5,6),assignments:[{id:'sa',pct:100}]},
    {...story('s4','Epic B',7,11),assignments:[{id:'ak',pct:100}]},
    {...story('s5','Epic A',0,11),assignments:[{id:'aa',pct:100}]},
    {...story('s6','Epic A',0,2),assignments:[{id:'dg',pct:25}]}
  ]};
  const t=setup({data:fixture});try{
    const load=id=>t.q('[data-member="'+id+'"] .load-value').textContent;
    assert.equal(load('my'),'25%');assert.equal(load('sa'),'15%');assert.equal(load('ak'),'50%');
    assert.equal(load('aa'),'100%');assert.equal(load('dg'),'7,5%');
    t.q('[data-task-id="s1"] [data-task-info]').click();
    const input=t.q('#allocations [data-person="my"] [data-kind="range"]');input.value='100';input.dispatchEvent(new t.w.Event('input',{bubbles:true}));
    assert.equal(load('my'),'50%');
    t.q('.product-info-dialog .product-info-close').click();
    t.q('[data-task-id="s1"] .task-bar').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert.equal(load('my'),'50%'); // same five workdays after shifting the bar through Friday–Monday
  }finally{t.dom.window.close();}
});
test('Concurrent stories add their weighted load and overload is based on the entire sprint',()=>{
  const fixture={...sprintPlan,tasks:[
    {...story('s1','Epic A',0,4),assignments:[{id:'my',pct:50},{id:'sa',pct:100}]},
    {...story('s2','Epic B',0,4),assignments:[{id:'my',pct:50},{id:'sa',pct:100}]},
    {...story('s3','Epic A',7,11),assignments:[{id:'my',pct:100}]},
    {...story('s4','Epic B',7,7),assignments:[{id:'sa',pct:50}]}
  ]};
  const t=setup({data:fixture});try{
    const card=id=>t.q('[data-member="'+id+'"]');
    assert.equal(card('my').querySelector('.load-value').textContent,'100%');
    assert.equal(card('my').classList.contains('over'),false);
    assert.equal(card('sa').querySelector('.load-value').textContent,'105%');
    assert.equal(card('sa').classList.contains('over'),true);
    assert.equal(t.q('#average').textContent,'15%');
  }finally{t.dom.window.close();}
});
test('Sprint epic disclosure keeps summary bars, workload and data while hiding only its own stories',async()=>{
  const t=setup({cloud:true});try{
    await Promise.resolve();
    const toggle=epic=>t.qa('[data-epic-toggle]').find(b=>b.dataset.epicToggle===JSON.stringify(['Same product',epic]));
    const before=t.saved(),captures=t.w.shared.captures.length,bar=toggle('Epic A').closest('.epic-summary').querySelector('.product-summary-bar'),width=bar.style.width;
    toggle('Epic A').click();
    assert.equal(toggle('Epic A').getAttribute('aria-expanded'),'false');
    assert.equal(t.q('[data-task-id="s1"]').hidden,true);
    assert.equal(t.q('[data-task-id="s3"]').hidden,true);
    assert.equal(t.q('[data-task-id="s2"]').hidden,false);
    assert.equal(t.q('[data-task-id="s5"]').hidden,false);
    assert.equal(t.qa('.epic-summary').length,3);assert.equal(bar.style.width,width);
    assert.equal(t.q('[data-member="sa"] .load-value').textContent,'84%');
    assert.equal(t.w.shared.captures.length,captures);
    assert.deepEqual(t.saved().tasks,before.tasks);
    for(const button of t.qa('[data-epic-toggle]'))if(button.getAttribute('aria-expanded')==='true')button.click();
    assert.equal(t.qa('.task-row:not([hidden])').length,0);assert.equal(t.q('#noMatchingTasks').hidden,true);
    assert.equal(t.qa('.epic-summary').length,3);
    assert.equal(t.w.shared.captures.length,captures);
    toggle('Epic A').closest('.epic-summary').querySelector('[data-epic-info]').click();
    assert.equal(t.q('#productInfoTitle').textContent,'Epic A');t.q('.product-info-close').click();
    toggle('Epic A').click();
    assert.equal(t.q('[data-task-id="s1"]').hidden,false);assert.equal(t.q('[data-task-id="s3"]').hidden,false);
    assert.equal(t.q('[data-task-id="s2"]').hidden,true);
  }finally{t.dom.window.close();}
});
test('Collapsed epics are personal, persist on refresh, are independent across sprints and expand when opening a story link or creating a story',()=>{
  const key=JSON.stringify(['Same product','Epic A']),collapsed=[JSON.stringify([start,key])];
  const t=setup({collapsed}),season=setup({mode:'season',collapsed}),linked=setup({collapsed,hash:'#task=s1'});
  try{
    assert.equal(t.q('[data-task-id="s1"]').hidden,true);assert.equal(t.qa('[data-epic-toggle]').find(b=>b.dataset.epicToggle===key).getAttribute('aria-expanded'),'false');
    assert.equal(season.qa('[data-epic-toggle]').length,0);assert.equal(season.q('[data-task-id="season"]').hidden,false);
    t.q('#next').click();assert.equal(t.q('[data-task-id="s4"]').hidden,false);
    t.q('#prev').click();assert.equal(t.q('[data-task-id="s1"]').hidden,true);
    t.q('#addTask').click();t.q('#addStoryOption').click();t.change(t.q('#storyProduct'),'existing:Same product');t.change(t.q('#storyEpic'),'existing:Epic A');t.q('#storyName').value='New story in collapsed epic';t.submit();
    const created=t.saved().tasks.find(x=>x.name==='New story in collapsed epic');
    assert.ok(created);assert.equal(t.q('[data-task-id="'+created.id+'"]').hidden,false);assert.equal(t.q('[data-task-id="s1"]').hidden,false);
    assert.deepEqual(JSON.parse(t.local.getItem('rhythm-sprint-collapsed-epics-v1')),[]);
    assert.equal(linked.q('.product-info-dialog').open,true);assert.equal(linked.q('#productInfoTitle').textContent,'Story s1');assert.equal(linked.q('[data-task-id="s1"]').hidden,false);
  }finally{t.dom.window.close();season.dom.window.close();linked.dom.window.close();}
});

test('Catalog sync migrates old collapse preferences once and keeps a reopened epic expanded',async()=>{
  const p='product-a',e='epic-a',later='2026-12-28',storageKey='rhythm-sprint-collapsed-epics-v1';
  const legacy=date=>JSON.stringify([date,JSON.stringify(['Same product','Epic A'])]);
  const canonical=date=>JSON.stringify([date,JSON.stringify([p,e])]);
  const catalog={products:[{id:p,name:'Same product',color:'#739653'}],epics:[{id:e,productId:p,name:'Epic A'}]};
  const plan={...sprintPlan,tasks:[{...story('s1','Epic A',0,4),catalogEpicId:e},{...story('c1','Epic A',0,2),parentStoryId:'s1'},{...story('s4','Epic A',0,2,later),catalogEpicId:e}]};
  for(const catalogFirst of [false,true]){
    const t=setup({cloud:true,data:{...sprintPlan,tasks:[]},catalogData:catalogFirst?catalog:{products:[],epics:[]},collapsed:[legacy(start),legacy(later)]});
    try{
      await Promise.resolve();
      t.w.shared.change(structuredClone(plan));
      if(!catalogFirst)t.w.catalogShared.change(structuredClone(catalog));
      const toggle=()=>t.q('[data-epic-toggle]');
      assert.equal(toggle().getAttribute('aria-expanded'),'false');
      toggle().click();
      t.q('[data-task-id="s1"] [data-task-info]').click();
      for(let i=0;i<2;i++){
        t.w.catalogShared.change(structuredClone(catalog));
        t.w.shared.change(structuredClone(plan));
        assert.equal(t.q('.product-info-dialog').open,true);
        assert.equal(toggle().getAttribute('aria-expanded'),'true');
        assert.equal(t.q('[data-task-id="c1"]').hidden,false);
      }
      assert.deepEqual(JSON.parse(t.local.getItem(storageKey)),[canonical(later)]);
      t.q('.product-info-close').click();
      t.q('#next').click();
      assert.equal(toggle().getAttribute('aria-expanded'),'false');
      assert.equal(t.q('[data-task-id="s4"]').hidden,true);
    }finally{t.dom.window.close();}
  }
});

test('Plus menu creates a nested task with an optional single assignee, own dates, and weighted child-only workload',()=>{
  const t=setup();try{
    const q=t.q,qa=t.qa;
    assert.equal(q('#addTask').textContent,'＋');
    q('#addTask').click();assert.equal(q('#sprintAddMenu').hidden,false);
    q('#addTaskOption').click();assert.equal(q('#sprintTaskDialog').open,true);
    assert.equal(q('#parentStory').value,'s1');assert.equal(q('#sprintTaskAssignee').required,false);assert.equal(q('#sprintTaskPercent').disabled,true);q('#sprintTaskName').value='Implement result';
    const submit=()=>q('#sprintTaskForm').dispatchEvent(new t.w.Event('submit',{bubbles:true,cancelable:true}));
    submit();assert.equal(q('#sprintTaskDialog').open,false);
    const unassigned=t.saved().tasks.find(x=>x.name==='Implement result');
    assert.deepEqual(unassigned.assignments,[]);assert.equal(q('[data-member="my"] .load-value').textContent,'0%');
    q('[data-task-id="'+unassigned.id+'"] [data-task-info]').click();assert.equal(q('#taskLeader').value,'');assert.equal(q('#taskLeader').options[0].disabled,false);
    t.change(q('#taskLeader'),'my');q('.product-info-close').click();
    const task=t.saved().tasks.find(x=>x.name==='Implement result');
    assert.equal(task.parentStoryId,'s1');assert.equal(task.start,0);assert.deepEqual(task.assignments,[{id:'my',pct:50}]);
    const row=q('[data-task-id="'+task.id+'"]');assert.equal(row.previousElementSibling.dataset.taskId,'s1');
    assert.equal(row.classList.contains('is-child-task'),true);assert.equal(row.querySelector('.bar-leader').textContent,'Мария');
    assert.equal(q('[data-member="my"] .load-value').textContent,'5%');
    assert.equal(q('[data-member="sa"] .load-value').textContent,'60%');
    row.querySelector('[data-task-info]').click();assert.equal(q('[data-parent-story-label]').textContent,'Story s1');
    assert.equal(q('#taskLeader').getAttribute('aria-label'),'Исполнитель');assert.equal(q('#addPerson').hidden,true);assert.equal(q('[data-person="my"] [data-remove]').hidden,true);
    t.change(q('#taskLeader'),'ak');assert.deepEqual(t.saved().tasks.find(x=>x.id===task.id).assignments,[{id:'ak',pct:50}]);
    assert.equal(q('[data-member="ak"] .load-value').textContent,'5%');
    t.change(q('#taskLeader'),'');assert.deepEqual(t.saved().tasks.find(x=>x.id===task.id).assignments,[]);assert.equal(q('[data-member="ak"] .load-value').textContent,'0%');
    t.change(q('#taskLeader'),'ak');q('.product-info-close').click();
    row.querySelector('.task-bar').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert.equal(t.saved().tasks.find(x=>x.id===task.id).start,1);
    assert.equal(t.saved().tasks.find(x=>x.id==='s1').start,0);
    q('[data-task-id="'+task.id+'"] [data-delete]').click();assert.equal(q('[data-member="sa"] .load-value').textContent,'84%');
    assert.equal(qa('.is-child-task').length,0);
  }finally{t.dom.window.close();}
});
test('Nested tasks preserve hierarchy in sync, follow parent group changes, and are hidden with a deleted parent',()=>{
  const parent=story('s1','Epic A',0,4),task={...story('c1','Epic A',2,4),parentStoryId:'s1',assignments:[{id:'my',pct:50}],position:99999};
  const data={...sprintPlan,tasks:[parent,story('s2','Epic A',1,3),task]};
  const t=setup({data});try{
    const q=t.q;
    const entity=core.toEntities(data).get('t:c1');assert.equal(entity.payload.parentStoryId,'s1');
    assert.equal(core.toPlan(core.toEntities(data)).tasks.find(x=>x.id==='c1').parentStoryId,'s1');
    assert.equal(q('[data-task-id="c1"]').previousElementSibling.dataset.taskId,'s1');
    assert.equal(core.reorderProductTasks(data.tasks,'c1','s2',true,true),data.tasks);
    q('[data-task-id="s1"] [data-task-info]').click();q('.story-info-context button').click();t.change(q('#storyEpic'),'new');q('#newStoryEpic').value='Moved epic';t.submit();q('.product-info-close').click();
    assert.equal(t.saved().tasks.find(x=>x.id==='c1').epic,'Moved epic');
    assert.equal(q('[data-task-id="c1"]').previousElementSibling.dataset.taskId,'s1');
    const toggle=t.qa('[data-epic-toggle]').find(b=>b.dataset.epicToggle===JSON.stringify(['Same product','Moved epic']));toggle.click();
    assert.equal(q('[data-task-id="s1"]').hidden,true);assert.equal(q('[data-task-id="c1"]').hidden,true);assert.equal(q('[data-member="my"] .load-value').textContent,'15%');toggle.click();
    q('[data-task-id="s1"] [data-delete]').click();assert.equal(q('[data-task-id="c1"]').hidden,true);assert.equal(q('[data-member="my"] .load-value').textContent,'0%');
    assert.equal(t.saved().tasks.find(x=>x.id==='c1').parentStoryId,'s1');
  }finally{t.dom.window.close();}
});

test('Single-assignee sync applies reassignment as an atomic value even if collaborators change it simultaneously',()=>{
  const parent=story('s1','Epic A',0,4),child={...story('c1','Epic A',0,4),parentStoryId:'s1',assignments:[{id:'my',pct:50}]};
  const plan={tasks:[parent,child],trash:[],productColors:{}},before=core.toEntities(plan);
  const withAssignee=(id,pct)=>core.toEntities({...plan,tasks:[parent,{...child,assignments:[{id,pct}]}]});
  const first=core.diffEntities(before,withAssignee('ak',60))[0],second=core.diffEntities(before,withAssignee('sa',80))[0];
  assert.deepEqual(first.patches,[{path:['assignments'],value:{ak:60}}]);
  assert.deepEqual(second.patches,[{path:['assignments'],value:{sa:80}}]);
  const overlay=new Map(before);core.applyOperation(overlay,first);core.applyOperation(overlay,second);
  assert.deepEqual(core.toPlan(overlay).tasks.find(t=>t.id==='c1').assignments,[{id:'sa',pct:80}]);
  const created=core.diffEntities(core.toEntities({...plan,tasks:[parent]}),before)[0];
  assert.equal(created.patches[0].path[0],'parentStoryId');
  assert.deepEqual(core.undoChanges(before,withAssignee('ak',60))[0].patches,[{path:['assignments'],value:{my:50}}]);
});

test('Story task hierarchy ends the branch at the final visible child and respects priority filtering and collapse',()=>{
  const parent=story('s1','Epic A',0,4),child=(id,priority)=>({...story(id,'Epic A',0,0),parentStoryId:'s1',priority});
  const t=setup({data:{...sprintPlan,tasks:[parent,child('c1','M'),child('c2','S'),story('s2','Epic A',0,1)]}});
  try{
    const q=t.q;
    assert.equal(q('[data-task-id="c1"]').classList.contains('is-last-child-task'),false);
    assert.equal(q('[data-task-id="c2"]').classList.contains('is-last-child-task'),true);
    assert.equal(q('[data-task-id="s2"]').classList.contains('is-last-child-task'),false);
    q('[data-priority-filter="S"]').click();
    assert.equal(q('[data-task-id="c2"]').hidden,true);assert.equal(q('[data-task-id="c1"]').classList.contains('is-last-child-task'),true);
    q('[data-epic-toggle]').click();assert.equal(q('[data-task-id="c1"]').hidden,true);
    q('[data-epic-toggle]').click();q('[data-priority-filter="S"]').click();assert.equal(q('[data-task-id="c2"]').classList.contains('is-last-child-task'),true);
  }finally{t.dom.window.close();}
});

test('Story focus isolates the story and all its tasks without changing workload, data, filters or collapsed epics',async()=>{
  const parent={...story('s1','Epic A',0,4),priority:'M'},child={...story('c1','Epic A',0,1),parentStoryId:'s1',priority:'S',assignments:[{id:'my',pct:50}]};
  const fixture={...sprintPlan,tasks:[parent,child,story('s2','Epic B',1,2),story('s3','Epic B',2,4),story('s4','Epic A',0,0,'2026-12-28'),story('s5','Other epic',1,4,start,'Other product')]};
  const t=setup({data:fixture,cloud:true}),season=setup({mode:'season'});try{
    await Promise.resolve();
    const q=t.q,qa=t.qa,visible=()=>qa('.task-row:not([hidden])').map(r=>r.dataset.taskId);
    assert.equal(qa('[data-story-focus]').length,4);assert.equal(q('[data-task-id="c1"] [data-story-focus]'),null);
    assert.equal(season.qa('[data-story-focus]').length,0);assert.equal(season.q('#storyFocusChip').hidden,true);
    q('[data-priority-filter="S"]').click();q('[data-product-toggle="Other product"]').click();
    qa('[data-epic-toggle]').find(b=>b.dataset.epicToggle===JSON.stringify(['Same product','Epic B'])).click();
    assert.deepEqual(visible(),['s1']);
    const before=t.saved(),collapsed=t.local.getItem('rhythm-sprint-collapsed-epics-v1'),captures=t.w.shared.captures.length,load=q('[data-member="my"] .load-value').textContent;
    q('[data-task-id="s1"] [data-story-focus]').click();
    assert.deepEqual(visible(),['s1','c1']);assert.equal(q('#storyFocusChip').hidden,false);
    assert.equal(q('[data-task-id="s1"] [data-story-focus]').getAttribute('aria-pressed'),'true');
    assert.equal(qa('.epic-summary').length,1);assert.equal(qa('.product-summary:not(.epic-summary)').length,1);
    assert.equal(q('[data-member="my"] .load-value').textContent,load);
    assert.equal(q('[data-priority-filter="S"]').disabled,true);assert.equal(q('[data-product-toggle="Other product"]').disabled,true);
    assert.equal(t.w.shared.captures.length,captures);
    q('#clearStoryFocus').click();assert.equal(q('#storyFocusChip').hidden,true);assert.deepEqual(visible(),['s1']);
    assert.equal(q('[data-priority-filter="S"]').disabled,false);assert.equal(q('[data-priority-filter="S"]').getAttribute('aria-pressed'),'false');
    assert.equal(t.local.getItem('rhythm-sprint-collapsed-epics-v1'),collapsed);
    assert.deepEqual(t.saved(),before);assert.equal(t.w.shared.captures.length,captures);
    q('[data-task-id="s1"] [data-story-focus]').click();q('#next').click();
    assert.equal(q('#storyFocusChip').hidden,true);assert.deepEqual(visible(),['s4']);
    q('#prev').click();assert.deepEqual(visible(),['s1']);
  }finally{t.dom.window.close();season.dom.window.close();}
});
test('Story focus ends automatically when the focused story is removed remotely',async()=>{
  const t=setup({cloud:true});try{
    await Promise.resolve();
    t.q('[data-task-id="s1"] [data-story-focus]').click();assert.equal(t.q('#storyFocusChip').hidden,false);
    t.w.shared.change({...sprintPlan,tasks:sprintPlan.tasks.filter(t=>t.id!=='s1')});
    assert.equal(t.q('#storyFocusChip').hidden,true);assert.equal(t.q('[data-task-id="s2"]').hidden,false);
  }finally{t.dom.window.close();}
});

test('Roman Golov is an assignable BE member in both modes and in story and task controls',()=>{
  const sprint=setup(),season=setup({mode:'season'});try{
    for(const t of [sprint,season]){
      const dmitry=t.q('[data-member="dl"]');assert.equal(dmitry.querySelector('b').textContent,'Дмитрий');assert.equal(dmitry.querySelector('small').textContent,'Лыков');assert.equal(dmitry.closest('section').getAttribute('aria-label'),'Бэкенд');
      const card=t.q('[data-member="rg"]');assert.equal(card.querySelector('b').textContent,'Роман');assert.equal(card.querySelector('small').textContent,'Голов');
      assert.equal(card.closest('section').getAttribute('aria-label'),'Бэкенд');
    }
    season.q('[data-task-id="season"] [data-task-priority]').click();season.q('[data-priority-choice="M"]').click();
    season.q('#addPerson').click();assert.ok(season.q('#personOptions [data-add="rg"]'));season.q('#personOptions [data-add="rg"]').click();
    assert.equal(season.q('[data-member="rg"] .load-value').textContent,'50%');
    sprint.q('[data-task-id="s1"] [data-task-info]').click();assert.equal(sprint.q('#taskLeader option[value="rg"]').textContent,'Роман Голов');
    sprint.change(sprint.q('#taskLeader'),'rg');assert.equal(sprint.saved().tasks.find(t=>t.id==='s1').leader,'rg');
    sprint.q('.product-info-close').click();sprint.q('#addTask').click();sprint.q('#addTaskOption').click();
    assert.equal(sprint.q('#sprintTaskAssignee option[value="rg"]').textContent,'Роман Голов');
  }finally{sprint.dom.window.close();season.dom.window.close();}
});

test('Old 7 December sprint selection, stories, child tasks and their collapsed state load in the 14 December period',()=>{
  const legacy='2026-12-07',parent=story('s1','Epic A',0,4,legacy),child={...story('c1','Epic A',2,4,legacy),parentStoryId:'s1',assignments:[{id:'my',pct:50}]};
  const groupKey=JSON.stringify(['Same product','Epic A']);
  const data={...sprintPlan,tasks:[parent,child],trash:[{task:story('s9','Epic B',0,0,legacy),index:0}]};
  const t=setup({data,storedStart:legacy,collapsed:[JSON.stringify([legacy,groupKey])]});
  try{
    assert.equal(t.q('#sprintStart').value,'2026-12-14');assert.equal(t.q('#sprintEnd').value,'2026-12-25');
    assert.equal(t.local.getItem('rhythm-sprint-date-v1'),'2026-12-14');
    assert.equal(t.q('[data-task-id="s1"]').hidden,true);assert.equal(t.q('[data-task-id="c1"]').hidden,true);
    t.q('[data-epic-toggle]').click();
    assert.equal(t.q('[data-task-id="c1"]').hidden,false);
    assert.deepEqual(t.saved().tasks.map(x=>[x.id,x.sprintStart,x.start,x.end]),[['s1','2026-12-14',0,4],['c1','2026-12-14',2,4]]);
    assert.equal(t.saved().trash[0].task.sprintStart,'2026-12-14');
    assert.equal(t.q('[data-member="my"] .load-value').textContent,'15%');
  }finally{t.dom.window.close();}
});

test('New season tasks immediately appear even when the no-priority filter was disabled',()=>{
  const t=setup({mode:'season'});try{
    const q=t.q,qa=t.qa;
    q('[data-priority-filter=""]').click();q('[data-priority-filter="M"]').click();
    assert.equal(q('[data-task-id="season"]').hidden,true);
    q('#addTask').click();
    const newRow=qa('.task-row').find(row=>row.dataset.taskId!=='season');
    assert.ok(newRow);assert.equal(newRow.hidden,false);assert.equal(newRow.querySelector('.task-name').value,'Новая задача');
    assert.equal(q('[data-priority-filter=""]').getAttribute('aria-pressed'),'true');
    assert.equal(q('[data-priority-filter="M"]').getAttribute('aria-pressed'),'false');
    assert.equal(JSON.parse(t.local.getItem(seasonKey)).tasks.length,2);
  }finally{t.dom.window.close();}
});

test('New sprint stories and tasks reveal only the relevant disabled filters and collapsed epic',()=>{
  const t=setup();try{
    const q=t.q,qa=t.qa;
    q('[data-priority-filter=""]').click();q('[data-priority-filter="C"]').click();
    q('[data-product-toggle="Same product"]').click();
    q('#addTask').click();q('#addStoryOption').click();t.change(q('#storyProduct'),'existing:Same product');t.change(q('#storyEpic'),'existing:Epic A');
    q('#storyName').value='Visible new story';t.submit();
    const story=t.saved().tasks.find(x=>x.name==='Visible new story');assert.ok(story);
    assert.equal(q('[data-task-id="'+story.id+'"]').hidden,false);
    assert.equal(q('[data-priority-filter=""]').getAttribute('aria-pressed'),'true');assert.equal(q('[data-priority-filter="C"]').getAttribute('aria-pressed'),'false');
    assert.equal(q('[data-product-toggle="Same product"]').getAttribute('aria-pressed'),'true');
    q('[data-priority-filter=""]').click();qa('[data-epic-toggle]').find(b=>b.dataset.epicToggle===JSON.stringify(['Same product','Epic A'])).click();
    q('#addTask').click();q('#addTaskOption').click();q('#parentStory').value=story.id;q('#sprintTaskName').value='Visible new task';
    q('#sprintTaskForm').dispatchEvent(new t.w.Event('submit',{bubbles:true,cancelable:true}));
    const task=t.saved().tasks.find(x=>x.name==='Visible new task');assert.ok(task);
    assert.equal(q('[data-task-id="'+task.id+'"]').hidden,false);assert.equal(q('[data-task-id="'+story.id+'"]').hidden,false);
    assert.equal(q('[data-priority-filter=""]').getAttribute('aria-pressed'),'true');assert.equal(q('[data-priority-filter="C"]').getAttribute('aria-pressed'),'false');
  }finally{t.dom.window.close();}
});

test('Sprint story type labels, tree filter and selection are sprint-only; workload stays unchanged',async()=>{
  const parent={...story('s1','Epic A',0,4),storyType:'discovery'},child={...story('c1','Epic A',0,1),parentStoryId:'s1',assignments:[{id:'my',pct:50}]};
  const fixture={...sprintPlan,tasks:[parent,child,{...story('s2','Epic B',1,2),storyType:'delivery'},story('s3','Epic B',2,4)]};
  const t=setup({data:fixture,cloud:true}),season=setup({mode:'season'});try{
    await Promise.resolve();
    const q=t.q,qa=t.qa,visible=()=>qa('.task-row:not([hidden])').map(r=>r.dataset.taskId);
    assert.deepEqual(qa('[data-story-type-filter]').map(b=>b.textContent),['dis','del','—']);
    assert.equal(q('[data-task-id="s1"] [data-story-type]').selectedOptions[0].textContent,'dis');
    assert.equal(q('[data-task-id="c1"] [data-story-type]'),null);
    assert.equal(season.q('#storyTypeFilters').hidden,true);assert.equal(season.qa('[data-story-type]').length,0);
    const load=q('[data-member="my"] .load-value').textContent,captures=t.w.shared.captures.length;
    q('[data-story-type-filter="discovery"]').click();assert.deepEqual(visible(),['s2','s3']);
    assert.equal(q('[data-member="my"] .load-value').textContent,load);
    assert.equal(t.w.shared.captures.length,captures);
    assert.deepEqual(t.saved().hiddenStoryTypes,['discovery']);
    q('[data-task-id="s2"] [data-story-focus]').click();assert.equal(q('[data-story-type-filter="delivery"]').disabled,true);
    assert.deepEqual(visible(),['s2']);q('#clearStoryFocus').click();assert.deepEqual(visible(),['s2','s3']);
    t.change(q('[data-task-id="s2"] [data-story-type]'),'discovery');assert.deepEqual(visible(),['s1','c1','s2','s3']);
    assert.equal(t.saved().tasks.find(x=>x.id==='s2').storyType,'discovery');
    assert.equal(t.w.shared.captures.at(-1).tasks.find(x=>x.id==='s2').storyType,'discovery');
    q('[data-story-type-filter=""]').click();assert.equal(q('[data-task-id="s3"]').hidden,true);
    q('#addTask').click();q('#addStoryOption').click();q('#storyName').value='Untyped new story';t.submit();
    const created=t.saved().tasks.find(x=>x.name==='Untyped new story');assert.ok(created);
    assert.equal(q('[data-task-id="'+created.id+'"]').hidden,false);
    assert.deepEqual(JSON.parse(t.local.getItem(seasonKey)),seasonPlan);
  }finally{t.dom.window.close();season.dom.window.close();}
});
test('Story type only serializes for sprint stories and can be undone or cleared',()=>{
  const parent=story('s1','Epic A',0,4),plan={...sprintPlan,tasks:[parent,{...story('c1','Epic A',0,1),parentStoryId:'s1',storyType:'delivery'},{...seasonPlan.tasks[0],storyType:'discovery'}]};
  const before=core.toEntities(plan),after=core.toEntities({...plan,tasks:plan.tasks.map(t=>t.id==='s1'?{...t,storyType:'discovery'}:t)});
  assert.equal(after.get('t:c1').payload.storyType,undefined);
  assert.equal(after.get('t:season').payload.storyType,undefined);
  assert.equal(core.toPlan(after).tasks.find(t=>t.id==='s1').storyType,'discovery');
  assert.deepEqual(core.diffEntities(before,after)[0].patches,[{path:['storyType'],value:'discovery'}]);
  assert.deepEqual(core.undoChanges(before,after)[0].patches,[{path:['storyType'],remove:true}]);
  assert.equal(core.storyTypeKey({}), '');
});

test('Season timeframe lock prevents date edits, skips locked rows in group moves and remains editable otherwise',async()=>{
  const t=setup({mode:'season',cloud:true}),sprint=setup();try{
    await Promise.resolve();
    t.w.shared.change({...seasonPlan,tasks:[
      {...seasonPlan.tasks[0],start:1,end:3},
      {...seasonPlan.tasks[0],id:'second',name:'Second',start:5,end:7,position:1024,timeframeLocked:true}
    ]});
    const row=id=>t.q('[data-task-id="'+id+'"]'),bar=id=>row(id).querySelector('.task-bar'),lock=id=>row(id).querySelector('[data-timeframe-lock]');
    const saved=()=>JSON.parse(t.local.getItem(seasonKey)).tasks;
    assert.equal(sprint.qa('[data-timeframe-lock]').length,0);
    assert.equal(lock('season').hidden,false);assert.equal(lock('second').hidden,false);
    assert.equal(row('second').classList.contains('is-timeframe-locked'),true);
    assert.equal(bar('second').querySelector('[data-edge]').hidden,true);
    lock('season').click();assert.equal(lock('season').getAttribute('aria-pressed'),'true');
    assert.equal(row('season').classList.contains('is-timeframe-locked'),true);
    bar('season').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert.equal(saved().find(x=>x.id==='season').start,1);
    bar('season').dispatchEvent(new t.w.MouseEvent('pointerdown',{bubbles:true,button:0,clientX:100}));
    bar('season').dispatchEvent(new t.w.MouseEvent('pointermove',{bubbles:true,clientX:400}));
    bar('season').dispatchEvent(new t.w.MouseEvent('pointerup',{bubbles:true}));
    assert.equal(saved().find(x=>x.id==='season').end,3);
    const input=row('season').querySelector('.task-name');input.value='Edited';input.dispatchEvent(new t.w.Event('input',{bubbles:true}));
    assert.equal(saved().find(x=>x.id==='season').name,'Edited');
    assert.equal(t.w.shared.captures.at(-1).tasks.find(x=>x.id==='season').timeframeLocked,true);
    lock('season').click();assert.equal(row('season').classList.contains('is-timeframe-locked'),false);
    assert.equal(bar('season').querySelector('[data-edge]').hidden,false);
    bar('season').dispatchEvent(new t.w.MouseEvent('pointerdown',{bubbles:true,ctrlKey:true,button:0}));
    bar('second').dispatchEvent(new t.w.MouseEvent('pointerdown',{bubbles:true,ctrlKey:true,button:0}));
    bar('season').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert.deepEqual(saved().map(x=>[x.start,x.end]),[[2,4],[5,7]]);
  }finally{t.dom.window.close();sprint.dom.window.close();}
});

test('Shared catalog supplies both views, central name and descriptions, and independently linked schedules',async()=>{
 const p='01234567-89ab-4cde-8fab-0123456789ab',e='01234567-89ab-4cde-8fab-0123456789ac',f='01234567-89ab-4cde-8fab-0123456789ad';
 const catalog={products:[{id:p,name:'Common product',color:'#739653',position:0,deleted:false}],epics:[{id:e,productId:p,name:'Common epic',description:'<p>Shared</p>',result:'<p>Outcome</p>',priority:'S',effort:3,position:0,deleted:false},{id:f,productId:p,name:'Unplanned epic',description:'',result:'',priority:'',effort:0,position:0,deleted:false}]};
 const season=setup({mode:'season',cloud:true,catalogData:catalog}),sprint=setup({cloud:true,catalogData:catalog});
 try{
  await Promise.resolve();
  season.w.shared.change({...seasonPlan,tasks:[{...seasonPlan.tasks[0],catalogEpicId:e,start:2,end:4,timeframeLocked:true}]});
  sprint.w.shared.change({...sprintPlan,tasks:[{...story('s1','Legacy epic',0,4),catalogEpicId:e},{...story('c1','Legacy epic',0,2),parentStoryId:'s1'}]});
  assert.equal(season.q('.task-name').value,'Common epic');
  assert.equal(season.q('[data-field=product]').value,'Common product');
  assert.equal(season.q('.task-row').classList.contains('is-timeframe-locked'),true);
  assert.equal(sprint.q('.epic-summary .product-summary-name').textContent,'Common epic');
  assert.equal(sprint.q('[data-task-id="c1"]').hidden,false);
  season.change(season.q('.task-name'),'Renamed epic');
  assert.equal(season.w.catalogShared.captures.at(-1).epics[0].name,'Renamed epic');
  assert.equal(JSON.parse(season.local.getItem(seasonKey)).tasks[0].name,'Season task');
  sprint.w.catalogShared.change(structuredClone(season.w.catalogShared.captures.at(-1)));
  assert.equal(sprint.q('.epic-summary .product-summary-name').textContent,'Renamed epic');
  season.q('[data-task-id="season"] [data-task-info]').click();assert.ok(season.q('.rich-editor[data-info-field="description"]').innerHTML.includes('Shared'));
  season.q('.product-info-close').click();
  season.q('#addTask').click();assert.equal(season.q('#storyDialogHeading').textContent,'Добавить эпик в сезон');
  assert.equal(season.q('#storyName').hidden,true);
  assert.ok([...season.q('#storyEpic').options].some(o=>o.textContent==='Unplanned epic'));
  season.change(season.q('#storyEpic'),'existing:'+f);season.submit();await new Promise(resolve=>setImmediate(resolve));
  const result=JSON.parse(season.local.getItem(seasonKey));assert.equal(result.tasks.length,2);assert.equal(result.tasks.find(x=>x.catalogEpicId===f).name,'Unplanned epic');
  assert.equal(result.tasks.find(x=>x.catalogEpicId===e).start,2);assert.equal(result.tasks.find(x=>x.catalogEpicId===e).end,4);
  assert.equal(sprint.qa('.task-row').length,2);
 }finally{season.dom.window.close();sprint.dom.window.close();}
});

test('Creating a sprint story with a new epic saves the catalog first; child tasks inherit the stable link',async()=>{
 const p='01234567-89ab-4cde-8fab-0123456789ab',e='01234567-89ab-4cde-8fab-0123456789ac';
 const catalog={products:[{id:p,name:'Existing product',color:'#739653',position:0,deleted:false}],epics:[{id:e,productId:p,name:'Existing epic',description:'',priority:'',effort:0,position:0,deleted:false}]};
 const t=setup({cloud:true,catalogData:catalog,data:{...sprintPlan,tasks:[]}});try{
  await Promise.resolve();t.w.shared.change({...sprintPlan,tasks:[]});
  t.q('#emptyTasks').click();t.change(t.q('#storyProduct'),'existing:'+p);t.change(t.q('#storyEpic'),'new');
  t.q('#newStoryEpic').value='New shared epic';t.q('#storyName').value='Independent story';
  t.submit();await new Promise(resolve=>setImmediate(resolve));
  const newEpic=t.w.catalogShared.captures.at(-1).epics.find(x=>x.name==='New shared epic');
  assert.ok(newEpic);const story=t.saved().tasks[0];assert.equal(story.catalogEpicId,newEpic.id);assert.equal(story.name,'Independent story');
  assert.equal(t.q('.epic-summary .product-summary-name').textContent,'New shared epic');
  const encoded=core.toEntities({tasks:[story,{...story,id:'child',parentStoryId:story.id}]});
  assert.equal(encoded.get('t:'+story.id).payload.catalogEpicId,newEpic.id);assert.equal(encoded.get('t:child').payload.catalogEpicId,undefined);
 }finally{t.dom.window.close();}
});

test('A decomposed story is read-only and bounded by all active child dates, even when filtered',async()=>{
 const parent=story('s1','Epic A',0,11),left={...story('c1','Epic A',2,3),parentStoryId:'s1',priority:'M'},right={...story('c2','Epic A',8,9),parentStoryId:'s1',priority:'S'};
 const fixture={...sprintPlan,tasks:[parent,left,right,story('s2','Epic B',0,1)]};
 const t=setup({data:fixture,cloud:true}),season=setup({mode:'season'});try{
  await Promise.resolve();
  const row=id=>t.q('[data-task-id="'+id+'"]'),bar=id=>row(id).querySelector('.task-bar'),value=id=>bar(id).getAttribute('aria-valuetext');
  assert.equal(row('s1').classList.contains('is-story-aggregate'),true);
  assert.equal(bar('s1').getAttribute('aria-readonly'),'true');
  assert.equal(bar('s1').querySelector('[data-edge=left]').hidden,true);
  assert.equal(value('s1'),'16 дек · Ср — 23 дек · Ср');
  assert.equal(row('s1').querySelector('.bar-duration').textContent,'6 дн.');
  assert.equal(bar('s1').style.left,bar('c1').style.left);
  assert.equal(t.q('.epic-summary .product-summary-bar').style.width,bar('s1').style.width);
  assert.equal(bar('c1').getAttribute('aria-readonly'),'false');
  assert.equal(bar('s2').getAttribute('aria-readonly'),'false');
  assert.equal(season.q('.task-row.is-story-aggregate'),null);
  const captureCount=t.w.shared.captures.length;
  bar('s1').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  bar('s1').dispatchEvent(new t.w.MouseEvent('pointerdown',{bubbles:true,button:0,clientX:100}));
  bar('s1').dispatchEvent(new t.w.MouseEvent('pointermove',{bubbles:true,clientX:300}));
  bar('s1').dispatchEvent(new t.w.MouseEvent('pointerup',{bubbles:true}));
  assert.equal(t.saved().tasks.find(x=>x.id==='s1').start,0);assert.equal(value('s1'),'16 дек · Ср — 23 дек · Ср');
  t.q('[data-priority-filter="S"]').click();assert.equal(row('c2').hidden,true);assert.equal(value('s1'),'16 дек · Ср — 23 дек · Ср');
  t.q('[data-priority-filter="S"]').click();
  bar('c1').dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.equal(value('s1'),'17 дек · Чт — 23 дек · Ср');
  assert.equal(t.saved().tasks.find(x=>x.id==='s1').start,0);
  // A remotely moved child updates the parent, even if the parent retains its old stored dates.
  const remote=structuredClone(t.saved());remote.tasks.find(x=>x.id==='c2').end=11;t.w.shared.change(remote);
  assert.equal(value('s1'),'17 дек · Чт — 25 дек · Пт');
  t.q('[data-task-id="c2"] [data-delete]').click();assert.equal(value('s1'),value('c1'));
  t.q('[data-task-id="c1"] [data-delete]').click();assert.equal(row('s1').classList.contains('is-story-aggregate'),false);
  assert.equal(bar('s1').querySelector('[data-edge=left]').hidden,false);assert.equal(bar('s1').getAttribute('aria-readonly'),'false');
  assert.equal(value('s1'),'14 дек · Пн — 25 дек · Пт');
  assert.ok(t.w.shared.captures.length>captureCount);
 }finally{t.dom.window.close();season.dom.window.close();}
});
test('Working-date group moves never change stored dates of a story with children',()=>{
 const parent=story('s1','Epic A',0,11),child={...story('c1','Epic A',2,3),parentStoryId:'s1'},other=story('s2','Epic B',0,1);
 const tasks=[parent,child,other],slots=[0,1,2,3,4,7,8,9,10,11];
 assert.deepEqual(core.storyTimeframe(parent,tasks),{start:2,end:3,derived:true});
 assert.deepEqual(core.storyTimeframe(child,tasks),{start:2,end:3,derived:false});
 const moved=core.moveWorkingTaskDates(tasks,tasks,1,slots);
 assert.deepEqual(moved.map(t=>[t.start,t.end]),[[0,11],[3,4],[1,2]]);
 assert.deepEqual(core.storyTimeframe(moved[0],moved),{start:3,end:4,derived:true});
});

test('Resizing a child task updates the story bounds without writing parent dates',()=>{
 const parent=story('s1','Epic A',0,11),child={...story('c1','Epic A',1,2),parentStoryId:'s1'};
 const t=setup({data:{...sprintPlan,tasks:[parent,child]}});try{
  const bar=t.q('[data-task-id="c1"] .task-bar'),parentBar=t.q('[data-task-id="s1"] .task-bar');
  bar.setPointerCapture=()=>{};bar.hasPointerCapture=()=>false;
  bar.closest('.track').getBoundingClientRect=()=>({width:1000});
  const pointer=(target,type,x)=>{const e=new t.w.MouseEvent(type,{bubbles:true,button:0,clientX:x});Object.defineProperty(e,'pointerId',{value:1});target.dispatchEvent(e);};
  pointer(bar.querySelector('[data-edge=right]'),'pointerdown',100);
  pointer(bar,'pointermove',300);
  assert.equal(parentBar.getAttribute('aria-valuetext'),'15 дек · Вт — 18 дек · Пт');
  pointer(bar,'pointerup',300);
  assert.deepEqual(t.saved().tasks.map(x=>[x.start,x.end]),[[0,11],[1,4]]);
  assert.equal(parentBar.querySelector('.bar-duration').textContent,'4 дн.');
 }finally{t.dom.window.close();}
});

test('Season load counts only Must, Should and Could, regardless of filters and backlog priority',async()=>{
 const t=setup({mode:'season',cloud:true}),sprint=setup({data:{...sprintPlan,tasks:[{...story('s1','Epic A',0,4),priority:'W',assignments:[{id:'sa',pct:100}]}]}});try{
  await Promise.resolve();
  const make=(id,priority,pct,end=1)=>({...seasonPlan.tasks[0],id,name:id,start:0,end,assignments:[{id:'sa',pct}],priority});
  t.w.shared.change({...seasonPlan,tasks:[make('must','M',40),make('should','S',30),make('could','C',20),make('wont','W',80),make('blank','',70),make('legacy',undefined,60)]});
  const load=()=>t.q('[data-member="sa"] .load-value').textContent;
  assert.equal(load(),'90%');assert.equal(t.q('#average').textContent,'6%');assert.equal(t.q('[data-sprint="0"] .sprint-overload').hidden,true);
  t.q('[data-priority-filter="M"]').click();assert.equal(t.q('[data-task-id="must"]').hidden,true);assert.equal(load(),'90%');
  t.q('[data-product-toggle="Same product"]').click();assert.equal(load(),'90%');
  t.q('[data-product-toggle="Same product"]').click();t.q('[data-priority-filter="M"]').click();
  t.q('[data-task-id="should"] [data-task-priority]').click();t.q('[data-priority-choice="W"]').click();assert.equal(load(),'60%');
  t.q('[data-task-id="blank"] [data-task-priority]').click();t.q('[data-priority-choice="C"]').click();assert.equal(load(),'130%');
  assert.equal(t.q('[data-sprint="0"] .sprint-overload').hidden,false);
  t.q('[data-sprint="2"]').click();assert.equal(load(),'0%');
  assert.equal(sprint.q('[data-member="sa"] .load-value').textContent,'50%');
 }finally{t.dom.window.close();sprint.dom.window.close();}
});

test('Feodora Bobkova keeps the same team ID and corrected name in both views and login',()=>{
 const sprint=setup(),season=setup({mode:'season'});try{
  for(const t of [season,sprint]){
   assert.equal(t.q('[data-member="fb"] b').textContent,'Феодора');
   assert.equal(t.q('[data-member="fb"] small').textContent,'Бобкова');
  }
  assert.match(fs.readFileSync('dist/auth.js','utf8'),/\['fb','Феодора Бобкова'\]/);
 }finally{sprint.dom.window.close();season.dom.window.close();}
});
