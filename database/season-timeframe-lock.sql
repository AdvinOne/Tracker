-- Shared season-only date lock. No data migration or access changes.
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
      if not ((cardinality(path)=1 and path[1] in ('name','product','start','end','position','description','result','priority','timeframeLocked')) or (cardinality(path)=2 and path[1]='assignments' and path[2] in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au','rg'))) then raise exception 'Invalid field'; end if;
    elsif cardinality(path)<>1 or path[1] not in ('color','description','result') then raise exception 'Invalid product field'; end if;
    -- Discard stale date edits from a client that has not yet seen the lock.
    -- Preserve all other fields and acknowledge the operation with authoritative dates.
    if p_kind='task' and item.payload->'timeframeLocked'='true'::jsonb and cardinality(path)=1 and path[1] in ('start','end') then continue; end if;
    if coalesce((patch->>'remove')::boolean,false) then
      if not ((p_kind='task' and cardinality(path)=2 and path[1]='assignments') or (cardinality(path)=1 and path[1] in ('description','result')) or (p_kind='task' and cardinality(path)=1 and path[1] in ('priority','timeframeLocked'))) then raise exception 'Required field cannot be removed'; end if;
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


-- Compare and reverse one user action atomically, under the existing member RLS.
create or replace function public.tracker_undo(p_board uuid,p_operation uuid,p_changes jsonb)
returns setof public.tracker_entities language plpgsql security invoker set search_path='' as $$
declare change jsonb; item public.tracker_entities; check_item jsonb; field_path text[];
begin
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 500 then raise exception 'Invalid undo'; end if;
  if not exists(select 1 from public.tracker_members where user_id=(select auth.uid()) and board_id=p_board) then raise exception 'Access denied' using errcode='42501'; end if;
  -- Serialize retries of the same request without allowing a duplicate reversal.
  perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
  if exists(select 1 from public.tracker_operations where board_id=p_board and op_id=p_operation) then
    return query select * from public.tracker_entities where board_id=p_board and id in (select value->>'id' from jsonb_array_elements(p_changes));return;
  end if;
  -- Lock the complete action first; no partial undo when one field conflicts.
  for change in select value from jsonb_array_elements(p_changes) order by value->>'id' loop
    select * into item from public.tracker_entities where board_id=p_board and id=change->>'id' for update;
    if not found or item.kind is distinct from change->>'kind' or item.deleted is distinct from (change->>'expected_deleted')::boolean then raise exception 'UNDO_CONFLICT'; end if;
    if change ? 'expected_payload' and item.payload is distinct from change->'expected_payload' then raise exception 'UNDO_CONFLICT'; end if;
    if item.kind='task' and item.payload->'timeframeLocked'='true'::jsonb and exists(
      select 1 from jsonb_array_elements(change->'patches') patch
      where patch->'path' in ('["start"]'::jsonb,'["end"]'::jsonb)
    ) then raise exception 'UNDO_CONFLICT'; end if;
    for check_item in select value from jsonb_array_elements(change->'checks') loop
      field_path=array(select jsonb_array_elements_text(check_item->'path'));
      if coalesce((check_item->>'missing')::boolean,false) then
        if item.payload #> field_path is not null then raise exception 'UNDO_CONFLICT'; end if;
      elsif item.payload #> field_path is distinct from check_item->'value' then raise exception 'UNDO_CONFLICT'; end if;
    end loop;
  end loop;
  insert into public.tracker_operations(board_id,op_id) values(p_board,p_operation);
  for change in select value from jsonb_array_elements(p_changes) order by value->>'id' loop
    return query select * from public.tracker_mutate(p_board,change->>'id',change->>'kind',(change->>'operation')::uuid,change->>'action',change->'patches');
  end loop;
end $$;
revoke all on function public.tracker_undo(uuid,uuid,jsonb) from public,anon;
grant execute on function public.tracker_undo(uuid,uuid,jsonb) to authenticated;

-- Direct table writes must respect the same lock even if a client skips the RPC.
alter table public.tracker_entities add constraint tracker_season_timeframe_lock_check
check (not (payload ? 'timeframeLocked') or (kind='task' and jsonb_typeof(payload->'timeframeLocked')='boolean'));
create or replace function public.tracker_season_enforce_timeframe_lock()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if old.kind='task' and old.payload->'timeframeLocked'='true'::jsonb and
    (old.payload->'start' is distinct from new.payload->'start' or old.payload->'end' is distinct from new.payload->'end')
  then raise exception 'Timeframe is locked'; end if;
  return new;
end $$;
revoke all on function public.tracker_season_enforce_timeframe_lock() from public,anon;
grant execute on function public.tracker_season_enforce_timeframe_lock() to authenticated;
create trigger tracker_season_timeframe_lock before update on public.tracker_entities
for each row execute function public.tracker_season_enforce_timeframe_lock();
