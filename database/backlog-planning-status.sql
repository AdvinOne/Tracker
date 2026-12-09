-- A read-only, board-scoped projection of actual season/sprint assignments.
-- No extra status fields, copies of plan descriptions, or writes on polling.
create or replace function public.tracker_catalog_planned_epics(p_board uuid)
returns table(epic_id text,in_season boolean,in_sprint boolean)
language sql stable security invoker set search_path='' as $$
  with refs as (
    select t.payload->>'catalogEpicId' as epic_id,true as in_season,false as in_sprint
    from public.tracker_entities t
    where t.board_id=p_board and t.kind='task' and not t.deleted
      and t.payload?'catalogEpicId'
    union all
    select t.payload->>'catalogEpicId',false,true
    from public.tracker_sprint_entities t
    where t.board_id=p_board and t.kind='task' and not t.deleted
      and not(t.payload?'parentStoryId') and t.payload?'catalogEpicId'
  )
  select r.epic_id,bool_or(r.in_season),bool_or(r.in_sprint)
  from refs r
  where exists(select 1 from public.tracker_members m where m.board_id=p_board and m.user_id=(select auth.uid()))
    and exists(select 1 from public.tracker_backlog_entities e where e.board_id=p_board and e.kind='epic' and e.id='e:'||r.epic_id)
  group by r.epic_id;
$$;
revoke all on function public.tracker_catalog_planned_epics(uuid) from public,anon;
grant execute on function public.tracker_catalog_planned_epics(uuid) to authenticated;
