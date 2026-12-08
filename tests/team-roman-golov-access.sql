-- Verify the new assignable member using existing member access, without creating persistent records.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; fixture_id text:='rg-test-'||gen_random_uuid()::text; child_id text:='rg-child-'||gen_random_uuid()::text; doc jsonb;
begin
 perform public.tracker_mutate(board,'t:'||fixture_id,'task',gen_random_uuid(),'patch','[{"path":["name"],"value":"BE verification"},{"path":["product"],"value":"Test product"},{"path":["assignments","rg"],"value":50}]');
 select payload into doc from public.tracker_entities where board_id=board and tracker_entities.id='t:'||fixture_id;
 if doc->'assignments'->>'rg' is distinct from '50' then raise exception 'TEST_FAILED: season assignment'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||fixture_id,'task',gen_random_uuid(),'patch','[{"path":["name"],"value":"BE verification"},{"path":["product"],"value":"Test product"},{"path":["epic"],"value":"Test epic"},{"path":["sprintStart"],"value":"2026-12-14"},{"path":["assignments","rg"],"value":50},{"path":["leader"],"value":"rg"}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and tracker_sprint_entities.id='t:'||fixture_id;
 if doc->>'leader' is distinct from 'rg' or doc->'assignments'->>'rg' is distinct from '50' then raise exception 'TEST_FAILED: sprint leader'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||child_id,'task',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('parentStoryId'),'value',fixture_id))||
 '[{"path":["name"],"value":"BE child verification"},{"path":["product"],"value":"Test product"},{"path":["epic"],"value":"Test epic"},{"path":["sprintStart"],"value":"2026-12-14"},{"path":["assignments"],"value":{"rg":50}}]'::jsonb);
 select payload into doc from public.tracker_sprint_entities where board_id=board and tracker_sprint_entities.id='t:'||child_id;
 if doc->'assignments' is distinct from '{"rg":50}'::jsonb then raise exception 'TEST_FAILED: task assignment'; end if;
end $$;
select 'PASS: Roman Golov is assignable in both plans, as leader and child task assignee' as verification;
rollback;
