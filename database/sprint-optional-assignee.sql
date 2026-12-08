-- Allow unassigned sprint tasks but prohibit multiple assignees. Existing rows are unchanged.
create or replace function public.tracker_sprint_validate_child()
returns trigger language plpgsql security invoker set search_path='' as $$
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
    if assignee.key not in ('sa','ak','my','aa','dg','fb','ad','as','al','ek','sg','au')
       or jsonb_typeof(assignee.value) is distinct from 'number' then raise exception 'Invalid task assignee'; end if;
    if (assignee.value::text)::numeric not between 0 and 100 then raise exception 'Invalid task allocation'; end if;
  end loop;
  return new;
end $$;
revoke all on function public.tracker_sprint_validate_child() from public,anon;
grant execute on function public.tracker_sprint_validate_child() to authenticated;
