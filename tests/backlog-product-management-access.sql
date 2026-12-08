-- Verify the deletion scope and restoration, without altering real backlog data.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; product_id text:=gen_random_uuid()::text; epic_id text:=gen_random_uuid()::text; before_doc jsonb; doc jsonb;
begin
 perform public.tracker_backlog_mutate(board,'p:'||product_id,'product',gen_random_uuid(),'patch','[{"path":["name"],"value":"Product verification"},{"path":["color"],"value":"#739653"},{"path":["position"],"value":1024}]');
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('productId'),'value',product_id))||
 '[{"path":["name"],"value":"Epic verification"},{"path":["priority"],"value":"M"},{"path":["effort"],"value":4},{"path":["description"],"value":"<p>Keep me</p>"},{"path":["position"],"value":1024}]'::jsonb);
 select payload into before_doc from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id;
 perform public.tracker_backlog_mutate(board,'p:'||product_id,'product',gen_random_uuid(),'patch','[{"path":["name"],"value":"Renamed product"}]');
 if (select payload->>'name' from public.tracker_backlog_entities where board_id=board and id='p:'||product_id)<>'Renamed product' then raise exception 'TEST_FAILED: rename'; end if;
 select payload into doc from public.tracker_backlog_entities where board_id=board and id='p:'||product_id;
 begin
   perform public.tracker_backlog_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
     'id','p:'||product_id,'kind','product','expected_deleted',false,'expected_payload',doc,'checks','[]'::jsonb,
     'action','delete','patches','[]'::jsonb,'operation',gen_random_uuid())));
   raise exception 'TEST_FAILED: undo creation hid a collaborator epic';
 exception when raise_exception then if sqlerrm<>'UNDO_CONFLICT' then raise;end if;end;
 perform public.tracker_backlog_mutate(board,'p:'||product_id,'product',gen_random_uuid(),'delete','[]');
 if not (select deleted from public.tracker_backlog_entities where board_id=board and id='p:'||product_id) then raise exception 'TEST_FAILED: product deletion';end if;
 if (select deleted from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id) then raise exception 'TEST_FAILED: child deletion';end if;
 perform public.tracker_backlog_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
   'id','p:'||product_id,'kind','product','expected_deleted',true,'expected_payload',doc,'checks','[]'::jsonb,
   'action','restore','patches','[]'::jsonb,'operation',gen_random_uuid())));
 if (select deleted from public.tracker_backlog_entities where board_id=board and id='p:'||product_id) then raise exception 'TEST_FAILED: undo product';end if;
 select payload into doc from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id;
 if doc is distinct from before_doc then raise exception 'TEST_FAILED: child fields changed';end if;
end $$;
select 'PASS: rename, soft-delete product with epics, restore and concurrent undo guard' as verification;
rollback;
