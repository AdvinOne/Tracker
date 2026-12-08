-- Independent product backlog. Shared sign-in and membership, separate entities and operation history.
create table public.tracker_backlog_entities (
  board_id uuid not null,
  id text not null check (id ~ '^[pe]:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  kind text not null check ((kind='product' and left(id,2)='p:') or (kind='epic' and left(id,2)='e:')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload)='object' and octet_length(payload::text)<65536),
  deleted boolean not null default false,
  version bigint not null default 0,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (board_id,id)
);
create table public.tracker_backlog_operations (
  board_id uuid not null,
  op_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (board_id,op_id)
);
create index tracker_backlog_epic_product_idx on public.tracker_backlog_entities(board_id,(payload->>'productId')) where kind='epic' and not deleted;
alter table public.tracker_backlog_entities enable row level security;
alter table public.tracker_backlog_operations enable row level security;
revoke all on public.tracker_backlog_entities,public.tracker_backlog_operations from public,anon,authenticated;
grant select,insert,update on public.tracker_backlog_entities to authenticated;
grant select,insert on public.tracker_backlog_operations to authenticated;
create policy backlog_member_read on public.tracker_backlog_entities for select to authenticated
 using (board_id in (select board_id from public.tracker_members where user_id=(select auth.uid())));
create policy backlog_member_insert on public.tracker_backlog_entities for insert to authenticated
 with check (board_id in (select board_id from public.tracker_members where user_id=(select auth.uid())));
create policy backlog_member_update on public.tracker_backlog_entities for update to authenticated
 using (board_id in (select board_id from public.tracker_members where user_id=(select auth.uid())))
 with check (board_id in (select board_id from public.tracker_members where user_id=(select auth.uid())));
create policy backlog_op_read on public.tracker_backlog_operations for select to authenticated
 using (board_id in (select board_id from public.tracker_members where user_id=(select auth.uid())));
create policy backlog_op_insert on public.tracker_backlog_operations for insert to authenticated
 with check (board_id in (select board_id from public.tracker_members where user_id=(select auth.uid())));
alter publication supabase_realtime add table public.tracker_backlog_entities;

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
    if cardinality(path)<>1 or (p_kind='product' and path[1] not in ('name','color','position')) or
       (p_kind='epic' and path[1] not in ('productId','name','priority','effort','description','position'))
       or coalesce((patch->>'remove')::boolean,false) or not (patch ? 'value') then raise exception 'Invalid backlog field'; end if;
    doc=jsonb_set(doc,path,patch->'value',true);
  end loop;
  if jsonb_typeof(doc->'name') is distinct from 'string' or length(trim(doc->>'name'))<1
     or length(doc->>'name')>(case when p_kind='product' then 80 else 120 end)
     or jsonb_typeof(doc->'position') is distinct from 'number' then raise exception 'Invalid backlog item'; end if;
  if (doc->>'position')::numeric<0 or (doc->>'position')::numeric>1000000000000 or
     (doc->>'position')::numeric<>trunc((doc->>'position')::numeric) then raise exception 'Invalid position'; end if;
  server_deleted=case when p_action='delete' then true when p_action='restore' then false else item.deleted end;
  if p_kind='product' then
    if jsonb_typeof(doc->'color') is distinct from 'string' or (doc->>'color') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid product color'; end if;
    if server_deleted and exists(select 1 from public.tracker_backlog_entities where board_id=p_board and kind='epic' and not deleted and payload->>'productId'=substring(p_id from 3))
      then raise exception 'UNDO_CONFLICT'; end if;
  else
    if jsonb_typeof(doc->'productId') is distinct from 'string' or (doc->>'productId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid backlog product'; end if;
    product_id='p:'||(doc->>'productId');
    perform 1 from public.tracker_backlog_entities where board_id=p_board and id=product_id and kind='product' and (not deleted or server_deleted) for share;
    if not found then raise exception 'Backlog product not found'; end if;
    if jsonb_typeof(doc->'priority') is distinct from 'string' or doc->>'priority' not in ('M','S','C','W','') then raise exception 'Invalid priority'; end if;
    if jsonb_typeof(doc->'effort') is distinct from 'number' then raise exception 'Invalid effort'; end if;
    if (doc->>'effort')::numeric not between 0 and 5 or (doc->>'effort')::numeric<>trunc((doc->>'effort')::numeric) then raise exception 'Invalid effort'; end if;
    if jsonb_typeof(doc->'description') is distinct from 'string' or octet_length(doc->>'description')>24000 then raise exception 'Invalid description'; end if;
  end if;
  update public.tracker_backlog_entities set payload=doc,deleted=server_deleted,version=version+1,updated_at=clock_timestamp() where board_id=p_board and id=p_id returning * into item;
  return next item;
end $$;
revoke all on function public.tracker_backlog_mutate(uuid,text,text,uuid,text,jsonb) from public,anon;
grant execute on function public.tracker_backlog_mutate(uuid,text,text,uuid,text,jsonb) to authenticated;

-- Compare and reverse one user action atomically, under the existing member RLS.
create or replace function public.tracker_backlog_undo(p_board uuid,p_operation uuid,p_changes jsonb)
returns setof public.tracker_backlog_entities language plpgsql security invoker set search_path='' as $$
declare change jsonb; item public.tracker_backlog_entities; check_item jsonb; field_path text[];
begin
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 500 then raise exception 'Invalid undo'; end if;
  if not exists(select 1 from public.tracker_members where user_id=(select auth.uid()) and board_id=p_board) then raise exception 'Access denied' using errcode='42501'; end if;
  -- Serialize retries of the same request without allowing a duplicate reversal.
  perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
  if exists(select 1 from public.tracker_backlog_operations where board_id=p_board and op_id=p_operation) then
    return query select * from public.tracker_backlog_entities where board_id=p_board and id in (select value->>'id' from jsonb_array_elements(p_changes));return;
  end if;
  -- Lock the complete action first; no partial undo when one field conflicts.
  for change in select value from jsonb_array_elements(p_changes) order by value->>'id' loop
    select * into item from public.tracker_backlog_entities where board_id=p_board and id=change->>'id' for update;
    if not found or item.kind is distinct from change->>'kind' or item.deleted is distinct from (change->>'expected_deleted')::boolean then raise exception 'UNDO_CONFLICT'; end if;
    if change ? 'expected_payload' and item.payload is distinct from change->'expected_payload' then raise exception 'UNDO_CONFLICT'; end if;
    for check_item in select value from jsonb_array_elements(change->'checks') loop
      field_path=array(select jsonb_array_elements_text(check_item->'path'));
      if coalesce((check_item->>'missing')::boolean,false) then
        if item.payload #> field_path is not null then raise exception 'UNDO_CONFLICT'; end if;
      elsif item.payload #> field_path is distinct from check_item->'value' then raise exception 'UNDO_CONFLICT'; end if;
    end loop;
  end loop;
  insert into public.tracker_backlog_operations(board_id,op_id) values(p_board,p_operation);
  for change in select value from jsonb_array_elements(p_changes) order by value->>'id' loop
    return query select * from public.tracker_backlog_mutate(p_board,change->>'id',change->>'kind',(change->>'operation')::uuid,change->>'action',change->'patches');
  end loop;
end $$;
revoke all on function public.tracker_backlog_undo(uuid,uuid,jsonb) from public,anon;
grant execute on function public.tracker_backlog_undo(uuid,uuid,jsonb) to authenticated;
