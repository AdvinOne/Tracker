-- Storage metadata fixtures only; no object bytes are created. All changes roll back.
begin;
insert into storage.objects(bucket_id,name) values('tracker-images','00000000-0000-0000-0000-000000000000/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.webp');
select set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa'),true);
set local role authenticated;
do $$
begin
 insert into storage.objects(bucket_id,name) values('tracker-images','4f3bd94f-4f60-4756-b865-c9af7ef82e6e/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.webp');
 if not exists(select 1 from storage.objects where bucket_id='tracker-images' and name='4f3bd94f-4f60-4756-b865-c9af7ef82e6e/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.webp') then raise exception 'TEST_FAILED: member read'; end if;
 if exists(select 1 from storage.objects where bucket_id='tracker-images' and name like '00000000%') then raise exception 'TEST_FAILED: cross-board read'; end if;
 begin
  insert into storage.objects(bucket_id,name) values('tracker-images','00000000-0000-0000-0000-000000000000/aaaaaaaa-bbbb-cccc-dddd-ffffffffffff.webp');
  raise exception 'TEST_FAILED: cross-board insert';
 exception when insufficient_privilege then null;end;
 begin
  insert into storage.objects(bucket_id,name) values('tracker-images','4f3bd94f-4f60-4756-b865-c9af7ef82e6e/../bad.svg');
  raise exception 'TEST_FAILED: malformed image path';
 exception when insufficient_privilege then null;end;
 if exists(select 1 from storage.buckets where id='tracker-images' and public) then raise exception 'TEST_FAILED: public bucket'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000000',true);
do $$ begin
 if exists(select 1 from storage.objects where bucket_id='tracker-images') then raise exception 'TEST_FAILED: non-member read'; end if;
 begin
  insert into storage.objects(bucket_id,name) values('tracker-images','4f3bd94f-4f60-4756-b865-c9af7ef82e6e/ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee.webp');
  raise exception 'TEST_FAILED: non-member insert';
 exception when insufficient_privilege then null;end;
end $$;
set local role anon;
do $$ begin
 if exists(select 1 from storage.objects where bucket_id='tracker-images') then raise exception 'TEST_FAILED: anonymous read'; end if;
end $$;
select 'PASS: member upload/read, board isolation, malformed paths, anonymous/non-member rejection' as verification;
rollback;
