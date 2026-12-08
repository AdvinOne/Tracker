-- Fixed two-week cadence anchored on Monday, 2026-12-14.
-- The previously used 2026-12-07 period is moved one week forward, preserving every other field.
-- Map this one legacy value on future writes too, to safely accept pending edits from older clients.
create or replace function public.tracker_sprint_enforce_calendar()
returns trigger language plpgsql security invoker set search_path='' as $$
declare period_start date;
begin
  if new.kind<>'task' or not (new.payload ? 'sprintStart') then return new; end if;
  if jsonb_typeof(new.payload->'sprintStart') is distinct from 'string' then
    raise exception 'Invalid sprint start';
  end if;
  if new.payload->>'sprintStart'='2026-12-07' then
    new.payload=jsonb_set(new.payload,'{sprintStart}','"2026-12-14"'::jsonb);
  end if;
  period_start=(new.payload->>'sprintStart')::date;
  if to_char(period_start,'YYYY-MM-DD') is distinct from new.payload->>'sprintStart'
     or period_start not between date '0001-01-01' and date '9999-12-18'
     or (period_start-date '2026-12-14')%14<>0 then
    raise exception 'Sprint start is outside the fixed two-week calendar';
  end if;
  return new;
end $$;
revoke all on function public.tracker_sprint_enforce_calendar() from public,anon;
grant execute on function public.tracker_sprint_enforce_calendar() to authenticated;
drop trigger if exists tracker_sprint_enforce_calendar on public.tracker_sprint_entities;
create trigger tracker_sprint_enforce_calendar before insert or update on public.tracker_sprint_entities
for each row execute function public.tracker_sprint_enforce_calendar();

-- All records in the one legacy period move together, including soft-deleted records.
-- IDs, dates relative to the sprint, relationships, names, assignments and deletion flags are unchanged.
update public.tracker_sprint_entities
set payload=jsonb_set(payload,'{sprintStart}','"2026-12-14"'::jsonb),
    version=version+1,updated_at=clock_timestamp()
where kind='task' and payload->>'sprintStart'='2026-12-07';
