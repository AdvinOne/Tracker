const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('Access-only editor appears in login and passes membership authorization',async()=>{
 const dom=new JSDOM(fs.readFileSync('dist/index.html','utf8'),{url:'http://localhost',runScripts:'outside-only'}),w=dom.window;try{
 let signedIn=null;const filters=[];w.TRACKER_CLOUD={url:'https://example.com',key:'public-test-key',boardId:'test-board'};
 w.createSupabaseClient=()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}}),signInWithPassword:async credentials=>{signedIn=credentials;return {data:{session:{user:{id:'idar-test'}}}};}},from:table=>({select(){assert.equal(table,'tracker_members');return this;},eq(key,value){filters.push([key,value]);return this;},maybeSingle:async()=>({data:{member_code:'it'}})})});
 w.eval(fs.readFileSync('dist/auth.js','utf8'));await tick();const d=w.document;
 assert.equal(d.querySelector('#loginMember option[value="it"]').textContent,'Идар Табухов');
 d.getElementById('loginMember').value='it';d.getElementById('loginPassword').value='test-only-password';d.getElementById('loginForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(signedIn.email,'it@tracker.internal');assert.equal(d.querySelector('main').hidden,false);assert.equal(d.getElementById('signedInName').textContent,'Идар Табухов');assert.deepEqual(filters,[['user_id','idar-test'],['board_id','test-board']]);
 }finally{dom.window.close();}
});
test('Access-only editor is absent from the 12-person workload and assignment picker',()=>{
 const dom=new JSDOM(fs.readFileSync('dist/index.html','utf8'),{url:'http://localhost',runScripts:'outside-only'}),w=dom.window;try{
 w.TRACKER_CLOUD={boardId:'test'};w.ResizeObserver=class{observe(){}};w.TextEncoder=TextEncoder;w.structuredClone=structuredClone;
 for(const file of ['sync-core.js','product-info.js','priorities.js','app.js'])w.eval(fs.readFileSync('dist/'+file,'utf8'));
 const d=w.document;assert.equal(d.getElementById('teamCount').textContent,'12 человек');assert.ok(!d.getElementById('people').textContent.includes('Табухов'));d.getElementById('addPerson').click();assert.ok(!d.getElementById('personOptions').textContent.includes('Табухов'));
 }finally{dom.window.close();}
});
