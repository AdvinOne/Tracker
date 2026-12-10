-- Allow the new backend assignee in both plans and sprint child validation.
CREATE OR REPLACE FUNCTION public.tracker_mutate(p_board uuid, p_id text, p_kind text, p_operation uuid, p_action text, p_patches jsonb)
 RETURNS SETOF public.tracker_entities
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  item public.tracker_entities;
  patch jsonb;
  path text[];
  doc jsonb;
  affected int;
  member record;
begin
  if p_kind not in ('task','product') or p_action not in ('patch','delete','restore') or jsonb_typeof(p_patches)<>'array' or jsonb_array_length(p_patches)>40 then raise exception 'Invalid operation'; end if;
  insert into public.tracker_operations(board_id,op_id) values(p_board,p_operation) on conflict do nothing;
  get diagnostics affected = row_count;
  if affected=0 then return query select * from public.tracker_entities where board_id=p_board and id=p_id; return; end if;
  insert into public.tracker_entities(board_id,id,kind,payload) values(p_board,p_id,p_kind,
    case when p_kind='task' then '{"name":"Новая задача","product":"","start":0,"end":0,"assignments":{},"position":0}'::jsonb else '{"color":"#739653"}'::jsonb end) on conflict do nothing;
  select * into strict item from public.tracker_entities where board_id=p_board and id=p_id for update;
  if item.kind<>p_kind then raise exception 'Entity kind mismatch'; end if;
  -- A stale edit may never resurrect a task deleted by a different collaborator.
  if item.deleted and p_action='patch' then return next item; return; end if;
  doc=item.payload;
  for patch in select value from jsonb_array_elements(p_patches) loop
    path=array(select jsonb_array_elements_text(patch->'path'));
    if p_kind='task' then
      if not ((cardinality(path)=1 and path[1] in ('name','product','start','end','position','description','result','priority','timeframeLocked','catalogEpicId')) or (cardinality(path)=2 and path[1]='assignments' and path[2] in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg','dl'))) then raise exception 'Invalid field'; end if;
    elsif cardinality(path)<>1 or path[1] not in ('color','description','result') then raise exception 'Invalid product field'; end if;
    -- Discard stale date edits from a client that has not yet seen the lock.
    -- Preserve all other fields and acknowledge the operation with authoritative dates.
    if p_kind='task' and item.payload->'timeframeLocked'='true'::jsonb and cardinality(path)=1 and path[1] in ('start','end') then continue; end if;
    if coalesce((patch->>'remove')::boolean,false) then
      if not ((p_kind='task' and cardinality(path)=2 and path[1]='assignments') or (cardinality(path)=1 and path[1] in ('description','result')) or (p_kind='task' and cardinality(path)=1 and path[1] in ('priority','timeframeLocked','catalogEpicId'))) then raise exception 'Required field cannot be removed'; end if;
      doc=doc #- path;
    else doc=jsonb_set(doc,path,patch->'value',true); end if;
  end loop;
  if p_kind='task' then
    if jsonb_typeof(doc->'name') is distinct from 'string' or length(doc->>'name')>120 or jsonb_typeof(doc->'product') is distinct from 'string' or length(doc->>'product')>80 or jsonb_typeof(doc->'start') is distinct from 'number' or jsonb_typeof(doc->'end') is distinct from 'number' or (doc->>'start')::int not between 0 and 23 or (doc->>'end')::int not between (doc->>'start')::int and 23 or jsonb_typeof(doc->'assignments') is distinct from 'object' then raise exception 'Invalid task'; end if;
    for member in select key,value from jsonb_each(doc->'assignments') loop
      if jsonb_typeof(member.value)<>'number' or (member.value::text)::numeric not between 0 and 100 then raise exception 'Invalid allocation'; end if;
    end loop;
  elsif jsonb_typeof(doc->'color') is distinct from 'string' or (doc->>'color') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid color'; end if;
  if p_kind='task' and doc ? 'timeframeLocked' and jsonb_typeof(doc->'timeframeLocked') is distinct from 'boolean' then raise exception 'Invalid timeframe lock'; end if;

  if p_kind='task' and doc ? 'catalogEpicId' then
    if jsonb_typeof(doc->'catalogEpicId') is distinct from 'string'
        or not exists(select 1 from public.tracker_backlog_entities where board_id=p_board and id='e:'||(doc->>'catalogEpicId') and kind='epic')
        then raise exception 'Invalid catalog epic'; end if;
  end if;
  if p_kind='task' and doc ? 'priority' then
    if jsonb_typeof(doc->'priority') is distinct from 'string' or doc->>'priority' not in ('M','S','C','W','') then raise exception 'Invalid priority'; end if;
  end if;
  if p_kind in ('task','product') then
    for member in select key,value from jsonb_each(doc) where key in ('description','result') loop
      if jsonb_typeof(member.value)<>'string' or octet_length(doc->>member.key)>24000 then raise exception 'Invalid product text'; end if;
    end loop;
  end if;
  update public.tracker_entities set payload=doc,deleted=case when p_action='delete' then true when p_action='restore' then false else deleted end,version=version+1,updated_at=clock_timestamp() where board_id=p_board and id=p_id returning * into item;
  return next item;
end $function$;

CREATE OR REPLACE FUNCTION public.tracker_sprint_mutate(p_board uuid, p_id text, p_kind text, p_operation uuid, p_action text, p_patches jsonb)
 RETURNS SETOF public.tracker_sprint_entities
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  item public.tracker_sprint_entities;
  patch jsonb;
  path text[];
  doc jsonb;
  affected int;
  member record;
  pair jsonb;
begin
  if not exists(select 1 from public.tracker_members where user_id=(select auth.uid()) and board_id=p_board) then raise exception 'Access denied' using errcode='42501'; end if;
  if p_kind is null or p_action is null or p_kind not in ('task','product','epic') or p_action not in ('patch','delete','restore') or jsonb_typeof(p_patches) is distinct from 'array' or jsonb_array_length(p_patches)>40 then raise exception 'Invalid operation'; end if;
  if p_kind='epic' then
    if left(p_id,2)<>'e:' then raise exception 'Invalid epic key'; end if;
    pair=substring(p_id from 3)::jsonb;
    if jsonb_typeof(pair) is distinct from 'array' or jsonb_array_length(pair)<>2
      or jsonb_typeof(pair->0) is distinct from 'string' or jsonb_typeof(pair->1) is distinct from 'string'
      or length(pair->>0) not between 1 and 80 or length(pair->>1) not between 1 and 120
      then raise exception 'Invalid epic key'; end if;
  end if;
  insert into public.tracker_sprint_operations(board_id,op_id) values(p_board,p_operation) on conflict do nothing;
  get diagnostics affected = row_count;
  if affected=0 then return query select * from public.tracker_sprint_entities where board_id=p_board and id=p_id; return; end if;
  insert into public.tracker_sprint_entities(board_id,id,kind,payload) values(p_board,p_id,p_kind,
    case when p_kind='task' then '{"name":"Новая задача","product":"","start":0,"end":0,"assignments":{},"position":0}'::jsonb when p_kind='epic' then '{}'::jsonb else '{"color":"#739653"}'::jsonb end) on conflict do nothing;
  select * into strict item from public.tracker_sprint_entities where board_id=p_board and id=p_id for update;
  if item.kind<>p_kind then raise exception 'Entity kind mismatch'; end if;
  -- A stale edit may never resurrect a task deleted by a different collaborator.
  if item.deleted and p_action='patch' then return next item; return; end if;
  doc=item.payload;
  for patch in select value from jsonb_array_elements(p_patches) loop
    path=array(select jsonb_array_elements_text(patch->'path'));
    if p_kind='task' then
      if not ((cardinality(path)=1 and path[1] in ('name','product','epic','sprintStart','start','end','position','description','result','priority','leader','parentStoryId','storyType','catalogEpicId')) or (cardinality(path)=1 and path[1]='assignments' and doc ? 'parentStoryId') or (cardinality(path)=2 and path[1]='assignments' and path[2] in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg','dl'))) then raise exception 'Invalid field'; end if;
    elsif p_kind='product' then
      if cardinality(path)<>1 or path[1] not in ('color','description','result','name') then raise exception 'Invalid product field'; end if;
    elsif cardinality(path)<>1 or path[1] not in ('description','result','name') then raise exception 'Invalid epic field'; end if;
    if coalesce((patch->>'remove')::boolean,false) then
      if not ((p_kind='task' and cardinality(path)=2 and path[1]='assignments') or (cardinality(path)=1 and path[1] in ('description','result')) or (p_kind='task' and cardinality(path)=1 and path[1] in ('priority','leader','storyType','catalogEpicId')) or (p_kind in ('product','epic') and cardinality(path)=1 and path[1]='name')) then raise exception 'Required field cannot be removed'; end if;
      doc=doc #- path;
    else doc=jsonb_set(doc,path,patch->'value',true); end if;
  end loop;
  if p_kind='task' then
    if jsonb_typeof(doc->'name') is distinct from 'string' or length(doc->>'name')>120 or jsonb_typeof(doc->'product') is distinct from 'string' or length(doc->>'product')>80 or jsonb_typeof(doc->'start') is distinct from 'number' or jsonb_typeof(doc->'end') is distinct from 'number' or (doc->>'start')::int not between 0 and 13 or (doc->>'end')::int not between (doc->>'start')::int and 13 or jsonb_typeof(doc->'assignments') is distinct from 'object' then raise exception 'Invalid task'; end if;
    if jsonb_typeof(doc->'epic') is distinct from 'string'
      or length(trim(doc->>'epic'))<1 or length(doc->>'epic')>120
      or length(trim(doc->>'product')) not between 1 and 80
      or jsonb_typeof(doc->'sprintStart') is distinct from 'string'
      or (doc->>'sprintStart') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or to_char((doc->>'sprintStart')::date,'YYYY-MM-DD') is distinct from doc->>'sprintStart'
      or (doc->>'sprintStart')::date not between date '0001-01-01' and date '9999-12-18'
      then raise exception 'Invalid sprint story'; end if;
    for member in select key,value from jsonb_each(doc->'assignments') loop
      if jsonb_typeof(member.value)<>'number' or (member.value::text)::numeric not between 0 and 100 then raise exception 'Invalid allocation'; end if;
    end loop;
  elsif p_kind='product' and (jsonb_typeof(doc->'color') is distinct from 'string' or (doc->>'color') !~ '^#[0-9a-fA-F]{6}$') then raise exception 'Invalid color'; end if;
  if p_kind in ('product','epic') and doc ? 'name' then
    if jsonb_typeof(doc->'name') is distinct from 'string' or length(trim(doc->>'name'))<1
      or length(doc->>'name')>(case when p_kind='product' then 80 else 120 end) then raise exception 'Invalid group name'; end if;
  end if;
  if p_kind='task' and doc ? 'leader' then
    if jsonb_typeof(doc->'leader') is distinct from 'string'
      or doc->>'leader' not in ('','sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg','dl')
      then raise exception 'Invalid leader'; end if;
    -- An older client can remove an assignee without knowing the new field.
    -- In that case clear the responsibility, never leave a dangling leader.
    if doc->>'leader'<>'' and not (doc->'assignments' ? (doc->>'leader'))
      then doc=jsonb_set(doc,'{leader}','""'::jsonb,true); end if;
  end if;
  if p_kind='task' and doc ? 'storyType' then
    if doc ? 'parentStoryId' or jsonb_typeof(doc->'storyType') is distinct from 'string'
      or doc->>'storyType' not in ('delivery','discovery','') then raise exception 'Invalid story type'; end if;
  end if;

  if p_kind='task' and doc ? 'catalogEpicId' then
    if jsonb_typeof(doc->'catalogEpicId') is distinct from 'string'
        or not exists(select 1 from public.tracker_backlog_entities where board_id=p_board and id='e:'||(doc->>'catalogEpicId') and kind='epic')
        then raise exception 'Invalid catalog epic'; end if;
  end if;
  if p_kind='task' and doc ? 'priority' then
    if jsonb_typeof(doc->'priority') is distinct from 'string' or doc->>'priority' not in ('M','S','C','W','') then raise exception 'Invalid priority'; end if;
  end if;
  if p_kind in ('task','product','epic') then
    for member in select key,value from jsonb_each(doc) where key in ('description','result') loop
      if jsonb_typeof(member.value)<>'string' or octet_length(doc->>member.key)>24000 then raise exception 'Invalid product text'; end if;
    end loop;
  end if;
  update public.tracker_sprint_entities set payload=doc,deleted=case when p_action='delete' then true when p_action='restore' then false else deleted end,version=version+1,updated_at=clock_timestamp() where board_id=p_board and id=p_id returning * into item;
  return next item;
end $function$;

CREATE OR REPLACE FUNCTION public.tracker_sprint_validate_child()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare parent_id text; assignee record;
begin
  if new.kind<>'task' then return new; end if;
  if tg_op='UPDATE' then
    if old.payload ? 'parentStoryId' and not (new.payload ? 'parentStoryId') then
      raise exception 'A sprint task must have a parent story';
    end if;
    if not (old.payload ? 'parentStoryId') and new.payload ? 'parentStoryId'
       and old.payload ? 'sprintStart' then
      raise exception 'A story cannot be converted into a task';
    end if;
  end if;
  if not (new.payload ? 'parentStoryId') then return new; end if;
  if jsonb_typeof(new.payload->'parentStoryId') is distinct from 'string' then raise exception 'Invalid parent story'; end if;
  parent_id='t:'||(new.payload->>'parentStoryId');
  if length(parent_id) not between 3 and 1024 or parent_id=new.id or not exists(
    select 1 from public.tracker_sprint_entities
    where board_id=new.board_id and id=parent_id and kind='task' and not (payload ? 'parentStoryId')
  ) then raise exception 'Invalid parent story'; end if;
  if jsonb_typeof(new.payload->'assignments') is distinct from 'object' then raise exception 'Invalid task assignee'; end if;
  if (select count(*) from jsonb_each(new.payload->'assignments'))>1 then raise exception 'A sprint task may have at most one assignee'; end if;
  for assignee in select key,value from jsonb_each(new.payload->'assignments') loop
    if assignee.key not in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg','dl')
       or jsonb_typeof(assignee.value) is distinct from 'number' then raise exception 'Invalid task assignee'; end if;
    if (assignee.value::text)::numeric not between 0 and 100 then raise exception 'Invalid task allocation'; end if;
  end loop;
  return new;
end $function$;
