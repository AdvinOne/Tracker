-- Roll back all generated fixture records; never change existing planning data.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; product_key text:='test-product-'||gen_random_uuid()::text; epic_key text:='test-epic';
 task_id text:='t:group-info-test-'||gen_random_uuid()::text;
 epic_id text:='e:['||to_json(product_key)::text||','||to_json(epic_key)::text||']';
 product_id text:='p:'||product_key; task_before jsonb; task_after jsonb; doc jsonb; operation uuid;
begin
 perform public.tracker_sprint_mutate(board,task_id,'task',gen_random_uuid(),'patch',jsonb_build_array(
 jsonb_build_object('path',array['name'],'value','Story'),
 jsonb_build_object('path',array['product'],'value',product_key),
 jsonb_build_object('path',array['epic'],'value',epic_key),
 jsonb_build_object('path',array['sprintStart'],'value','2026-12-07')));
 select payload into task_before from public.tracker_sprint_entities where board_id=board and id=task_id;
 perform public.tracker_sprint_mutate(board,product_id,'product',gen_random_uuid(),'patch','[{"path":["description"],"value":"Product text"},{"path":["name"],"value":"Renamed product"}]');
 perform public.tracker_sprint_mutate(board,epic_id,'epic',gen_random_uuid(),'patch','[{"path":["description"],"value":"Epic description"},{"path":["result"],"value":"Epic result"}]');
 perform public.tracker_sprint_mutate(board,epic_id,'epic',gen_random_uuid(),'patch','[{"path":["name"],"value":"Renamed epic"}]');
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=epic_id;
 if doc->>'name'<>'Renamed epic' or doc->>'description'<>'Epic description' or doc->>'result'<>'Epic result' then raise exception 'TEST_FAILED: epic details'; end if;
 select payload into task_after from public.tracker_sprint_entities where board_id=board and id=task_id;
 if task_before is distinct from task_after then raise exception 'TEST_FAILED: rename modified story'; end if;
 perform public.tracker_sprint_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object('id',epic_id,'kind','epic','expected_deleted',false,'checks','[{"path":["name"],"value":"Renamed epic"}]'::jsonb,'action','patch','patches','[{"path":["name"],"remove":true}]'::jsonb,'operation',gen_random_uuid())));
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=epic_id;
 if doc ? 'name' or doc->>'description'<>'Epic description' then raise exception 'TEST_FAILED: epic name undo'; end if;
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=product_id;
 if doc->>'name'<>'Renamed product' or doc->>'description'<>'Product text' then raise exception 'TEST_FAILED: product details'; end if;
 begin
  perform public.tracker_sprint_mutate(board,epic_id,'epic',gen_random_uuid(),'patch','[{"path":["name"],"value":""}]');
  raise exception 'TEST_FAILED: blank epic name accepted';
 exception when raise_exception then if sqlerrm<>'Invalid group name' then raise; end if; end;
 if exists(select 1 from public.tracker_entities where board_id=board and id in (task_id,epic_id,product_id)) then raise exception 'TEST_FAILED: season changed'; end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if exists(select 1 from public.tracker_sprint_entities where board_id=board and id=epic_id) then raise exception 'TEST_FAILED: epic is readable by nonmember'; end if;
 begin
  perform public.tracker_sprint_mutate(board,epic_id,'epic',gen_random_uuid(),'patch','[{"path":["name"],"value":"Unauthorized"}]');
  raise exception 'TEST_FAILED: nonmember rename';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: stable group identities, separate metadata, undo, validation and membership' as verification;
rollback;
