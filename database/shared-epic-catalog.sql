-- Shared catalog uses existing backlog product/epic IDs. Existing plan payloads
-- (including descriptions, names, dates, assignments and undo history) are kept.
-- Only live season rows and live sprint stories are linked; archived source rows
-- remain available for existing history and recovery.
create temp table catalog_seed on commit drop as
select t.board_id,'season'::text as scope,t.id as entity_id,
  trim(t.payload->>'product') as product_name,trim(t.payload->>'name') as epic_name,
  p.payload->>'color' as product_color,coalesce(p.payload->>'description','') as product_description,
  coalesce(p.payload->>'result','') as product_result,
  coalesce(t.payload->>'description','') as epic_description,coalesce(t.payload->>'result','') as epic_result,
  1 as source_rank
from public.tracker_entities t
left join public.tracker_entities p on p.board_id=t.board_id and p.id='p:'||(t.payload->>'product') and p.kind='product' and not p.deleted
where t.kind='task' and not t.deleted and length(trim(t.payload->>'product')) between 1 and 80 and length(trim(t.payload->>'name')) between 1 and 120
union all
select t.board_id,'sprint',t.id,
  trim(coalesce(nullif(p.payload->>'name',''),t.payload->>'product')),trim(coalesce(nullif(e.payload->>'name',''),t.payload->>'epic')),
  p.payload->>'color',coalesce(p.payload->>'description',''),coalesce(p.payload->>'result',''),
  coalesce(e.payload->>'description',''),coalesce(e.payload->>'result',''),2
from public.tracker_sprint_entities t
left join public.tracker_sprint_entities p on p.board_id=t.board_id and p.id='p:'||(t.payload->>'product') and p.kind='product' and not p.deleted
left join public.tracker_sprint_entities e on e.board_id=t.board_id and e.kind='epic' and not e.deleted and
  case when e.kind='epic' then substring(e.id from 3)::jsonb else null end=jsonb_build_array(t.payload->>'product',t.payload->>'epic')
where t.kind='task' and not t.deleted and not(t.payload?'parentStoryId')
  and length(trim(coalesce(nullif(p.payload->>'name',''),t.payload->>'product'))) between 1 and 80
  and length(trim(coalesce(nullif(e.payload->>'name',''),t.payload->>'epic'))) between 1 and 120;

-- Explicit sprint epics remain reusable even when they currently have no stories.
insert into catalog_seed
select e.board_id,'sprint-meta',e.id,
  trim(coalesce(nullif(p.payload->>'name',''),(substring(e.id from 3)::jsonb)->>0)),
  trim(coalesce(nullif(e.payload->>'name',''),(substring(e.id from 3)::jsonb)->>1)),
  p.payload->>'color',coalesce(p.payload->>'description',''),coalesce(p.payload->>'result',''),
  coalesce(e.payload->>'description',''),coalesce(e.payload->>'result',''),3
from public.tracker_sprint_entities e
left join public.tracker_sprint_entities p on p.board_id=e.board_id and p.kind='product' and not p.deleted and
 p.id='p:'||(case when e.kind='epic' then (substring(e.id from 3)::jsonb)->>0 end)
where e.kind='epic' and not e.deleted
  and length(trim(coalesce(nullif(p.payload->>'name',''),(substring(e.id from 3)::jsonb)->>0))) between 1 and 80
  and length(trim(coalesce(nullif(e.payload->>'name',''),(substring(e.id from 3)::jsonb)->>1))) between 1 and 120;

-- Product names are matched only by trimmed case-insensitive equality.
insert into public.tracker_backlog_entities(board_id,id,kind,payload)
select distinct on(s.board_id,lower(s.product_name))
  s.board_id,'p:'||gen_random_uuid(),'product',jsonb_build_object(
  'name',s.product_name,'color',case when s.product_color ~ '^#[0-9a-fA-F]{6}$' then s.product_color else '#739653' end,
  'position',0,'description',s.product_description,'result',s.product_result)
from catalog_seed s
where not exists(select 1 from public.tracker_backlog_entities p where p.board_id=s.board_id and p.kind='product' and not p.deleted and lower(trim(p.payload->>'name'))=lower(s.product_name))
order by s.board_id,lower(s.product_name),s.source_rank,length(s.product_description) desc,s.entity_id;

-- Keep existing backlog IDs and metadata. Fill previously absent product text only.
with sources as (
  select distinct on(s.board_id,lower(s.product_name)) s.* from catalog_seed s
  order by s.board_id,lower(s.product_name),s.source_rank,length(s.product_description) desc,s.entity_id
)
update public.tracker_backlog_entities p set payload=p.payload||
  jsonb_build_object('description',coalesce(nullif(p.payload->>'description',''),s.product_description),
                     'result',coalesce(nullif(p.payload->>'result',''),s.product_result)),
  version=p.version+1,updated_at=clock_timestamp()
