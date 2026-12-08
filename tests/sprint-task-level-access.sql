-- Roll back all fixtures after exercising the active member RPC and data constraints.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e';
 story_id text:='story-test-'||gen_random_uuid()::text;
 task_id text:='task-test-'||gen_random_uuid()::text;
 fixture jsonb; doc jsonb;
begin
 fixture:='[{"path":["name"],"value":"Verification"},{"path":["product"],"value":"Test product"},{"path":["epic"],"value":"Test epic"},{"path":["sprintStart"],"value":"2026-12-14"},{"path":["start"],"value":0},{"path":["end"],"value":4}]'::jsonb;
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch',fixture);
 perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('parentStoryId'),'value',story_id))||fixture||
 '[{"path":["assignments"],"value":{}}]'::jsonb);
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||task_id;
 if doc->>'parentStoryId'<>story_id or doc->'assignments' is distinct from '{}'::jsonb then raise exception 'TEST_FAILED: unassigned child save'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch','[{"path":["assignments"],"value":{"my":50}}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||task_id;
 if doc->'assignments' is distinct from '{"my":50}'::jsonb then raise exception 'TEST_FAILED: child assignment'; end if;
 begin
   perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch','[{"path":["assignments"],"value":{"my":50,"sa":25}}]');
   raise exception 'TEST_FAILED: accepted multiple assignees';
 exception when raise_exception then if sqlerrm<>'A sprint task may have at most one assignee' then raise; end if; end;
 perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch','[{"path":["assignments"],"value":{}}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||task_id;
 if doc->'assignments' is distinct from '{}'::jsonb then raise exception 'TEST_FAILED: unassigned not saved'; end if;
 begin
   perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',jsonb_build_array('parentStoryId'),'value',task_id)));
   raise exception 'TEST_FAILED: accepted cyclic parent';
 exception when raise_exception then if sqlerrm<>'Invalid parent story' then raise; end if; end;
 perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch','[{"path":["assignments"],"value":{"sa":50}}]');
 perform public.tracker_sprint_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
 'id','t:'||task_id,'kind','task','expected_deleted',false,
 'checks','[{"path":["assignments"],"value":{"sa":50}}]'::jsonb,
 'action','patch','patches','[{"path":["assignments"],"value":{"my":50}}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||task_id;
 if doc->'assignments' is distinct from '{"my":50}'::jsonb then raise exception 'TEST_FAILED: undo assignee'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'delete','[]');
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'restore','[]');
 if exists(select 1 from public.tracker_entities where board_id=board and id in ('t:'||story_id,'t:'||task_id)) then raise exception 'TEST_FAILED: season changed'; end if;
end $$;
select 'PASS: child relationship, optional single assignment, undo, restore, and season isolation' as verification;
rollback;
