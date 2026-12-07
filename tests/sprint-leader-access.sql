-- Roll back all fixtures.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; fixture_id text:='t:leader-test-'||gen_random_uuid()::text; doc jsonb;
begin
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[
 {"path":["name"],"value":"Leader verification"},
 {"path":["product"],"value":"Test product"},
 {"path":["epic"],"value":"Test epic"},
 {"path":["sprintStart"],"value":"2026-12-07"},
 {"path":["assignments","sa"],"value":25}]');
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[
 {"path":["assignments","my"],"value":50},{"path":["leader"],"value":"my"}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=fixture_id;
 if doc->>'leader'<>'my' or doc->'assignments'->>'my'<>'50' or doc->'assignments'->>'sa'<>'25' then raise exception 'TEST_FAILED: leader assignment'; end if;
 perform public.tracker_sprint_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
 'id',fixture_id,'kind','task','expected_deleted',false,
 'checks','[{"path":["assignments","my"],"value":50},{"path":["leader"],"value":"my"}]'::jsonb,
 'action','patch','patches','[{"path":["assignments","my"],"remove":true},{"path":["leader"],"remove":true}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=fixture_id;
 if doc ? 'leader' or doc->'assignments' ? 'my' or doc->'assignments'->>'sa'<>'25' then raise exception 'TEST_FAILED: undo leader'; end if;
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["leader"],"value":"sa"}]');
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["assignments","sa"],"remove":true}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=fixture_id;
 if doc->>'leader'<>'' or doc->'assignments' ? 'sa' then raise exception 'TEST_FAILED: missing assignee clears leader'; end if;
 begin
   perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["leader"],"value":"it"}]');
   raise exception 'TEST_FAILED: access-only member became leader';
 exception when raise_exception then if sqlerrm<>'Invalid leader' then raise; end if; end;
 if exists(select 1 from public.tracker_entities where board_id=board and id=fixture_id) then raise exception 'TEST_FAILED: season changed'; end if;
end $$;
select 'PASS: sprint leader assignment, undo, existing members and isolation' as verification;
rollback;
