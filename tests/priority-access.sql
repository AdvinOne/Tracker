-- Rolled back fixtures: no real planning data is changed.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
set local role authenticated;
do $$
declare board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; doc jsonb; value jsonb;
begin
 perform public.tracker_mutate(board,'t:priority-test','task',gen_random_uuid(),'patch','[{"path":["priority"],"value":"M"}]');
 perform public.tracker_mutate(board,'t:priority-test','task',gen_random_uuid(),'patch','[{"path":["name"],"value":"Independent rename"},{"path":["description"],"value":"Keep"}]');
 select payload into doc from public.tracker_entities where board_id=board and id='t:priority-test';
 if doc->>'priority'<>'M' then raise exception 'TEST_FAILED: independent edits lost priority'; end if;
 perform public.tracker_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object('id','t:priority-test','kind','task','expected_deleted',false,'checks','[{"path":["priority"],"value":"M"}]'::jsonb,'action','patch','patches','[{"path":["priority"],"remove":true}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_entities where board_id=board and id='t:priority-test';
 if doc ? 'priority' or doc->>'description'<>'Keep' or doc->>'name'<>'Independent rename' then raise exception 'TEST_FAILED: priority undo'; end if;
 foreach value in array array['"S"'::jsonb,'"C"'::jsonb,'"W"'::jsonb,'""'::jsonb] loop
 perform public.tracker_mutate(board,'t:priority-test','task',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',array['priority'],'value',value)));
 end loop;
 foreach value in array array['"invalid"'::jsonb,'42'::jsonb,'null'::jsonb] loop
 begin
  perform public.tracker_mutate(board,'t:priority-test','task',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',array['priority'],'value',value)));
  raise exception 'TEST_FAILED: invalid priority accepted';
 exception when raise_exception then if sqlerrm<>'Invalid priority' then raise; end if; end;
 end loop;
 begin
  perform public.tracker_mutate(board,'p:priority-test','product',gen_random_uuid(),'patch','[{"path":["priority"],"value":"M"}]');
  raise exception 'TEST_FAILED: product priority accepted';
 exception when raise_exception then if sqlerrm<>'Invalid product field' then raise; end if; end;
end $$;
select 'PASS: priority values, independent fields, undo, validation and member access' as verification;
rollback;
