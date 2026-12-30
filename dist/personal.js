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
    dropTarget(col,'status',status);
    if(status==='done'){col.append(el('small','','По субботам — в архив'));continue;}
    addQuick(col,name,status);
  }
  function dropTarget(col,field,value){
    col.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-personal')){e.preventDefault();col.classList.add('over');}};
    col.ondragleave=e=>{if(!col.contains(e.relatedTarget))col.classList.remove('over');};
    col.ondrop=e=>{
      e.preventDefault();col.classList.remove('over');
      const task=tasks.find(t=>t.id===e.dataTransfer.getData('application/x-personal'));
      if(task&&task.status!=='archive'&&task[field]!==value)write(task,{[field]:value});
    };
  }
  function addQuick(col,name,status,due){
    const quick=el('form','quick'), title=el('input');
    title.maxLength=500;title.required=true;
    title.setAttribute('aria-label','Название задачи · '+name);
    title.enterKeyHint='done';
    const add=button('+',()=>title.focus(),'add');
    add.setAttribute('aria-label','Добавить задачу · '+name);
    quick.append(add,title);col.append(quick);
    title.onkeydown=e=>{
      if(e.key==='Escape'&&!e.isComposing&&!title.readOnly){title.value='';title.blur();}
    };
    async function createTask(){
      const value=title.value.trim();
      if(!value||title.readOnly)return;
      // Keep focus where the user left it. Enter and blur can arrive together.
      title.readOnly=true;
      try{
        const added=await write(null,{title:value,status,...(due?{due}:{})});
        if(added){
          title.value='';
          $('filteredNotice').textContent=matches(added,calendarMode?null:cutoff(moscow(Date.now())))?'':'Задача создана, но скрыта фильтрами.';
        }
      }finally{title.readOnly=false;}
    }
    quick.onsubmit=e=>{e.preventDefault();createTask();};
    title.onblur=()=>createTask();
  }
  const rank={M:0,S:1,C:2,W:3};
  // Preserve existing single project names, including commas, in the private text column.
  const tagPrefix='tags:v1:';
  function tagsOf({project}){
    if(!project)return [];
    if(project.startsWith(tagPrefix)){
      try{
        const list=JSON.parse(project.slice(tagPrefix.length));
        if(Array.isArray(list)&&list.every(t=>typeof t==='string'))return list;
      }catch{/* Unrecognized legacy name */}
    }
    return [project];
  }
  function encodeTags(tags){
    if(!tags.length)return '';
    if(tags.length===1&&!tags[0].startsWith(tagPrefix))return tags[0];
    return tagPrefix+JSON.stringify(tags);
  }
  const tagInput=$('tagInput');
  let selected=[];
  function withDraft(){
    const tags=selected.slice();
    for(const part of tagInput.value.split(',')){
      const value=part.trim();
      if(value&&!tags.some(t=>t.toLowerCase()===value.toLowerCase()))tags.push(value);
    }
    return tags;
  }
  function showTags(){
    $('tagList').replaceChildren(...selected.map(tag=>{
      const chip=button(tag+' ×',()=>{
        selected=selected.filter(t=>t!==tag);
        showTags();form.oninput();tagInput.focus();
      },'tag');
      chip.setAttribute('aria-label','Убрать тег '+tag);
      chip.onmousedown=e=>e.preventDefault();
      chip.title=tag;
      return chip;
    }));
    const seen=new Set(selected.map(t=>t.toLowerCase()));
    const choices=[];
    for(const tag of tasks.flatMap(tagsOf)){
      if(!seen.has(tag.toLowerCase()))choices.push(new Option(tag,tag));
      seen.add(tag.toLowerCase());
    }
    $('tagOptions').replaceChildren(...choices);
  }
  function acceptTags(){
    if(!tagInput.value)return;
    selected=withDraft();tagInput.value='';showTags();form.oninput();
  }
  tagInput.onblur=acceptTags;
  tagInput.onkeydown=e=>{
    if(!e.isComposing&&(e.key==='Enter'||e.key===',')){
      e.preventDefault();acceptTags();
    }
  };
  function row(t){
    const wrap=el('div','item'), b=button('',()=>openCard(t),'task');
    wrap.append(b);
    if(t.status==='done'||t.status==='archive')b.append(el('span','tick','✓'));
    else b.append(el('span','priority '+t.priority,t.priority||'–'));
    const label=el('span','title',t.title);b.append(label);b.title=t.title;
    if(t.description)b.append(el('span','note','≡'));
    const tags=tagsOf(t);
    if(tags.length){
      const group=el('span','tags');
      for(const tag of tags.slice(0,2))group.append(el('span','tag',tag));
      if(tags.length>2)group.append(el('span','extra','+'+(tags.length-2)));
      group.title=tags.join(', ');b.append(group);
    }
    if(t.due&&columns[t.status]&&t.status!=='done'){
      const today=moscow(Date.now());
      b.append(el('time',t.due<today?'late':t.due===today?'today':'',date(t.due,t.due.slice(0,4)!==today.slice(0,4))));
    }
    if(t.status==='archive')wrap.append(button('Вернуть на доску',()=>write(t,{status:'todo'}),'restore'));
    else{
      b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('application/x-personal',t.id);
      b.ondragend=()=>document.querySelectorAll('.over').forEach(c=>c.classList.remove('over'));
    }
    return wrap;
  }
  function history(){
    const q=$('search').value.trim().toLowerCase(), results=$('results');
    results.replaceChildren();let last='';
    const found=tasks.filter(t=>t.status==='archive'&&[t.title,...tagsOf(t),t.description].some(v=>v.toLowerCase().includes(q)));
    for(const t of found.sort((a,b)=>b.archived_at.localeCompare(a.archived_at))){
      const day=moscow(t.archived_at);
      if(day!==last)results.append(el('h2','',date(day,true)));
      last=day;results.append(row(t));
    }
    if(!last)results.append(el('small','',q?'Ничего не найдено':'Архив пока пуст'));
  }
  let period='all';
  const chosen=new Map();
  const picker=$('tagPicker'), options=$('filterOptions'), toggle=$('chooseTags');
  function cutoff(today){
    if(period==='all')return null;
    if(period==='today')return today;
    const end=new Date(today+'T00:00:00Z');
    end.setUTCDate(end.getUTCDate()+(7-end.getUTCDay())%7);
    return end.toISOString().slice(0,10);
  }
  function matches(task,end){
    if(end&&(!task.due||task.due>end))return false;
    return !chosen.size||tagsOf(task).some(tag=>chosen.has(tag.toLowerCase()));
  }
  function menu(open){
    options.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    if(!open)return;
    const labels=new Map(chosen);
    for(const task of tasks){
      if(task.status==='archive')continue;
      for(const tag of tagsOf(task))if(!labels.has(tag.toLowerCase()))labels.set(tag.toLowerCase(),tag);
    }
    options.replaceChildren();
    if(!labels.size)options.append(el('small','','Пока нет тегов'));
    for(const [key,tag] of [...labels].sort((a,b)=>a[1].localeCompare(b[1],'ru'))){
      const label=el('label'), box=el('input');
      box.type='checkbox';box.checked=chosen.has(key);
      box.onchange=()=>{
        if(box.checked)chosen.set(key,tag);else chosen.delete(key);
        updateFilters();
      };
      label.append(box,tag);options.append(label);
    }
  }
  toggle.onclick=()=>menu(options.hidden);
  document.addEventListener('click',e=>{if(!picker.contains(e.target))menu(false);});
  picker.onkeydown=e=>{if(e.key==='Escape'){menu(false);toggle.focus();}};
  let calendarMode=false, monday=null;
  const dayNames=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  function shift(day,n){
    const d=new Date(day+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+n);
    return d.toISOString().slice(0,10);
  }
  function thisMonday(){
    const today=moscow(Date.now());
    return shift(today,-((new Date(today+'T00:00:00Z').getUTCDay()+6)%7));
  }
  const byPriority=(a,b)=>(rank[a.priority]??4)-(rank[b.priority]??4);
  const dayLists=new Map();
  function renderWeek(){
    const today=moscow(Date.now()), grid=$('weekGrid');
    if(!monday)monday=thisMonday();
    if(grid.dataset.start!==monday){
      const sunday=shift(monday,6);
      $('weekRange').textContent=date(monday,monday.slice(0,4)!==sunday.slice(0,4))+' — '+date(sunday,true);
      grid.dataset.start=monday;grid.replaceChildren();dayLists.clear();
      dayNames.forEach((name,i)=>{
        const day=shift(monday,i), col=el('section','day'), list=el('div','dayList');
        const head=el('h2','',name+' ');
        head.append(el('span','dayNumber',String(Number(day.slice(-2)))));
        col.dataset.day=day;col.append(head,list);grid.append(col);
        dayLists.set(day,list);dropTarget(col,'due',day);
        addQuick(col,date(day,true),'todo',day);
      });
    }
    const visible=tasks.filter(t=>t.status!=='archive'&&matches(t,null)).sort(byPriority);
    for(const [day,list] of dayLists){
      const col=list.parentElement;
      col.classList.toggle('isToday',day===today);
      list.replaceChildren(...visible.filter(t=>t.due===day).map(row));
    }
    const unscheduled=visible.filter(t=>!t.due);
    $('noDueCount').textContent=unscheduled.length;
    $('noDueList').replaceChildren(...unscheduled.map(row));
  }
  function showView(week){
    calendarMode=week;
    $('boardView').setAttribute('aria-pressed',String(!week));
    $('weekView').setAttribute('aria-pressed',String(week));
    $('periods').hidden=week;$('weekNav').hidden=!week;
    updateFilters();
  }
  $('weekView').onclick=()=>showView(true);
  $('boardView').onclick=()=>showView(false);
  $('weekBack').onclick=()=>{monday=shift(monday,-7);renderWeek();};
  $('weekNext').onclick=()=>{monday=shift(monday,7);renderWeek();};
  $('weekToday').onclick=()=>{monday=thisMonday();renderWeek();};
  function updateFilters(){
    $('filteredNotice').textContent='';
    for(const btn of $('periods').children)btn.setAttribute('aria-pressed',String(btn.dataset.period===period));
    toggle.textContent=chosen.size?'Теги · '+chosen.size:'Теги';
    $('activeTags').replaceChildren(...Array.from(chosen,([key,tag])=>{
      const chip=button(tag+' ×',()=>{chosen.delete(key);updateFilters();},'tag');
      chip.setAttribute('aria-label','Снять фильтр '+tag);
      return chip;
    }));
    $('resetFilters').hidden=(calendarMode||period==='all')&&!chosen.size;
    render();
  }
  for(const btn of $('periods').children)btn.onclick=()=>{period=btn.dataset.period;updateFilters();};
  $('resetFilters').onclick=()=>{chosen.clear();if(!calendarMode)period='all';updateFilters();};
  function render(){
    const archive=!$('history').hidden;
    board.hidden=archive||calendarMode;
    $('calendar').hidden=archive||!calendarMode;
    if(calendarMode&&!archive)renderWeek();
    const end=cutoff(moscow(Date.now()));
    for(const [status,{list,count}] of Object.entries(lists)){
      const visible=tasks.filter(t=>t.status===status&&matches(t,end))
        .sort(byPriority);
      count.textContent=visible.length;list.replaceChildren(...visible.map(row));
    }
    if(archive)history();
  }
  $('search').oninput=history;
  $('archive').onclick=()=>{
    const archive=$('history').hidden;
    $('history').hidden=!archive;$('filters').hidden=archive;
    $('archive').textContent=archive?(calendarMode?'← К календарю':'← К доске'):'Архив';
    render();
    if(archive)$('search').focus();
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
  let saving;
  function openCard(task){
    current=task;dirty=false;form.reset();
    selected=tagsOf(task).slice();showTags();
    const values=task;
    for(const key of Object.keys(values)){
      const field=form.elements.namedItem(key);if(field)field.value=values[key]??'';
    }
    $('saved').textContent='';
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
    patch.title=patch.title.trim();patch.project=encodeTags(withDraft());patch.due=patch.due||null;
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
    $('saved').textContent=dirty?'':'✓ Сохранено';return true;
  }
  form.oninput=()=>{
    resize();dirty=true;clearTimeout(timer);$('saved').textContent='';
    if(current)timer=setTimeout(save,450);
  };
  async function close(){
    if(await save()){
      if(dirty)return;
      modal.close();current=null;
    }
  }
  form.onsubmit=e=>{e.preventDefault();close();};
  $('closeCard').onclick=()=>close();
  modal.oncancel=e=>{e.preventDefault();close();};
  $('remove').onclick=async()=>{
    if(!confirm('Удалить задачу?'))return;
    clearTimeout(timer);if(saving)await saving;
    if(await write(current,null)){dirty=false;modal.close();current=null;}
  };
  $('logout').onclick=()=>window.trackerSignOut().catch(e=>error(e.message));
  window.addEventListener('tracker-auth-lost',()=>{clearTimeout(timer);modal.close();tasks=[];board.replaceChildren();$('calendar').replaceChildren();$('results').replaceChildren();});
  window.addEventListener('beforeunload',e=>{if(pending||dirty){e.preventDefault();e.returnValue=true;}});
  window.addEventListener('focus',load);
  setInterval(()=>{if(!document.hidden)load();},60000);
  $('state').textContent='Загрузка…';await load();
})();
