const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom'),core=require('../dist/backlog-core'),sync=require('../dist/sync-core');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const product=(n,name)=>({id:id(n),name,color:'#739653',position:n*1024,deleted:false});
const epic=(n,p,name,priority,effort)=>({id:id(n),productId:id(p),name,priority,effort,description:'',position:n*1024,deleted:false});
const fixture={products:[product(1,'School'),product(2,'Pre-school')],epics:[epic(11,1,'Could first','C',5),epic(12,1,'Must second','M',1),epic(13,1,'Should third','S',4),epic(14,1,'Unrated','',0),epic(15,2,'Other product','M',2),{...epic(16,1,'Deleted','M',5),deleted:true}]};
function setup({data=fixture,hash='',stored,planning=null}={}){
  const dom=new JSDOM(fs.readFileSync('dist/backlog.html','utf8'),{url:'https://advinone.github.io/Tracker/backlog.html'+hash,runScripts:'outside-only'}),w=dom.window,d=w.document;
  w.TextEncoder=TextEncoder;w.structuredClone=structuredClone;w.TRACKER_CLOUD={boardId:'4f3bd94f-4f60-4756-b865-c9af7ef82e6e'};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'))}};
  d.queryCommandState=()=>false;d.querySelector('main').hidden=false;
  if(stored)w.localStorage.setItem('rhythm-backlog-product-v1',stored);
  w.trackerAuthReady=Promise.resolve();
  if(planning)w.trackerClient={rpc:async(name,args)=>planning(name,args)};
  w.SharedTracker=class{constructor(config,apply,status){this.config=config;this.apply=apply;this.status=status;this.ready=true;this.captures=[];w.shared=this;}start(){this.apply(structuredClone(data));this.status('saved');}capture(plan){this.captures.push(structuredClone(plan));}endAction(){}stop(){}};
  for(const f of ['sync-core.js','backlog-core.js','product-info.js','backlog.js'])w.eval(fs.readFileSync('dist/'+f,'utf8'));
  const q=s=>d.querySelector(s),qa=s=>[...d.querySelectorAll(s)];
  return {dom,w,d,q,qa,rows:()=>qa('[data-backlog-epic]').map(r=>r.querySelector('.backlog-epic-name').textContent),change:(el,v)=>{el.value=v;el.dispatchEvent(new w.Event('change',{bubbles:true}));},submit:()=>q('#backlogEpicForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})),last:()=>w.shared.captures.at(-1)};
}
test('Backlog entities are independent and MoSCoW sorting ignores effort',()=>{
  const entities=core.toEntities(fixture);
  assert.deepEqual(core.toPlan(entities),fixture);
  assert.deepEqual(core.visibleEpics(fixture,id(1)).map(e=>e.name),['Must second','Should third','Could first','Unrated']);
  assert.deepEqual(core.visibleEpics(fixture,id(1),new Set(['S'])).map(e=>e.name),['Must second','Could first','Unrated']);
  const changed=structuredClone(fixture);changed.epics[0].effort=2;
  const diff=sync.diffEntities(entities,core.toEntities(changed));
  assert.deepEqual(diff,[{id:'e:'+id(11),kind:'epic',action:'patch',patches:[{path:['effort'],value:2}]}]);
  assert.deepEqual(sync.undoChanges(entities,core.toEntities(changed))[0].patches,[{path:['effort'],value:5}]);
  assert.deepEqual(core.visibleEpics(changed,id(1)).map(e=>e.name),core.visibleEpics(fixture,id(1)).map(e=>e.name));
});
test('Backlog page shows one product, priority filters, compact five-dot estimates and separate cloud scope',async()=>{
  const t=setup();try{
    await Promise.resolve();
    const {q,qa}=t;
    assert.equal(t.w.shared.config.scope,'backlog');assert.equal(t.w.shared.config.entityTable,'tracker_backlog_entities');assert.equal(t.w.shared.config.mutateRpc,'tracker_backlog_mutate');assert.equal(t.w.shared.config.undoRpc,'tracker_backlog_undo');
    assert.deepEqual(t.rows(),['Must second','Should third','Could first','Unrated']);
    assert.equal(qa('[data-backlog-product][aria-pressed=true]').length,1);assert.equal(q('#sprintStart'),null);
    assert.equal(q('[data-backlog-epic="'+id(12)+'"]').querySelectorAll('.backlog-effort-dot.is-filled').length,1);
    q('[data-effort-context="row"][data-epic-id="'+id(12)+'"][data-effort="5"]').click();
    assert.equal(t.last().epics.find(e=>e.id===id(12)).effort,5);assert.equal(q('[data-backlog-epic="'+id(12)+'"]').querySelectorAll('.is-filled').length,5);
    assert.deepEqual(t.rows(),['Must second','Should third','Could first','Unrated']);
    q('[data-backlog-product="'+id(2)+'"]').click();assert.deepEqual(t.rows(),['Other product']);
    q('[data-backlog-filter="M"]').click();assert.deepEqual(t.rows(),[]);assert.equal(q('#backlogEmpty').hidden,false);
    q('[data-backlog-filter="M"]').click();q('[data-backlog-product="'+id(1)+'"]').click();
    t.change(q('[data-backlog-priority="'+id(11)+'"]'),'M');
    assert.deepEqual(t.rows(),['Could first','Must second','Should third','Unrated']);
    assert.equal(t.last().epics.find(e=>e.id===id(11)).priority,'M');
  }finally{t.dom.window.close();}
});
test('Creating epics in existing or new products opens the familiar rich editor; metadata and description save separately',async()=>{
  const t=setup({data:{products:[],epics:[]}});try{
    await Promise.resolve();const {q,qa}=t;
    q('#addBacklogEpic').click();assert.equal(q('#backlogProduct').value,'new');assert.equal(q('#newBacklogProductField').hidden,false);
    q('#newBacklogProduct').value='New product';q('#backlogEpicName').value='New epic';q('#backlogEpicPriority').value='S';q('[data-effort-context="draft"][data-effort="3"]').click();t.submit();
    let plan=t.last();assert.equal(plan.products.length,1);assert.equal(plan.epics.length,1);assert.equal(plan.epics[0].productId,plan.products[0].id);assert.equal(plan.epics[0].effort,3);
    assert.equal(q('.product-info-dialog').open,true);assert.equal(qa('.rich-editor').length,2);
    assert.ok(q('[data-image-upload]'));const editor=q('.rich-editor'),image='4f3bd94f-4f60-4756-b865-c9af7ef82e6e/01234567-89ab-4cde-8fab-0123456789ab.webp';
    editor.innerHTML='<p><b>Feature</b></p><img data-tracker-image="'+image+'"><script>bad()</script>';editor.dispatchEvent(new t.w.Event('input',{bubbles:true}));
    plan=t.last();assert.ok(plan.epics[0].description.includes('data-tracker-image'));assert.ok(!plan.epics[0].description.includes('script'));assert.equal(plan.epics[0].priority,'S');
    q('.product-info-close').click();q('#addBacklogEpic').click();assert.equal(q('#backlogProduct').value,plan.products[0].id);q('#backlogEpicName').value='Second epic';t.submit();
    assert.equal(t.last().products.length,1);assert.equal(t.last().epics.length,2);
    q('.product-info-close').click();q('[data-backlog-info="'+plan.epics[0].id+'"]').click();assert.equal(q('#productInfoTitle').textContent,'New epic');
    q('.product-info-edit').click();q('.backlog-remove-epic').click();assert.equal(t.last().epics.find(e=>e.id===plan.epics[0].id).deleted,true);assert.deepEqual(t.rows(),['Second epic']);
  }finally{t.dom.window.close();}
});
test('Backlog deep links select the correct product and existing planning modes remain separate',async()=>{
  const t=setup({hash:'#epic='+id(15),stored:id(1)});try{
    await Promise.resolve();assert.deepEqual(t.rows(),['Other product']);assert.equal(t.q('#productInfoTitle').textContent,'Other product');assert.equal(t.q('.product-info-dialog').open,true);
    const index=fs.readFileSync('dist/index.html','utf8');assert.match(index,/href="backlog.html" data-plan-mode="backlog"/);assert.match(t.d.querySelector('[data-plan-mode="sprint"]').getAttribute('href'),/^\.\/\?mode=sprint$/);
    assert.ok(!index.includes('backlog.js'));assert.ok(!fs.readFileSync('dist/backlog.html','utf8').includes('src="app.js'));
  }finally{t.dom.window.close();}
});

test('Selected backlog product settings rename it, reject duplicates, and soft-delete only after confirmation',async()=>{
  const t=setup();try{
    await Promise.resolve();const {q}=t;
    const settings=()=>q('[data-backlog-product-info="'+id(1)+'"]');
    settings().click();assert.equal(q('#backlogProductDialog').open,true);assert.equal(q('#editBacklogProductName').value,'School');
    const form=q('#backlogProductForm'),save=()=>form.dispatchEvent(new t.w.Event('submit',{bubbles:true,cancelable:true}));
    q('#editBacklogProductName').value='Pre-school';save();assert.equal(q('#backlogProductError').hidden,false);assert.equal(t.w.shared.captures.length,0);
    q('#editBacklogProductName').value='New school name';save();assert.equal(q('#backlogProductDialog').open,false);
    assert.ok(q('[data-backlog-product="'+id(1)+'"]').textContent.includes('New school name'));assert.equal(t.last().products.find(p=>p.id===id(1)).name,'New school name');
    assert.deepEqual(t.last().epics,fixture.epics);assert.deepEqual(t.rows(),['Must second','Should third','Could first','Unrated']);
    settings().click();q('#deleteBacklogProduct').click();assert.equal(q('#backlogProductDeleteConfirm').hidden,false);assert.match(q('#backlogProductDeleteMessage').textContent,/4/);
    q('#cancelBacklogProductDelete').click();assert.equal(q('#backlogProductDeleteConfirm').hidden,true);assert.equal(t.last().products.find(p=>p.id===id(1)).deleted,false);
    q('#deleteBacklogProduct').click();q('#confirmBacklogProductDelete').click();
    assert.equal(t.last().products.find(p=>p.id===id(1)).deleted,true);assert.deepEqual(t.last().epics,fixture.epics);assert.deepEqual(t.rows(),['Other product']);
    const restored=structuredClone(t.last());restored.products.find(p=>p.id===id(1)).deleted=false;
    t.w.shared.undo=async()=>{t.w.shared.apply(restored);return 'undone';};
    t.d.body.dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true}));await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(t.rows(),['Must second','Should third','Could first','Unrated']);
    assert.ok(settings());assert.equal(t.w.localStorage.getItem('rhythm-backlog-product-v1'),id(1));
  }finally{t.dom.window.close();}
});

