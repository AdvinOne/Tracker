-- Verify storage, validation, undo and board membership without persistent test records.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
end $$;
set local role authenticated;
do $$
declare board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'; product_id text:=gen_random_uuid()::text; epic_id text:=gen_random_uuid()::text; doc jsonb; action_id uuid;
begin
 perform public.tracker_backlog_mutate(board,'p:'||product_id,'product',gen_random_uuid(),'patch','[{"path":["name"],"value":"Backlog test product"},{"path":["color"],"value":"#739653"},{"path":["position"],"value":1024}]');
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('productId'),'value',product_id))||
 '[{"path":["name"],"value":"Backlog test epic"},{"path":["priority"],"value":"M"},{"path":["effort"],"value":3},{"path":["description"],"value":"<p>Feature</p>"},{"path":["position"],"value":1024}]'::jsonb);
 select payload into doc from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id;
 if doc->>'productId' is distinct from product_id or doc->>'description' is distinct from '<p>Feature</p>' or doc->>'effort' is distinct from '3' then raise exception 'TEST_FAILED: backlog save'; end if;

 begin
   perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch','[{"path":["effort"],"value":6}]');
   raise exception 'TEST_FAILED: invalid effort accepted';
 exception when raise_exception then if sqlerrm<>'Invalid effort' then raise;end if;end;
 begin
   perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch','[{"path":["priority"],"value":"HIGH"}]');
   raise exception 'TEST_FAILED: invalid priority accepted';
 exception when raise_exception then if sqlerrm<>'Invalid priority' then raise;end if;end;
 begin
   perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch',jsonb_build_array(jsonb_build_object('path',jsonb_build_array('productId'),'value',gen_random_uuid()::text)));
   raise exception 'TEST_FAILED: unknown product accepted';
 exception when raise_exception then if sqlerrm<>'Backlog product not found' then raise;end if;end;
 begin
   perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch','[{"path":["sprintStart"],"value":"2026-12-14"}]');
   raise exception 'TEST_FAILED: sprint field accepted';
 exception when raise_exception then if sqlerrm<>'Invalid backlog field' then raise;end if;end;

 action_id=gen_random_uuid();
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',action_id,'patch','[{"path":["effort"],"value":5}]');
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',action_id,'patch','[{"path":["effort"],"value":2}]');
 if (select payload->>'effort' from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id)<>'5' then raise exception 'TEST_FAILED: duplicate operation';end if;
 perform public.tracker_backlog_undo(board,gen_random_uuid(),jsonb_build_array(jsonb_build_object(
   'id','e:'||epic_id,'kind','epic','expected_deleted',false,'checks','[{"path":["effort"],"value":5}]'::jsonb,
   'action','patch','patches','[{"path":["effort"],"value":3}]'::jsonb,'operation',gen_random_uuid())));
 if (select payload->>'effort' from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id)<>'3' then raise exception 'TEST_FAILED: effort undo';end if;
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'delete','[]');
 if not (select deleted from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id) then raise exception 'TEST_FAILED: soft delete';end if;
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'restore','[]');
 if (select deleted from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id) then raise exception 'TEST_FAILED: restore';end if;
 if exists(select 1 from public.tracker_entities where board_id=board and id in ('p:'||product_id,'e:'||epic_id))
    or exists(select 1 from public.tracker_sprint_entities where board_id=board and id in ('p:'||product_id,'e:'||epic_id)) then raise exception 'TEST_FAILED: backlog changed another mode';end if;

 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if exists(select 1 from public.tracker_backlog_entities where board_id=board) then raise exception 'TEST_FAILED: nonmember can read backlog';end if;
 begin
   perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch','[{"path":["effort"],"value":1}]');
   raise exception 'TEST_FAILED: nonmember can modify backlog';
 exception when insufficient_privilege then null;end;
end $$;
select 'PASS: independent backlog, product relation, priority and effort validation, undo and member access' as verification;
rollback;
