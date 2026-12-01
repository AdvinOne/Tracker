const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom'),core=require('../dist/sync-core.js');
const task=(id,product='School',priority)=>({id,name:'Task '+id,product,start:0,end:2,assignments:[],...(priority===undefined?{}:{priority})});
test('Priority roundtrip, independent edits, older clients and undo preserve other fields',()=>{
 for(const priority of ['M','S','C','W','',undefined]){
  const original=task('a','School',priority),base=core.toEntities({tasks:[original]});
  assert.equal(core.toPlan(base).tasks[0].priority,priority);
  const older={...original,name:'Renamed'};delete older.priority;
  const ops=core.diffEntities(base,core.toEntities({tasks:[older]}));
  assert.ok(ops.every(op=>op.patches.every(p=>p.path[0]!=='priority')));
 }
 const base=core.toEntities({tasks:[task('a')]});
 const changed=core.diffEntities(base,core.toEntities({tasks:[task('a','School','M')]}));
 assert.deepEqual(changed[0].patches,[{path:['priority'],value:'M'}]);
 for(const op of changed)core.applyOperation(base,op);
 core.applyOperation(base,{id:'t:a',kind:'task',action:'patch',patches:[{path:['description'],value:'Keep'},{path:['start'],value:1}]});
 core.applyOperation(base,{id:'t:a',kind:'task',action:'patch',patches:[{path:['priority'],remove:true}]});
 const result=core.toPlan(base).tasks[0];assert.equal(result.priority,undefined);assert.equal(result.description,'Keep');assert.equal(result.start,1);
});
function setup(){
 const dom=new JSDOM(fs.readFileSync('dist/index.html','utf8'),{url:'http://localhost',runScripts:'outside-only'}),w=dom.window;
 w.TRACKER_CLOUD={boardId:'test'};w.ResizeObserver=class{observe(){}};w.TextEncoder=TextEncoder;w.structuredClone=structuredClone;w.document.queryCommandState=()=>false;
 w.localStorage.setItem('rhythm-plan-2027-v2',JSON.stringify({tasks:[task('a'),task('b','School','M'),task('c','Other','S')],trash:[],activeTaskId:'a'}));
 for(const file of ['sync-core.js','product-info.js','priorities.js','app.js'])w.eval(fs.readFileSync('dist/'+file,'utf8'));
 return {dom,w,d:w.document,plan:()=>JSON.parse(w.localStorage.getItem('rhythm-plan-2027-v2'))};
}
test('Priority picker changes only its task; intersection filters preserve data and selection',()=>{
 const {dom,w,d,plan}=setup();try{
 const q=s=>d.querySelector(s),row=id=>q(`[data-task-id="${id}"]`);
 const button=row('b').querySelector('[data-task-priority]');button.click();
 assert.equal(q('#priorityPicker').hidden,false);assert.equal(q('#selectedTaskName').textContent,'Task a');
 q('[data-priority-choice="C"]').click();
 assert.equal(plan().tasks.find(t=>t.id==='b').priority,'C');assert.equal(plan().tasks.find(t=>t.id==='a').priority,undefined);
 assert.deepEqual(plan().tasks.map(t=>t.id),['a','b','c']);
 q('[data-priority-filter=""]').click();assert.equal(row('a').hidden,true);assert.equal(row('b').hidden,false);assert.equal(q('#selectedTaskName').textContent,'Task b');
 q('[data-product-toggle="School"]').click();assert.equal(row('b').hidden,true);assert.equal(row('c').hidden,false);
 assert.equal(q('[data-priority-filter=""]').textContent,'—');assert.ok(!q('#priorityFilters').textContent.includes('MoSCoW'));
 assert.deepEqual(plan().hiddenPriorities,['']);assert.equal(core.toEntities(plan()).get('t:a').payload.hiddenPriorities,undefined);
 q('[data-product-toggle="School"]').click();row('b').querySelector('[data-task-priority]').click();
 q('[data-priority-choice=""]').click();assert.equal(row('b').hidden,true);assert.equal(plan().tasks.find(t=>t.id==='b').priority,'');
 assert.equal(q('#selectedTaskName').textContent,'Task c');
 }finally{dom.window.close();}
});
test('Refreshing shared task data preserves an open picker; hiding its task closes it',()=>{
 const {dom,d}=setup();try{
 d.querySelector('[data-task-priority]').click();const menu=d.querySelector('#priorityPicker'),option=menu.querySelector('[data-priority-choice="M"]');
 option.focus();d.querySelector('#next').click();assert.equal(menu.hidden,false);assert.equal(menu.querySelector('[data-priority-choice="M"]'),option);
 d.querySelector('[data-priority-filter=""]').click();assert.equal(menu.hidden,true);
 }finally{dom.window.close();}
});