test('Creating a backlog epic reveals its selected priority even if that filter was disabled',async()=>{
  const t=setup();try{
    await Promise.resolve();const {q}=t;
    q('[data-backlog-filter="M"]').click();q('[data-backlog-filter="C"]').click();
    q('#addBacklogEpic').click();q('#backlogEpicName').value='Visible new epic';q('#backlogEpicPriority').value='M';t.submit();
    assert.ok(t.rows().includes('Visible new epic'));
    assert.equal(q('[data-backlog-filter="M"]').getAttribute('aria-pressed'),'true');
    assert.equal(q('[data-backlog-filter="C"]').getAttribute('aria-pressed'),'false');
    q('.product-info-close').click();
  }finally{t.dom.window.close();}
});

test('Backlog planning status is computed from catalog IDs, independent of priority and effort, and refreshes without writing',async()=>{
  let response={data:[{epic_id:id(12),in_season:true,in_sprint:false},{epic_id:id(11),in_season:false,in_sprint:true},{epic_id:id(13),in_season:true,in_sprint:true}],error:null},calls=0;
  const t=setup({planning:(name,args)=>{calls++;assert.equal(name,'tracker_catalog_planned_epics');assert.equal(args.p_board,t.w.TRACKER_CLOUD.boardId);return response;}});
  try{
    const tick=()=>new Promise(resolve=>setImmediate(resolve));
    await tick();
    const badge=n=>t.q('[data-backlog-epic="'+id(n)+'"] [data-planning-status]');
    assert.equal(badge(12).textContent,'Запланирован');assert.equal(badge(12).title,'Есть в сезоне');
    assert.equal(badge(11).textContent,'Запланирован');assert.equal(badge(11).title,'Есть в спринте');
    assert.equal(badge(13).title,'Есть в сезоне и спринте');assert.equal(badge(14).textContent,'Backlog');
    assert.equal(t.w.shared.captures.length,0);
    t.change(t.q('[data-backlog-priority="'+id(12)+'"]'),'W');
    assert.equal(badge(12).textContent,'Запланирован');assert.equal(t.last().epics.find(e=>e.id===id(12)).planningStatus,undefined);
    const captures=t.w.shared.captures.length;
    response={data:[{epic_id:id(14),in_season:false,in_sprint:true}],error:null};
    t.w.dispatchEvent(new t.w.Event('online'));await tick();
    assert.equal(badge(12).textContent,'Backlog');assert.equal(badge(14).textContent,'Запланирован');assert.equal(t.w.shared.captures.length,captures);
    response={data:null,error:{message:'network'}};
    t.w.dispatchEvent(new t.w.Event('online'));await tick();assert.equal(badge(14).textContent,'—');assert.equal(badge(12).dataset.planningStatus,'unknown');
    assert.equal(calls,3);
  }finally{t.dom.window.close();}
});
