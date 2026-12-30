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
  const [first,second]=w.document.querySelectorAll('.quick input');
  first.blur();await tick();
  first.focus();first.value='Отмена';
  first.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));
  await tick();assert.equal(rows.length,0);
  first.focus();first.value='Звонок';
  $('.quick').requestSubmit();first.blur();await tick();
  assert.equal(rows.length,1);
  assert.equal($('.title').textContent,'Звонок');
  $('.task').click();
  $('#tagInput').value='Планы, Работа, планы';
  $('#tagInput').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));
  assert.equal(w.document.querySelectorAll('#tagList button').length,2);
  $('textarea').value='Детали встречи';
  $('[name=priority]').value='M';
  $('[name=status]').value='archive';
  $('textarea').dispatchEvent(new w.Event('input',{bubbles:true}));
  $('#save').click();await tick();
  assert.equal(rows[0].priority,'M');
  assert.equal(rows[0].project,'tags:v1:["Планы","Работа"]');
  $('#archive').click();await tick();
  $('#search').value='встречи';$('#search').oninput();
  assert.equal($('#results .title').textContent,'Звонок');
  $('#search').value='работа';$('#search').oninput();
  assert.equal($('#results .title').textContent,'Звонок');
  $('.restore').click();await tick();assert.equal(rows[0].status,'todo');
  for(const priority of ['','W','S','C','M'])rows.push({title:priority||'none',priority,status:'todo',id:'x'+priority});
  $('#archive').click();await tick();
  const order=()=>Array.from(w.document.querySelectorAll('#personalBoard .title'),n=>n.textContent);
  assert.deepEqual(order(),['Звонок','M','S','C','W','none']);
  $('.task').click();$('#tagList button').click();
  $('[name=priority]').value='C';$('#save').click();await tick();
  assert.deepEqual(order(),['M','S','Звонок','C','W','none']);
  assert.equal(rows[0].project,'Работа');
  rows[0].project='Старый, проект';
  w.dispatchEvent(new w.Event('focus'));await tick();
  assert.equal($('#personalBoard .tag').textContent,'Старый, проект');
  first.focus();first.value='  Письмо  ';second.focus();await tick();
  assert.equal(w.document.activeElement,second);
  assert.equal(first.value,'');
  assert.equal(rows.at(-1).title,'Письмо');
  assert.equal(rows.at(-1).status,'todo');
  second.value='Встреча';second.blur();await tick();
  assert.equal(rows.at(-1).title,'Встреча');
  assert.equal(rows.at(-1).status,'doing');
  assert.equal(second.value,'');
  w.Date.now=()=>Date.parse('2026-12-29T22:00:00Z'); // Wednesday in Moscow
  rows.splice(0,rows.length,...[
    ['Вчера','2026-12-29','C','Работа'],
    ['Сегодня','2026-12-30','M','tags:v1:["Дом","Планы"]'],
    ['Вс','2027-01-03','S','работа'],
    ['Пн','2027-01-04','M','Дом'],
    ['Без даты',null,'M','Дом']
  ].map(([title,due,priority,project])=>({title,due,priority,project,status:'todo'})));
  w.dispatchEvent(new w.Event('focus'));await tick();
  $('[data-period=today]').click();
  assert.deepEqual(order(),['Сегодня','Вчера']);
  $('[data-period=week]').click();
  assert.deepEqual(order(),['Сегодня','Вс','Вчера']);
  $('#chooseTags').click();
  const tagBox=name=>Array.from(w.document.querySelectorAll('#filterOptions label')).find(l=>l.textContent===name).firstChild;
  tagBox('Работа').click();
  assert.deepEqual(order(),['Вс','Вчера']);
  assert.equal($('.count').textContent,'2');
  tagBox('Планы').click();
  assert.deepEqual(order(),['Сегодня','Вс','Вчера']);
  $('#activeTags button').click();
  assert.deepEqual(order(),['Сегодня']);
  $('#resetFilters').click();
  assert.equal(order().length,5);
  assert.equal($('#resetFilters').hidden,true);
});