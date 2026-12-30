begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code='sa' limit 1),true) is not null;
set local role authenticated;
insert into public.tracker_personal_tasks(title,status) values ('__test_private_984','done');
reset role;
update public.tracker_personal_tasks set status='archive' where title='__test_private_984' and status='done';
set local role authenticated;
do $$ declare dummy timestamptz; begin
if not exists(select from public.tracker_personal_tasks where title='__test_private_984' and archived_at is not null) then raise exception 'archive failed'; end if;
update public.tracker_personal_tasks set status='todo' where title='__test_private_984' returning archived_at into strict dummy; if dummy is not null then raise exception 'restore failed'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from public.tracker_members where member_code<>'sa' limit 1),true) is not null;
set local role authenticated;
do $$ begin
if auth.uid() is null or exists(select from public.tracker_personal_tasks) then raise exception 'privacy failed'; end if;
begin
insert into public.tracker_personal_tasks(title) values ('unauthorized');
raise exception 'write permitted';
exception when insufficient_privilege then null;
end;
end $$;
reset role;
select schedule,active,current_setting('cron.timezone',true) tz from cron.job where jobname='tracker-personal-weekly';
rollback;
