-- Verify the fixed calendar, compatibility mapping and period isolation using rolled-back fixtures.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; fixture_id text:='t:calendar-test-'||gen_random_uuid()::text; fixture jsonb; doc jsonb;
begin
 fixture:='[{"path":["name"],"value":"Calendar verification"},{"path":["product"],"value":"Test product"},{"path":["epic"],"value":"Test epic"},{"path":["start"],"value":0},{"path":["end"],"value":4},{"path":["assignments","sa"],"value":50}]'::jsonb;
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch',fixture||'[{"path":["sprintStart"],"value":"2026-12-07"}]'::jsonb);
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=fixture_id;
 if doc->>'sprintStart' is distinct from '2026-12-14' or doc->>'end' is distinct from '4' or doc->'assignments'->>'sa' is distinct from '50' then
   raise exception 'TEST_FAILED: legacy period mapping'; end if;
 for doc in select value from jsonb_array_elements('["2026-12-15","2026-12-21"]'::jsonb) loop
   begin
     perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',jsonb_build_array('sprintStart'),'value',doc)));
     raise exception 'TEST_FAILED: off-calendar date accepted';
   exception when raise_exception then if sqlerrm<>'Sprint start is outside the fixed two-week calendar' then raise; end if; end;
 end loop;
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["sprintStart"],"value":"2026-11-30"}]');
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["sprintStart"],"value":"2026-12-28"}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=fixture_id;
 if doc->>'sprintStart' is distinct from '2026-12-28' then raise exception 'TEST_FAILED: valid next period'; end if;
 if exists(select 1 from public.tracker_entities where board_id=board and id=fixture_id) then raise exception 'TEST_FAILED: season changed'; end if;
end $$;
select 'PASS: fixed cadence, legacy period mapping, invalid dates rejected, season unchanged' as verification;
rollback;
