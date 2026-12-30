(async function(){
  'use strict';
  await window.trackerAuthReady;
  if(!window.trackerPersonalAccess){ location.replace('./');return; }
  const $=id=>document.getElementById(id);
  const db=()=>window.trackerClient.from('tracker_personal_tasks');
  const columns={todo:'Что сделать',doing:'В работе',done:'Сделано'};
  const modal=$('editor'), form=$('edit'), board=$('personalBoard');
  let tasks=[], current=null, timer, pending=null, loading=false, version=0, dirty=false;
  const el=(tag,cls='',text='')=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  function button(text,action,cls=''){
    const node=el('button',cls,text);node.type='button';node.onclick=action;return node;
  }
  const moscow=d=>new Date(d).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});
  const date=(day,year=false)=>new Date(day+'T12:00:00Z').toLocaleDateString('ru-RU',{
    timeZone:'UTC',day:'numeric',month:year?'long':'short',year:year?'numeric':undefined
  }).replace(/ г\.$|\.$/,'');
  function error(message=''){
    $('problem').hidden=!message;$('problem').textContent=message;
    if(message && modal.open)$('saved').textContent=message;
  }
  async function load(){
    if(loading||pending||modal.open)return;
    const revision=version;
    loading=true;
    try{
      const all=[];
      for(let offset=0;;offset+=500){
        const {data,error:fail}=await db().select('*').order('created_at').order('id').range(offset,offset+499);
        if(fail)throw fail;
        all.push(...data);
        if(data.length<500)break;
      }
      if(revision!==version||modal.open)return;
      tasks=all;render();error();$('state').textContent='';
    }catch{error('Не удалось загрузить задачи. Проверь связь и обнови страницу.');}
    finally{loading=false;}
  }
  async function write(task,patch){
    while(pending)await pending;
    version++;
    const run=async()=>{
      try{
        let query=task?(patch?db().update(patch):db().delete()).eq('id',task.id).eq('updated_at',task.updated_at):db().insert(patch);
        const {data,error:fail}=await query.select().single();
        if(fail)throw fail;
        if(!task)tasks.push(data);
        else if(patch)Object.assign(task,data);
        else tasks=tasks.filter(t=>t!==task);
        error();render();return data;
      }catch(e){
        error(e.code==='PGRST116'?'Задача изменилась. Скопируй правки и обнови страницу.':'Не сохранено. Проверь связь и повтори.');
        return null;
      }
    };
    pending=run();
    try{return await pending;}finally{pending=null;}
  }
  const lists={};
  for(const [status,name] of Object.entries(columns)){
    const col=el('section','column'), list=el('div'), count=el('span','count'), heading=el('h2','',name);
    lists[status]={list,count};heading.append(count);col.append(heading,list);board.append(col);
    col.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-personal')){e.preventDefault();col.classList.add('over');}};
    col.ondragleave=e=>{if(!col.contains(e.relatedTarget))col.classList.remove('over');};
    col.ondrop=e=>{
      e.preventDefault();col.classList.remove('over');
      const task=tasks.find(t=>t.id===e.dataTransfer.getData('application/x-personal'));
      if(task&&task.status!==status)write(task,{status});
    };
    if(status==='done'){col.append(el('small','','По субботам — в архив'));continue;}
    const quick=el('form','quick'), title=el('input');
    title.placeholder='+  Новая задача';title.maxLength=500;title.required=true;
    const details=button('•••',()=>openCard(null,status,title),'more');
    details.title='Добавить описание, проект, срок и приоритет';details.setAttribute('aria-label',details.title);
    const enter=el('button','','↵');enter.title='Добавить';
    quick.append(title,details,enter);col.append(quick);
    quick.onsubmit=async e=>{
      e.preventDefault();if(!title.value.trim()||title.disabled)return;
      title.disabled=details.disabled=true;
      if(await write(null,{title:title.value.trim(),status}))title.value='';
      title.disabled=details.disabled=false;title.focus();
    };
  }
  function row(t){
    const wrap=el('div','item'), b=button('',()=>openCard(t),'task');
    wrap.append(b);
    if(t.status==='done'||t.status==='archive')b.append(el('span','tick','✓'));
    else b.append(el('span','priority '+t.priority,t.priority||'–'));
    const label=el('span','title',t.title);b.append(label);b.title=t.title;
    if(t.description)b.append(el('span','note','≡'));
    if(t.project)b.append(el('span','project',t.project));
    if(t.due&&columns[t.status]&&t.status!=='done'){
      const today=moscow(Date.now());
      b.append(el('time',t.due<today?'late':t.due===today?'today':'',date(t.due,t.due.slice(0,4)!==today.slice(0,4))));
    }
    if(t.status==='archive')wrap.append(button('Вернуть на доску',()=>write(t,{status:'todo'}),'restore'));
    else{
      b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('application/x-personal',t.id);
      b.ondragend=()=>board.querySelectorAll('.over').forEach(c=>c.classList.remove('over'));
    }
    return wrap;
  }
  function history(){
    const q=$('search').value.trim().toLowerCase(), results=$('results');
    results.replaceChildren();let last='';
    const found=tasks.filter(t=>t.status==='archive'&&[t.title,t.project,t.description].some(v=>v.toLowerCase().includes(q)));
    for(const t of found.sort((a,b)=>b.archived_at.localeCompare(a.archived_at))){
      const day=moscow(t.archived_at);
      if(day!==last)results.append(el('h2','',date(day,true)));
      last=day;results.append(row(t));
    }
    if(!last)results.append(el('small','',q?'Ничего не найдено':'Архив пока пуст'));
  }
  function render(){
    for(const [status,{list,count}] of Object.entries(lists)){
      const visible=tasks.filter(t=>t.status===status);
      count.textContent=visible.length;list.replaceChildren(...visible.map(row));
    }
    $('projects').replaceChildren(...[...new Set(tasks.map(t=>t.project).filter(Boolean))].map(v=>new Option(v,v)));
    if(board.hidden)history();
  }
  $('search').oninput=history;
  $('archive').onclick=()=>{
    board.hidden=!board.hidden;$('history').hidden=!board.hidden;
    $('archive').textContent=board.hidden?'← К доске':'Архив';
    if(board.hidden){history();$('search').focus();}
    load();
  };
  function resize(){
    const field=form.elements.description;
    field.style.height='auto';field.style.height=field.scrollHeight+4+'px';
    $('links').replaceChildren();
    for(const url of field.value.match(/https?:\/\/[^\s<>"]+/gi)||[]){
      const a=el('a','',url);a.href=url;a.target='_blank';a.rel='noopener noreferrer';$('links').append(a);
    }
  }
  let origin, saving;
  function openCard(task,status,input){
    current=task;origin=input;dirty=false;form.reset();
    const values=task||{title:input.value,status};
    for(const key of Object.keys(values)){
      const field=form.elements.namedItem(key);if(field)field.value=values[key]??'';
    }
    $('remove').hidden=!task;$('save').textContent=task?'Готово':'Добавить';$('saved').textContent='';
    modal.showModal();resize();form.elements.title.focus();
  }
  async function save(){
    clearTimeout(timer);
    while(saving)await saving;
    if(current&&!dirty)return true;
    if(!form.elements.title.value.trim()){
      $('saved').textContent='Введи название';return false;
    }
    if(!form.reportValidity())return false;
    const patch=Object.fromEntries(new FormData(form));
    patch.title=patch.title.trim();patch.project=patch.project.trim();patch.due=patch.due||null;
    dirty=false;$('saved').textContent='Сохранение…';
    saving=write(current,patch);
    const result=await saving;saving=null;
    if(!result){
      dirty=true;
      if($('problem').textContent.startsWith('Задача изменилась') && confirm('Задача изменилась. Закрыть без сохранения и загрузить свежую версию?')){
        dirty=false;modal.close();current=null;load();
      }
      return false;
    }
    if(!current){current=tasks.find(t=>t.id===result.id);origin.value='';}
    $('saved').textContent=dirty?'':'✓ Сохранено';return true;
  }
  form.oninput=()=>{
    resize();dirty=true;clearTimeout(timer);$('saved').textContent='';
    if(current)timer=setTimeout(save,450);
  };
  async function close(commit){
    if(!current&&!commit&&!saving){
      if(dirty&&!confirm('Закрыть без сохранения?'))return;
      modal.close();dirty=false;return;
    }
    if(await save()){
      if(dirty)return;
      modal.close();current=null;
    }
  }
  form.onsubmit=e=>{e.preventDefault();close(true);};
  $('closeCard').onclick=()=>close(false);
  modal.oncancel=e=>{e.preventDefault();close(false);};
  $('remove').onclick=async()=>{
    if(!confirm('Удалить задачу?'))return;
    clearTimeout(timer);if(saving)await saving;
    if(await write(current,null)){dirty=false;modal.close();current=null;}
  };
  $('logout').onclick=()=>window.trackerSignOut().catch(e=>error(e.message));
  window.addEventListener('tracker-auth-lost',()=>{clearTimeout(timer);modal.close();tasks=[];board.replaceChildren();$('results').replaceChildren();});
  window.addEventListener('beforeunload',e=>{if(pending||dirty){e.preventDefault();e.returnValue=true;}});
  window.addEventListener('focus',load);
  setInterval(()=>{if(!document.hidden)load();},60000);
  $('state').textContent='Загрузка…';await load();
})();
