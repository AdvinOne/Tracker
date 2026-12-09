-- Exercise the actual shared sprint RPC under a member account; roll back fixtures.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa' limit 1),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e';
 story_id text:='story-type-test-'||gen_random_uuid()::text;
 task_id text:='task-type-test-'||gen_random_uuid()::text;
 fixture jsonb:='[{"path":["name"],"value":"Verification"},{"path":["product"],"value":"Test product"},{"path":["epic"],"value":"Test epic"},{"path":["sprintStart"],"value":"2026-12-14"},{"path":["start"],"value":0},{"path":["end"],"value":4}]';
 doc jsonb;
begin
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch',fixture);
 perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',jsonb_build_array('parentStoryId'),'value',story_id))||fixture);
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch','[{"path":["storyType"],"value":"discovery"}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||story_id;
 if doc->>'storyType' is distinct from 'discovery' then raise exception 'TEST_FAILED: discovery'; end if;
 perform public.tracker_sprint_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
 'id','t:'||story_id,'kind','task','expected_deleted',false,
 'checks','[{"path":["storyType"],"value":"discovery"}]'::jsonb,
 'action','patch','patches','[{"path":["storyType"],"remove":true}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||story_id;
 if doc ? 'storyType' then raise exception 'TEST_FAILED: undo'; end if;
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch','[{"path":["storyType"],"value":"delivery"}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||story_id;
 if doc->>'storyType' is distinct from 'delivery' then raise exception 'TEST_FAILED: delivery'; end if;
 begin
   perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch','[{"path":["storyType"],"value":"other"}]');
   raise exception 'TEST_FAILED: accepted invalid story type';
 exception when raise_exception then if sqlerrm<>'Invalid story type' then raise; end if; end;
 begin
   perform public.tracker_sprint_mutate(board,'t:'||task_id,'task',gen_random_uuid(),'patch','[{"path":["storyType"],"value":"delivery"}]');
   raise exception 'TEST_FAILED: accepted child type';
 exception when raise_exception then if sqlerrm<>'Invalid story type' then raise; end if; end;
 perform public.tracker_sprint_mutate(board,'t:'||story_id,'task',gen_random_uuid(),'patch','[{"path":["storyType"],"value":""}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id='t:'||story_id;
 if doc->>'storyType' is distinct from '' then raise exception 'TEST_FAILED: clear'; end if;
 if exists(select 1 from public.tracker_entities where board_id=board and id in ('t:'||story_id,'t:'||task_id)) then raise exception 'TEST_FAILED: season changed'; end if;
end $$;
select 'PASS: discovery, delivery, clear, undo, story-only validation and season isolation' as verification;
rollback;
