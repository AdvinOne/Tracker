-- Test the actual RPC and lock constraints, without leaving fixtures behind.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa' limit 1),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e';
 task_id text:='t:season-lock-test-'||gen_random_uuid()::text;
 doc jsonb;
begin
 perform public.tracker_mutate(board,task_id,'task',gen_random_uuid(),'patch',
 '[{"path":["name"],"value":"Verification"},{"path":["product"],"value":"Test product"},{"path":["start"],"value":2},{"path":["end"],"value":4}]');
 perform public.tracker_mutate(board,task_id,'task',gen_random_uuid(),'patch','[{"path":["timeframeLocked"],"value":true}]');
 perform public.tracker_mutate(board,task_id,'task',gen_random_uuid(),'patch',
 '[{"path":["start"],"value":5},{"path":["end"],"value":7},{"path":["name"],"value":"Edited"}]');
 select payload into doc from public.tracker_entities where board_id=board and tracker_entities.id=task_id;
 if doc->'timeframeLocked' is distinct from 'true'::jsonb or doc->>'start'<>'2' or doc->>'end'<>'4' or doc->>'name'<>'Edited' then raise exception 'TEST_FAILED: stale dates or other fields'; end if;
 begin
   update public.tracker_entities set payload=jsonb_set(payload,'{end}','8'::jsonb) where board_id=board and tracker_entities.id=task_id;
   raise exception 'TEST_FAILED: allowed direct update';
 exception when raise_exception then if sqlerrm<>'Timeframe is locked' then raise; end if; end;
 begin
   perform public.tracker_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
    'id',task_id,'kind','task','expected_deleted',false,'checks','[]'::jsonb,'action','patch',
    'patches','[{"path":["end"],"value":5}]'::jsonb,'operation',gen_random_uuid())));
   raise exception 'TEST_FAILED: date undo while locked';
 exception when raise_exception then if sqlerrm<>'UNDO_CONFLICT' then raise; end if; end;
 perform public.tracker_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
    'id',task_id,'kind','task','expected_deleted',false,'checks','[{"path":["timeframeLocked"],"value":true}]'::jsonb,
    'action','patch','patches','[{"path":["timeframeLocked"],"remove":true}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_entities where board_id=board and tracker_entities.id=task_id;
 if doc ? 'timeframeLocked' then raise exception 'TEST_FAILED: unlock via undo'; end if;
 perform public.tracker_mutate(board,task_id,'task',gen_random_uuid(),'patch','[{"path":["start"],"value":3},{"path":["end"],"value":6}]');
 select payload into doc from public.tracker_entities where board_id=board and tracker_entities.id=task_id;
 if doc->>'start'<>'3' or doc->>'end'<>'6' then raise exception 'TEST_FAILED: unlocked range'; end if;
 begin
   perform public.tracker_mutate(board,task_id,'task',gen_random_uuid(),'patch','[{"path":["timeframeLocked"],"value":"true"}]');
   raise exception 'TEST_FAILED: invalid lock';
 exception when raise_exception then if sqlerrm<>'Invalid timeframe lock' then raise; end if; end;
 if exists(select 1 from public.tracker_sprint_entities where board_id=board and tracker_sprint_entities.id=task_id) then raise exception 'TEST_FAILED: sprint changed'; end if;
end $$;
select 'PASS: shared season lock, stale and direct edits, undo, unlock, other fields, sprint isolation' as verification;
rollback;
