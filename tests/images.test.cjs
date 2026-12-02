const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const board='4f3bd94f-4f60-4756-b865-c9af7ef82e6e',path=board+'/11111111-2222-3333-4444-555555555555.webp';
function setup(images){
 const dom=new JSDOM('<span id="saveState">Saved</span>',{url:'https://example.com',runScripts:'outside-only'}),w=dom.window;
 w.TRACKER_CLOUD={boardId:board};w.TextEncoder=TextEncoder;w.document.queryCommandState=()=>false;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.eval(fs.readFileSync('dist/product-info.js','utf8'));const data={description:'<p>BeforeAfter</p>',result:'Keep'},writes=[];
 const info=new w.ProductInfo({images,read:()=>data,write:(id,field,value,kind)=>{data[field]=value;writes.push({id,field,value,kind});},end(){}});
 info.open('task-a',null,{kind:'task'});info.setEditing(true);const editor=info.editors[0];
 const range=w.document.createRange();range.setStart(editor.firstChild.firstChild,6);range.collapse(true);w.getSelection().removeAllRanges();w.getSelection().addRange(range);
 w.document.execCommand=(command,ui,html)=>{assert.equal(command,'insertHTML');const r=w.getSelection().getRangeAt(0);r.deleteContents();const fragment=r.createContextualFragment(html),last=fragment.lastChild;r.insertNode(fragment);r.setStartAfter(last);r.collapse(true);return true;};
 return {dom,w,info,editor,range,data,writes};
}
test('Only board-owned image references survive normalization; signed URLs and unsafe attributes never persist',()=>{
 const t=setup();try{
 const {sanitize}=t.w.TrackerRichText;
 const html=`<img src="https://evil.example/track" data-tracker-image="${path}" onerror="x()" style="float:right;width:9000px" width="9000" alt="Example">`;
 const clean=sanitize(html);assert.equal(clean,`<img data-tracker-image="${path}" alt="Example">`);assert.equal(sanitize(clean),clean);
 assert.equal(sanitize('<img src="data:image/png;base64,abc"><img src="javascript:x()"><svg><image href="x"/></svg>'),'');
 assert.equal(sanitize(`<img data-tracker-image="${path.replace(board,'00000000-0000-0000-0000-000000000000')}">`),'');
 assert.equal(sanitize(`<img data-tracker-image="${board}/../x.png">`),'');
 }finally{t.dom.window.close();}
});
test('Upload inserts at the captured caret, saves only that field, and leaves native insertion undo available',async()=>{
 const t=setup({upload:async()=>path,hydrate(){}});try{
 await t.info.insertImage({}, {editor:t.editor,range:t.range,epoch:t.info.epoch});
 assert.ok(t.data.description.indexOf('Before')<t.data.description.indexOf('<img'));assert.ok(t.data.description.indexOf('<img')<t.data.description.indexOf('After'));
 assert.equal(t.data.result,'Keep');assert.equal(t.writes.length,1);assert.equal(t.writes[0].id,'task-a');assert.equal(t.writes[0].kind,'task');
 t.info.setEditing(false);assert.equal(t.editor.querySelector('img').dataset.trackerImage,path);
 }finally{t.dom.window.close();}
});
test('Upload failures retain existing text; closing or changing document discards late results',async()=>{
 const t=setup({upload:async()=>{throw Error('Offline');},hydrate(){}});try{
 await t.info.insertImage({}, {editor:t.editor,range:t.range,epoch:t.info.epoch});assert.equal(t.writes.length,0);assert.equal(t.editor.textContent,'BeforeAfter');assert.equal(t.info.dialog.querySelector('.product-info-error').textContent,'Offline');
 let resolve;t.info.images.upload=()=>new Promise(r=>resolve=r);
 const pending=t.info.insertImage({}, {editor:t.editor,range:t.range,epoch:t.info.epoch});t.info.close();t.info.open('other');resolve(path);await pending;assert.equal(t.writes.length,0);
 }finally{t.dom.window.close();}
});
test('Background refresh retains hydrated images and an uploading editor without replacing its caret',async()=>{
 let resolve;const t=setup({upload:()=>new Promise(r=>resolve=r),hydrate(){}});try{
 const p=t.editor.firstChild,pending=t.info.insertImage({}, {editor:t.editor,range:t.range,epoch:t.info.epoch});
 t.w.document.body.focus();t.info.refresh();assert.equal(t.editor.firstChild,p);resolve(path);await pending;
 t.info.setEditing(false);const img=t.editor.querySelector('img');img.src='https://example.com/temporary-signed-url';img.dataset.imageStatus='ready';t.info.refresh();assert.equal(t.editor.querySelector('img'),img);assert.ok(!t.data.description.includes('signed-url'));
 }finally{t.dom.window.close();}
});
test('Image storage rejects unsupported files and reuses signed URL requests without saving tokens',async()=>{
 const t=setup();try{
 t.w.eval(fs.readFileSync('dist/rich-images.js','utf8'));const store=t.w.TrackerImages.create();
 await assert.rejects(store.prepare({type:'image/svg+xml',size:100}),/PNG/);await assert.rejects(store.prepare({type:'image/png',size:11*1024*1024}),/10 МБ/);
 let calls=0;t.w.trackerClient={storage:{from:bucket=>{assert.equal(bucket,'tracker-images');return {createSignedUrl:async()=>{calls++;return {data:{signedUrl:'https://example.com/signed'},error:null};}};}}};
 const urls=await Promise.all([store.url(path),store.url(path)]);assert.equal(urls[0],urls[1]);assert.equal(calls,1);await store.url(path);assert.equal(calls,1);
 }finally{t.dom.window.close();}
});
