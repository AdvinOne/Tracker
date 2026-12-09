-- Verify canonical catalog names, references, independent dates and archive behavior.
begin;
do $$ begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa' limit 1),true);
end $$;
set local role authenticated;
do $$
declare
 board uuid:='4f3bd94f-4f60-4756-b865-c9af7ef82e6e';
 product_id text:=gen_random_uuid()::text;
 epic_id text:=gen_random_uuid()::text;
 season_id text:='t:catalog-season-'||gen_random_uuid()::text;
 sprint_id text:='t:catalog-sprint-'||gen_random_uuid()::text;
 doc jsonb;
begin
 perform public.tracker_backlog_mutate(board,'p:'||product_id,'product',gen_random_uuid(),'patch',
 '[{"path":["name"],"value":"Test product"},{"path":["color"],"value":"#739653"},{"path":["position"],"value":0},{"path":["description"],"value":"Product text"}]');
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('productId'),'value',product_id))||
 '[{"path":["name"],"value":"Test epic"},{"path":["position"],"value":0},{"path":["priority"],"value":"S"},{"path":["effort"],"value":3},{"path":["description"],"value":"Shared description"},{"path":["result"],"value":"Shared result"}]');
 perform public.tracker_mutate(board,season_id,'task',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('catalogEpicId'),'value',epic_id))||
 '[{"path":["name"],"value":"Legacy season name"},{"path":["product"],"value":"Legacy product"},{"path":["start"],"value":2},{"path":["end"],"value":4},{"path":["timeframeLocked"],"value":true}]');
 perform public.tracker_sprint_mutate(board,sprint_id,'task',gen_random_uuid(),'patch',
 jsonb_build_array(jsonb_build_object('path',jsonb_build_array('catalogEpicId'),'value',epic_id))||
 '[{"path":["name"],"value":"Story"},{"path":["product"],"value":"Legacy product"},{"path":["epic"],"value":"Legacy epic"},{"path":["sprintStart"],"value":"2026-12-14"},{"path":["start"],"value":0},{"path":["end"],"value":4},{"path":["storyType"],"value":"discovery"}]');
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'patch',
 '[{"path":["name"],"value":"Renamed epic"},{"path":["description"],"value":"New description"}]');
 select payload into doc from public.tracker_entities where board_id=board and id=season_id;
 if doc->>'catalogEpicId' is distinct from epic_id or doc->>'start'<>'2' or doc->>'end'<>'4' or doc->'timeframeLocked' is distinct from 'true'::jsonb then raise exception 'TEST_FAILED: season link or dates'; end if;
 select payload into doc from public.tracker_sprint_entities where board_id=board and id=sprint_id;
 if doc->>'catalogEpicId' is distinct from epic_id or doc->>'start'<>'0' or doc->>'end'<>'4' or doc->>'storyType'<>'discovery' then raise exception 'TEST_FAILED: sprint link or data'; end if;
 select payload into doc from public.tracker_backlog_entities where board_id=board and id='e:'||epic_id;
 if doc->>'name'<>'Renamed epic' or doc->>'description'<>'New description' or doc->>'result'<>'Shared result' or doc->>'priority'<>'S' then raise exception 'TEST_FAILED: catalog edits'; end if;
 begin
   perform public.tracker_mutate(board,season_id,'task',gen_random_uuid(),'patch','[{"path":["catalogEpicId"],"value":"invalid"}]');
   raise exception 'TEST_FAILED: allowed invalid link';
 exception when raise_exception then if sqlerrm<>'Invalid catalog epic' then raise; end if; end;
 perform public.tracker_backlog_mutate(board,'e:'||epic_id,'epic',gen_random_uuid(),'delete','[]');
 if not exists(select 1 from public.tracker_entities where board_id=board and id=season_id and not deleted)
 or not exists(select 1 from public.tracker_sprint_entities where board_id=board and id=sprint_id and not deleted)
 then raise exception 'TEST_FAILED: archive removed plans'; end if;
end $$;
select 'PASS: shared catalog link, shared text and names, archive, independent schedules and validation' as verification;
rollback;
