const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const {JSDOM}=require('jsdom'),core=require('../dist/sync-core');
test('Shared sync reconciles changed rows after an initial read and keeps unchanged entities',async()=>{
 const dom=new JSDOM('',{url:'https://advinone.github.io/Tracker/',runScripts:'outside-only'}),w=dom.window;
 try{
  w.TrackerSyncCore=core;w.structuredClone=structuredClone;
  const row=(id,version)=>({id:'t:'+id,kind:'task',deleted:false,version,payload:{name:id,product:'P',start:0,end:1,position:0,assignments:{}}});
  const calls=[];let returned=[row('a',1),row('b',1)];
  w.trackerClient={from(table){const call={table};calls.push(call);const q={select(){return q},eq(){return q},gte(field,cutoff){call.field=field;call.cutoff=cutoff;return q},order(){return q},limit(){return q},gt(){return q},then(resolve){return Promise.resolve({data:returned,error:null}).then(resolve)}};return q;}};
  w.eval(fs.readFileSync('dist/cloud-sync.js','utf8'));
  let plan;const tracker=new w.SharedTracker({boardId:'test'},p=>{plan=p},()=>{});
  await tracker.refresh();assert.equal(calls[0].field,undefined);assert.equal(plan.tasks.length,2);
  returned=[row('a',2)];await tracker.refresh();
  assert.equal(calls[1].field,'updated_at');assert.ok(calls[1].cutoff);assert.equal(plan.tasks.length,2);assert.equal(tracker.entities.get('t:a').version,2);assert.equal(tracker.entities.get('t:b').version,1);
 }finally{w.close();}
});
