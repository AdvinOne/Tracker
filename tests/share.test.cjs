const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
function setup(hash='',locked=false){
 const dom=new JSDOM(fs.readFileSync('dist/index.html','utf8'),{url:'https://advinone.github.io/Tracker/?ignored=1'+hash,runScripts:'outside-only'}),w=dom.window,d=w.document;
 w.TRACKER_CLOUD={boardId:'test'};w.ResizeObserver=class{observe(){}};w.TextEncoder=TextEncoder;w.structuredClone=structuredClone;d.queryCommandState=()=>false;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){if(!this.open)return;this.open=false;this.dispatchEvent(new w.Event('close'));};
 const tasks=[{id:'a',name:'Task A',product:'Школа & курс',start:0,end:1,assignments:[],description:'<p>Text</p>'}];
 w.localStorage.setItem('rhythm-plan-2027-v2',JSON.stringify({tasks,trash:[],hiddenProducts:['Школа & курс'],hiddenPriorities:['']}));
 let authorize;w.trackerAuthReady=new Promise(resolve=>authorize=()=>{d.querySelector('main').hidden=false;resolve();});
 w.SharedTracker=class{constructor(config,change,status){this.change=change;this.status=status;this.ready=false;w.shared=this;}start(){}stop(){}endAction(){}capture(){throw Error('Sharing must never write shared data');}};
 if(!locked)authorize();
 for(const file of ['sync-core.js','product-info.js','priorities.js','app.js'])w.eval(fs.readFileSync('dist/'+file,'utf8'));
 const loaded=()=>{w.shared.ready=true;w.shared.change({tasks,trash:[],productColors:{'Школа & курс':'#739653'},productDetails:{'Школа & курс':{description:'Product'}}});w.shared.status('saved');};
 return {dom,w,d,tasks,authorize,loaded};
}
test('Shared task waits for authorization and cloud data; opens read-only despite personal filters',async()=>{
 const t=setup('#task=a',true);try{
 await tick();assert.equal(t.d.querySelector('dialog').open,false);assert.equal(t.w.shared,undefined);
 t.authorize();await tick();assert.equal(t.d.querySelector('dialog').open,false);
 t.loaded();assert.equal(t.d.querySelector('dialog').open,true);assert.equal(t.d.querySelector('#productInfoTitle').textContent,'Task A');assert.equal(t.d.querySelector('.rich-editor').getAttribute('contenteditable'),'false');
 assert.equal(t.d.querySelector('.task-row').hidden,true);assert.equal(t.w.location.hash,'#task=a');
 t.d.querySelector('.product-info-close').click();assert.equal(t.w.location.hash,'');t.w.shared.status('saved');assert.equal(t.d.querySelector('dialog').open,false);
 }finally{t.dom.window.close();}
});
test('Share copies task/product links only, without current query or session values; nothing is saved',async()=>{
 const t=setup('#task=a');try{
 await tick();t.loaded();let copied;t.w.navigator.clipboard={writeText:async url=>copied=url};
 t.d.querySelector('.product-info-share').click();await tick();assert.equal(copied,'https://advinone.github.io/Tracker/#task=a');assert.equal(t.d.querySelector('.product-share-feedback').textContent,'Ссылка скопирована');
 t.tasks[0].name='Renamed';t.w.shared.change({tasks:t.tasks,trash:[],productColors:{'Школа & курс':'#739653'},productDetails:{}});t.d.querySelector('.product-info-share').click();await tick();assert.equal(copied,'https://advinone.github.io/Tracker/#task=a');
 t.w.location.hash='product='+encodeURIComponent('Школа & курс');await tick();assert.equal(t.d.querySelector('#productInfoTitle').textContent,'Школа & курс');t.d.querySelector('.product-info-share').click();await tick();assert.equal(new URLSearchParams(new URL(copied).hash.slice(1)).get('product'),'Школа & курс');
 }finally{t.dom.window.close();}
});
test('Unavailable clipboard offers a selected read-only link, while deleted targets show a notice',async()=>{
 const t=setup('#task=a');try{
 await tick();t.loaded();t.w.navigator.clipboard={writeText:async()=>{throw Error('denied');}};
 t.d.querySelector('.product-info-share').click();await tick();const input=t.d.querySelector('.product-share-fallback input');assert.equal(input.readOnly,true);assert.equal(input.value,'https://advinone.github.io/Tracker/#task=a');assert.equal(t.d.activeElement,input);
 t.w.location.hash='task=missing';await tick();assert.equal(t.d.querySelector('dialog').open,false);assert.equal(t.d.querySelector('#undoNotice').hidden,false);
 }finally{t.dom.window.close();}
});
test('Auth loss hides an open document while retaining its incoming target for login',async()=>{
 const t=setup('#task=a');try{
 await tick();t.loaded();t.d.querySelector('main').hidden=true;t.w.dispatchEvent(new t.w.Event('tracker-auth-lost'));assert.equal(t.d.querySelector('dialog').open,false);assert.equal(t.w.location.hash,'#task=a');
 }finally{t.dom.window.close();}
});
