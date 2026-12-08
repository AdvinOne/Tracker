-- All fixtures are generated inside a transaction and rolled back.
begin;
do $$ begin
 if has_table_privilege('anon','public.tracker_sprint_entities','select')
 or has_function_privilege('anon','public.tracker_sprint_mutate(uuid,text,text,uuid,text,jsonb)','execute')
 or has_function_privilege('anon','public.tracker_sprint_undo(uuid,uuid,jsonb)','execute')
 then raise exception 'TEST_FAILED: anonymous access'; end if;
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; fixture_id text:='t:sprint-test-'||gen_random_uuid()::text;
 another text:='t:sprint-test-'||gen_random_uuid()::text; doc jsonb; initial_count bigint; op uuid:=gen_random_uuid(); v bigint;
begin
 select count(*) into initial_count from public.tracker_entities where board_id=board;
 perform public.tracker_sprint_mutate(board,fixture_id,'task',op,'patch','[
 {"path":["name"],"value":"Sprint verification"},
 {"path":["product"],"value":"Test product"},
 {"path":["epic"],"value":"Test epic"},
 {"path":["sprintStart"],"value":"2026-12-14"},
 {"path":["start"],"value":1},
 {"path":["end"],"value":4},
 {"path":["position"],"value":1024},
 {"path":["assignments","sa"],"value":50}
 ]');
 select payload,version into doc,v from public.tracker_sprint_entities where board_id=board and tracker_sprint_entities.id=fixture_id;
 -- Versioned retries are idempotent; the later patch must not be applied.
 perform public.tracker_sprint_mutate(board,fixture_id,'task',op,'patch','[{"path":["name"],"value":"Ignored retry"}]');
 if (select version from public.tracker_sprint_entities t where t.board_id=board and t.id=fixture_id)<>v then raise exception 'TEST_FAILED: duplicate operation'; end if;
 perform public.tracker_sprint_mutate(board,another,'task',gen_random_uuid(),'patch','[
 {"path":["name"],"value":"Second period"},
 {"path":["product"],"value":"Test product"},
 {"path":["epic"],"value":"Test epic"},
 {"path":["sprintStart"],"value":"2026-12-28"},
 {"path":["start"],"value":0},
 {"path":["end"],"value":13}]');
 perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["epic"],"value":"Updated epic"},{"path":["description"],"value":"Independent text"}]');
 perform public.tracker_sprint_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
 'id',fixture_id,'kind','task','expected_deleted',false,'checks','[{"path":["epic"],"value":"Updated epic"}]'::jsonb,
 'action','patch','patches','[{"path":["epic"],"value":"Test epic"}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_sprint_entities t where t.board_id=board and t.id=fixture_id;
 if doc->>'epic'<>'Test epic' or doc->>'description'<>'Independent text' or doc->>'sprintStart'<>'2026-12-14' or doc->'assignments'->>'sa'<>'50' then raise exception 'TEST_FAILED: sprint field independence/undo'; end if;
 if (select payload->>'sprintStart' from public.tracker_sprint_entities t where t.board_id=board and t.id=another)<>'2026-12-28' then raise exception 'TEST_FAILED: period independence'; end if;
 if exists(select 1 from public.tracker_entities t where t.board_id=board and t.id in (fixture_id,another))
 or (select count(*) from public.tracker_entities where board_id=board)<>initial_count
 then raise exception 'TEST_FAILED: season was changed'; end if;
 begin
  perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["end"],"value":14}]');
  raise exception 'TEST_FAILED: invalid day accepted';
 exception when raise_exception then if sqlerrm<>'Invalid task' then raise; end if; end;
 begin
  perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["epic"],"value":""}]');
  raise exception 'TEST_FAILED: blank epic accepted';
 exception when raise_exception then if sqlerrm<>'Invalid sprint story' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if exists(select 1 from public.tracker_sprint_entities t where t.board_id=board) then raise exception 'TEST_FAILED: nonmember read'; end if;
 begin
  perform public.tracker_sprint_mutate(board,fixture_id,'task',gen_random_uuid(),'patch','[{"path":["name"],"value":"Unauthorized"}]');
  raise exception 'TEST_FAILED: nonmember mutation';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: member access, independent periods, epic undo, day validation and season isolation' as verification;
rollback;