from sources s where p.board_id=s.board_id and p.kind='product' and not p.deleted and lower(trim(p.payload->>'name'))=lower(s.product_name)
  and (not(p.payload?'description') or not(p.payload?'result'));

create temp table catalog_seed_products on commit drop as
select s.*,p.id as product_id from catalog_seed s join lateral (
  select b.id from public.tracker_backlog_entities b
  where b.board_id=s.board_id and b.kind='product' and not b.deleted and lower(trim(b.payload->>'name'))=lower(s.product_name)
  order by b.id limit 1
) p on true;

-- The season source wins an exact cross-mode duplicate. Different or ambiguous
-- names are not merged. The original source fields remain unchanged in their plans.
insert into public.tracker_backlog_entities(board_id,id,kind,payload)
select distinct on(s.board_id,s.product_id,lower(s.epic_name))
  s.board_id,'e:'||gen_random_uuid(),'epic',jsonb_build_object(
  'productId',substring(s.product_id from 3),'name',s.epic_name,
  'priority','','effort',0,'position',0,'description',s.epic_description,'result',s.epic_result)
from catalog_seed_products s
where not exists(select 1 from public.tracker_backlog_entities e where e.board_id=s.board_id and e.kind='epic' and not e.deleted and e.payload->>'productId'=substring(s.product_id from 3) and lower(trim(e.payload->>'name'))=lower(s.epic_name))
order by s.board_id,s.product_id,lower(s.epic_name),s.source_rank,length(s.epic_description) desc,s.entity_id;

create temp table catalog_link_seed on commit drop as
select s.*,substring(e.id from 3) epic_id from catalog_seed_products s join lateral (
  select b.id from public.tracker_backlog_entities b
  where b.board_id=s.board_id and b.kind='epic' and not b.deleted and b.payload->>'productId'=substring(s.product_id from 3) and lower(trim(b.payload->>'name'))=lower(s.epic_name)
  order by b.id limit 1
) e on true;

update public.tracker_entities t set payload=t.payload||jsonb_build_object('catalogEpicId',s.epic_id),
  version=t.version+1,updated_at=clock_timestamp()
from catalog_link_seed s where s.scope='season' and t.board_id=s.board_id and t.id=s.entity_id and not(t.payload?'catalogEpicId');
update public.tracker_sprint_entities t set payload=t.payload||jsonb_build_object('catalogEpicId',s.epic_id),
  version=t.version+1,updated_at=clock_timestamp()
from catalog_link_seed s where s.scope='sprint' and t.board_id=s.board_id and t.id=s.entity_id and not(t.payload?'catalogEpicId');


