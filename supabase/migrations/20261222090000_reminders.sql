-- Reminder emails (22 Dec 2026).
--
-- 1. "Remind me in an hour" on Today: the learner asks, the send-nudges job (every 15 minutes)
--    emails them once, with a link back to that day's lesson.
-- 2. Nudge tracker reminders: a tracker can carry a reminder hour (nudge_trackers.reminder_hour,
--    already synced); at that hour in the learner's own time zone the job emails one list of the
--    trackers they haven't logged yet today. That needs a second email of one kind on the same
--    day, so email_events gets an hour slot.

-- email_events: one email per (learner, kind, day, slot) ----------------------------------

alter table public.email_events drop constraint email_events_kind_check;
alter table public.email_events
  add constraint email_events_kind_check check (kind in ('daily-nudge', 'weekly-review', 'tracker-reminder'));

-- The local hour a tracker reminder went out for; 0 for the once-a-day kinds.
alter table public.email_events add column slot smallint not null default 0 check (slot between 0 and 23);
alter table public.email_events drop constraint email_events_user_id_kind_sent_on_key;
alter table public.email_events add constraint email_events_once unique (user_id, kind, sent_on, slot);

-- One-off reminders --------------------------------------------------------------------

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- The day the learner wants to come back to.
  course_slug text not null check (course_slug ~ '^[a-z0-9-]{1,40}$'),
  week smallint not null check (week between 1 and 99),
  day smallint not null check (day between 1 and 7),
  -- Set by the database (trigger below), never by the app: one hour after asking.
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  -- Filled in by the job when it takes the reminder, with what happened to it.
  done_at timestamptz,
  outcome text check (outcome in ('sent', 'skipped', 'expired')),
  resend_id text,
  constraint reminder_outcome_when_done check ((done_at is null) = (outcome is null))
);

-- One waiting reminder per learner (asking twice doesn't send two emails).
create unique index reminders_one_waiting on public.reminders (user_id) where done_at is null;
-- What the job reads every run.
create index reminders_due_idx on public.reminders (due_at) where done_at is null;

-- On every new reminder: the database sets the times, retires a reminder the job never took
-- (so a job that was down can't block the button forever), and caps reminders at 6 a day.
-- SECURITY DEFINER because learners can't update reminders themselves; it touches only the
-- asking learner's rows, and the insert policy below still checks that the learner is that learner.
create function public.prepare_reminder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.due_at := now() + interval '1 hour';
  new.created_at := now();
  new.done_at := null;
  new.outcome := null;
  new.resend_id := null;
  update public.reminders set done_at = now(), outcome = 'expired'
    where user_id = new.user_id and done_at is null and due_at < now() - interval '1 hour';
  if (select count(*) from public.reminders where user_id = new.user_id and created_at > now() - interval '1 day') >= 6 then
    raise exception 'too many reminders today (6 at most)';
  end if;
  return new;
end;
$$;

revoke execute on function public.prepare_reminder() from public, anon, authenticated;

create trigger reminders_prepare
  before insert on public.reminders
  for each row execute function public.prepare_reminder();

alter table public.reminders enable row level security;

-- A learner sees, asks for and cancels their own; only the job (service role) marks them done.
-- Admins get no read policy: like the logs, these are the learner's own business.
create policy "read own" on public.reminders
  for select to authenticated using (user_id = (select auth.uid()));
create policy "ask for own" on public.reminders
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "cancel own waiting" on public.reminders
  for delete to authenticated using (user_id = (select auth.uid()) and done_at is null);

revoke all on public.reminders from anon;
revoke update on public.reminders from authenticated;
-- Learners choose only which day; the rest is the database's and the job's.
revoke insert on public.reminders from authenticated;
grant insert (course_slug, week, day) on public.reminders to authenticated;
