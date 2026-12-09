-- Exercise the projection against real plan records, with all fixtures rolled back.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa' limit 1),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e';
 product_id text:=gen_random_uuid()::text; test_epic_id text:=gen_random_uuid()::text;
 season_id text:='t:planning-season-'||gen_random_uuid()::text;
 story_id text:='planning-story-'||gen_random_uuid()::text;
 child_id text:='planning-child-'||gen_random_uuid()::text;
 flags record; season_fixture jsonb; sprint_fixture jsonb;
begin
 perform public.tracker_backlog_mutate(board,'p:'||product_id,'product',gen_random_uuid(),'patch',
 '[{"path":["name"],"value":"Planning status fixture"},{"path":["color"],"value":"#739653"},{"path":["position"],"value":0}]');
 perform public.tracker_backlog_mutate(board,'e:'||test_epic_id,'epic',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('productId'),'value',product_id))||
 '[{"path":["name"],"value":"Test epic"},{"path":["position"],"value":0},{"path":["priority"],"value":"W"},{"path":["effort"],"value":0},{"path":["description"],"value":""}]');
 if exists(select 1 from public.tracker_catalog_planned_epics(board) x where x.epic_id=test_epic_id) then raise exception 'TEST_FAILED: unplanned epic'; end if;
 season_fixture:=jsonb_build_array(jsonb_build_object('path',jsonb_build_array('catalogEpicId'),'value',test_epic_id))||
 '[{"path":["name"],"value":"Season epic"},{"path":["product"],"value":"Test product"},{"path":["start"],"value":2},{"path":["end"],"value":4},{"path":["priority"],"value":"W"}]';
 sprint_fixture:=jsonb_build_array(jsonb_build_object('path',jsonb_build_array('catalogEpicId'),'value',test_epic_id))||
 '[{"path":["name"],"value":"Story"},{"path":["product"],"value":"Test product"},{"path":["epic"],"value":"Test epic"},{"path":["sprintStart"],"value":"2026-11-30"},{"path":["start"],"value":0},{"path":["end"],"value":4}]';
 perform public.tracker_mutate(board,season_id,'task',gen_random_uuid(),'patch',season_fixture);
 select * into flags from public.tracker_catalog_planned_epics(board) x where x.epic_id=test_epic_id;
 if flags.in_season is distinct from true or flags.in_sprint is distinct from false then raise exception 'TEST_FAILED: season only'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch',sprint_fixture);
 select * into flags from public.tracker_catalog_planned_epics(board) x where x.epic_id=test_epic_id;
 if flags.in_season is distinct from true or flags.in_sprint is distinct from true then raise exception 'TEST_FAILED: both modes'; end if;
 perform public.tracker_mutate(board,season_id,'task',gen_random_uuid(),'delete','[]');
 select * into flags from public.tracker_catalog_planned_epics(board) x where x.epic_id=test_epic_id;
 if flags.in_season is distinct from false or flags.in_sprint is distinct from true then raise exception 'TEST_FAILED: sprint only (including past sprint)'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||child_id,'task',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',jsonb_build_array('parentStoryId'),'value',story_id))||sprint_fixture);
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'delete','[]');
 if exists(select 1 from public.tracker_catalog_planned_epics(board) x where x.epic_id=test_epic_id) then raise exception 'TEST_FAILED: deleted story or orphan child counted'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'restore','[]');
 select * into flags from public.tracker_catalog_planned_epics(board) x where x.epic_id=test_epic_id;
 if flags.in_sprint is distinct from true then raise exception 'TEST_FAILED: restore'; end if;
 if exists(select 1 from public.tracker_catalog_planned_epics(gen_random_uuid())) then raise exception 'TEST_FAILED: cross-board read'; end if;
end $$;
select 'PASS: unplanned, season, sprint, both, past periods, delete, child exclusion, restore, board isolation' as verification;
rollback;