create or replace function public.tracker_mutate(p_board uuid,p_id text,p_kind text,p_operation uuid,p_action text,p_patches jsonb)
returns setof public.tracker_entities language plpgsql security invoker set search_path = '' as $$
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
      if not ((cardinality(path)=1 and path[1] in ('name','product','start','end','position','description','result','priority','timeframeLocked','catalogEpicId')) or (cardinality(path)=2 and path[1]='assignments' and path[2] in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg'))) then raise exception 'Invalid field'; end if;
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
end $$;

create or replace function public.tracker_sprint_mutate(p_board uuid,p_id text,p_kind text,p_operation uuid,p_action text,p_patches jsonb)
returns setof public.tracker_sprint_entities language plpgsql security invoker set search_path = '' as $$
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
      if not ((cardinality(path)=1 and path[1] in ('name','product','epic','sprintStart','start','end','position','description','result','priority','leader','parentStoryId','storyType','catalogEpicId')) or (cardinality(path)=1 and path[1]='assignments' and doc ? 'parentStoryId') or (cardinality(path)=2 and path[1]='assignments' and path[2] in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg'))) then raise exception 'Invalid field'; end if;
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
      or doc->>'leader' not in ('','sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg')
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
end $$;

create or replace function public.tracker_backlog_mutate(p_board uuid,p_id text,p_kind text,p_operation uuid,p_action text,p_patches jsonb)
returns setof public.tracker_backlog_entities language plpgsql security invoker set search_path='' as $$
declare item public.tracker_backlog_entities; patch jsonb; path text[]; doc jsonb; affected int; product_id text; server_deleted boolean;
begin
  if not exists(select 1 from public.tracker_members where user_id=(select auth.uid()) and board_id=p_board) then raise exception 'Access denied' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('product','epic') or p_action is null or p_action not in ('patch','delete','restore')
     or p_id is null or p_id !~ '^[pe]:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or (p_kind='product' and left(p_id,2)<>'p:') or (p_kind='epic' and left(p_id,2)<>'e:')
     or jsonb_typeof(p_patches) is distinct from 'array' or jsonb_array_length(p_patches)>20 then raise exception 'Invalid operation'; end if;
  insert into public.tracker_backlog_operations(board_id,op_id) values(p_board,p_operation) on conflict do nothing;
  get diagnostics affected=row_count;
  if affected=0 then return query select * from public.tracker_backlog_entities where board_id=p_board and id=p_id; return; end if;
  insert into public.tracker_backlog_entities(board_id,id,kind,payload) values(p_board,p_id,p_kind,
    case when p_kind='product' then '{"color":"#739653"}'::jsonb else '{}'::jsonb end) on conflict do nothing;
  select * into strict item from public.tracker_backlog_entities where board_id=p_board and id=p_id for update;
  if item.kind<>p_kind then raise exception 'Entity kind mismatch'; end if;
  if item.deleted and p_action='patch' then return next item;return;end if;
  doc=item.payload;
  for patch in select value from jsonb_array_elements(p_patches) loop
    path=array(select jsonb_array_elements_text(patch->'path'));
    if cardinality(path)<>1 or (p_kind='product' and path[1] not in ('name','color','position','description','result')) or
       (p_kind='epic' and path[1] not in ('productId','name','priority','effort','description','result','position'))
       or (coalesce((patch->>'remove')::boolean,false) and not (path[1]='result' or (p_kind='product' and path[1]='description'))) or (not coalesce((patch->>'remove')::boolean,false) and not (patch ? 'value')) then raise exception 'Invalid backlog field'; end if;
    if coalesce((patch->>'remove')::boolean,false) then doc=doc #- path;else doc=jsonb_set(doc,path,patch->'value',true);end if;
  end loop;
  if jsonb_typeof(doc->'name') is distinct from 'string' or length(trim(doc->>'name'))<1
     or length(doc->>'name')>(case when p_kind='product' then 80 else 120 end)
     or jsonb_typeof(doc->'position') is distinct from 'number' then raise exception 'Invalid backlog item'; end if;
  if (doc->>'position')::numeric<0 or (doc->>'position')::numeric>1000000000000 or
     (doc->>'position')::numeric<>trunc((doc->>'position')::numeric) then raise exception 'Invalid position'; end if;
  server_deleted=case when p_action='delete' then true when p_action='restore' then false else item.deleted end;
  if p_kind='product' then
    if jsonb_typeof(doc->'color') is distinct from 'string' or (doc->>'color') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid product color'; end if;
  else
    if jsonb_typeof(doc->'productId') is distinct from 'string' or (doc->>'productId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid backlog product'; end if;
    product_id='p:'||(doc->>'productId');
    perform 1 from public.tracker_backlog_entities where board_id=p_board and id=product_id and kind='product' for share;
    if not found then raise exception 'Backlog product not found'; end if;
    if jsonb_typeof(doc->'priority') is distinct from 'string' or doc->>'priority' not in ('M','S','C','W','') then raise exception 'Invalid priority'; end if;
    if jsonb_typeof(doc->'effort') is distinct from 'number' then raise exception 'Invalid effort'; end if;
    if (doc->>'effort')::numeric not between 0 and 5 or (doc->>'effort')::numeric<>trunc((doc->>'effort')::numeric) then raise exception 'Invalid effort'; end if;
    if jsonb_typeof(doc->'description') is distinct from 'string' or octet_length(doc->>'description')>24000 then raise exception 'Invalid description'; end if;
  end if;
  if doc ? 'description' and (jsonb_typeof(doc->'description') is distinct from 'string' or octet_length(doc->>'description')>24000) then raise exception 'Invalid description'; end if;
  if doc ? 'result' and (jsonb_typeof(doc->'result') is distinct from 'string' or octet_length(doc->>'result')>24000) then raise exception 'Invalid result'; end if;
  update public.tracker_backlog_entities set payload=doc,deleted=server_deleted,version=version+1,updated_at=clock_timestamp() where board_id=p_board and id=p_id returning * into item;
  return next item;
end $$;

-- Delta reconciliation for all modes, preserving the existing board RLS.
create index if not exists tracker_entities_board_updated_idx on public.tracker_entities(board_id,updated_at);
create index if not exists tracker_sprint_entities_board_updated_idx on public.tracker_sprint_entities(board_id,updated_at);
create index if not exists tracker_backlog_entities_board_updated_idx on public.tracker_backlog_entities(board_id,updated_at);
