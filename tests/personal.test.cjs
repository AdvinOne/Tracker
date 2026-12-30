const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const read=p=>fs.readFileSync('dist/'+p,'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
for(const code of ['sa','ak'])test('Personal navigation: '+code,async t=>{
  const {window:w}=new JSDOM(read('personal.html'),{runScripts:'outside-only',url:'https://example.org/personal.html'});
  t.after(()=>w.close());
  const $=s=>w.document.querySelector(s);
  const rows=[];
  w.TRACKER_CLOUD={boardId:'board'};
  w.createSupabaseClient=()=>({
    auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user:{id:code}}}})},
    from(table){
      assert.ok(['tracker_members','tracker_personal_tasks'].includes(table));
      return {
        select(){return this},eq(){return this},order(){return this},
        maybeSingle:async()=>({data:{member_code:code}}),
        range:async()=>({data:structuredClone(rows)}),
        insert(values){rows.push({id:'1',project:'',description:'',priority:'',...values});return this},
        update(values){Object.assign(rows[0],values,{archived_at:new Date().toISOString()});return this},
        single:async()=>({data:{...rows[0]}})
      };
    }
  });
  w.eval(read('auth.js'));await tick();
  assert.equal(!!$('[data-personal]'),code==='sa');
  if(code!=='sa')return;
  $('#editor').showModal=function(){this.open=true};
  $('#editor').close=function(){this.open=false};
  await w.eval(read('personal.js'));
  assert.deepEqual(Array.from(w.document.querySelectorAll('.quick button'),b=>b.textContent),['+','+']);
  assert.equal($('.quick input').placeholder,'');
  $('.quick button').click();
  assert.equal(w.document.activeElement,$('.quick input'));
  $('.quick input').value='   ';
  $('.quick').requestSubmit();await tick();
  assert.equal(rows.length,0);
  assert.equal($('#editor').open,false);
  $('.quick input').value='Звонок';
  $('.quick').requestSubmit();await tick();
  assert.equal($('.title').textContent,'Звонок');
  $('.task').click();
  $('textarea').value='Детали встречи';
  $('[name=priority]').value='M';
  $('[name=status]').value='archive';
  $('textarea').dispatchEvent(new w.Event('input',{bubbles:true}));
  $('#save').click();await tick();
  assert.equal(rows[0].priority,'M');
  $('#archive').click();await tick();
  $('#search').value='встречи';$('#search').oninput();
  assert.equal($('#results .title').textContent,'Звонок');
  $('.restore').click();await tick();assert.equal(rows[0].status,'todo');
});