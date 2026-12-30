create table public.tracker_personal_tasks (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check (length(btrim(title)) between 1 and 500),
 description text not null default '',
 project text not null default '',
 due date,
 priority text not null default '' check(priority in ('','M','S','C','W')),
 status text not null default 'todo' check(status in ('todo','doing','done','archive')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 archived_at timestamptz
);
alter table public.tracker_personal_tasks enable row level security;
revoke all on public.tracker_personal_tasks from public,anon,authenticated;
grant select,delete,insert(title,description,project,due,priority,status),update(title,description,project,due,priority,status) on public.tracker_personal_tasks to authenticated;
create policy personal_owner on public.tracker_personal_tasks for all to authenticated
using (owner_id=(select auth.uid()) and exists (
 select 1 from public.tracker_members where board_id='4f3bd94f-4f60-4756-b865-c9af7ef82e6e'
 and user_id=(select auth.uid()) and member_code='sa'
));
create function public.tracker_personal_stamp() returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at=clock_timestamp();
 if new.status <> 'archive' then new.archived_at=null;
 elsif new.archived_at is null then new.archived_at=new.updated_at;
 end if;
 return new;
end $$;
revoke execute on function public.tracker_personal_stamp() from public,anon,authenticated;
create trigger personal_stamp before insert or update on public.tracker_personal_tasks
for each row execute function public.tracker_personal_stamp();
create index tracker_personal_status on public.tracker_personal_tasks(status,created_at);
create extension if not exists pg_cron;
-- Friday 21:00 UTC = Saturday 00:00 Moscow
select cron.schedule('tracker-personal-weekly','0 21 * * 5',
 $job$update public.tracker_personal_tasks set status='archive' where status='done'$job$);