-- Migration 026: foundation for the one-app plan (Plan, Money, Body, Food, Vision)
--
-- 1. Section switches per account (which sections show on Home).
-- 2. Shared goals and activity tables that every section reads and writes.
-- 3. Plan writes activity automatically: tasks completed, habits done,
--    commitments kept.
-- 4. Tighter sharing rules found in the Dec 29 security check:
--    - user_profiles: each user reads only their own row. Friend lists and
--      search already read other people's names through server routes.
--    - user_profiles: users can't change their own beta access or email.
--    - spotify_requests: the "admin" rules allowed anyone to read and edit
--      every row; the admin page now goes through a server route instead.
--
-- Safe to run more than once.

-- ── 1. Section switches ────────────────────────────────────────────────────
alter table public.user_profiles
  add column if not exists enabled_sections text[] not null default array['plan','money','body','food','vision']::text[];

-- ── 2. Shared goals ────────────────────────────────────────────────────────
create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  section       text not null check (section in ('plan','money','body','food','vision')),
  kind          text not null check (kind in ('money','fitness','habit','milestone')),
  title         text not null check (char_length(title) between 1 and 200),
  target_value  numeric check (target_value is null or target_value >= 0),
  unit          text check (unit is null or char_length(unit) <= 30),
  period        text not null default 'once' check (period in ('once','week','month','year')),
  -- which activity kinds count toward this goal, e.g. {'habit_done'}
  counts_kinds  text[] not null default '{}',
  due_date      date,
  status        text not null default 'active' check (status in ('active','done','archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists goals_user_idx on public.goals(user_id, status);
alter table public.goals enable row level security;
drop policy if exists "Users manage own goals" on public.goals;
create policy "Users manage own goals" on public.goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── 2b. Shared activity ────────────────────────────────────────────────────
create table if not exists public.activity (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  section      text not null check (section in ('plan','money','body','food','vision')),
  kind         text not null check (char_length(kind) between 1 and 40),
  amount       numeric,
  unit         text check (unit is null or char_length(unit) <= 30),
  -- the row this record came from, so it is written once and removed with it
  ref_table    text,
  ref_id       uuid,
  occurred_at  timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index if not exists activity_user_time_idx on public.activity(user_id, occurred_at desc);
create unique index if not exists activity_ref_unique on public.activity(ref_table, ref_id, kind)
  where ref_table is not null and ref_id is not null;
alter table public.activity enable row level security;
drop policy if exists "Users manage own activity" on public.activity;
create policy "Users manage own activity" on public.activity
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- updated_at on goals (reuses the helper from migration 001)
drop trigger if exists goals_updated_at on public.goals;
create trigger goals_updated_at before update on public.goals
  for each row execute procedure public.handle_updated_at();

-- ── 3. Plan writes activity ────────────────────────────────────────────────
create or replace function public.record_plan_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'tasks' then
    if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
      insert into public.activity (user_id, section, kind, ref_table, ref_id, occurred_at)
      values (new.user_id, 'plan', 'task_done', 'tasks', new.id, coalesce(new.completed_at, now()))
      on conflict do nothing;
    elsif tg_op = 'UPDATE' and old.status = 'completed' and new.status <> 'completed' then
      delete from public.activity where ref_table = 'tasks' and ref_id = new.id and kind = 'task_done';
    end if;
  elsif tg_table_name = 'commitments' then
    if new.status in ('done','partial') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
      delete from public.activity where ref_table = 'commitments' and ref_id = new.id;
      insert into public.activity (user_id, section, kind, amount, ref_table, ref_id, occurred_at)
      values (new.user_id, 'plan', 'commitment_kept', case when new.status = 'done' then 1 else 0.5 end,
              'commitments', new.id, coalesce(new.checked_in_at, now()))
      on conflict do nothing;
    elsif tg_op = 'UPDATE' and new.status not in ('done','partial') then
      delete from public.activity where ref_table = 'commitments' and ref_id = new.id;
    end if;
  elsif tg_table_name = 'habit_completions' then
    insert into public.activity (user_id, section, kind, ref_table, ref_id, occurred_at)
    values (new.user_id, 'plan', 'habit_done', 'habit_completions', new.id, now())
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.remove_plan_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.activity where ref_table = tg_table_name and ref_id = old.id;
  return old;
end;
$$;

drop trigger if exists tasks_activity on public.tasks;
create trigger tasks_activity after insert or update of status on public.tasks
  for each row execute function public.record_plan_activity();
drop trigger if exists tasks_activity_delete on public.tasks;
create trigger tasks_activity_delete after delete on public.tasks
  for each row execute function public.remove_plan_activity();

drop trigger if exists commitments_activity on public.commitments;
create trigger commitments_activity after insert or update of status on public.commitments
  for each row execute function public.record_plan_activity();
drop trigger if exists commitments_activity_delete on public.commitments;
create trigger commitments_activity_delete after delete on public.commitments
  for each row execute function public.remove_plan_activity();

drop trigger if exists habit_completions_activity on public.habit_completions;
create trigger habit_completions_activity after insert on public.habit_completions
  for each row execute function public.record_plan_activity();
drop trigger if exists habit_completions_activity_delete on public.habit_completions;
create trigger habit_completions_activity_delete after delete on public.habit_completions
  for each row execute function public.remove_plan_activity();

revoke execute on function public.record_plan_activity() from public, anon, authenticated;
revoke execute on function public.remove_plan_activity() from public, anon, authenticated;

-- ── 4. Tighter sharing rules ───────────────────────────────────────────────
drop policy if exists "Authenticated users can view any profile" on public.user_profiles;
drop policy if exists "Users can view own profile" on public.user_profiles;
create policy "Users can view own profile" on public.user_profiles
  for select using (auth.uid() = id);

-- Beta access and the profile email decide who gets the paid AI features,
-- so only the server (service role) may change them.
create or replace function public.guard_profile_columns()
returns trigger language plpgsql set search_path = public as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claims', true)::json->>'role', '');
begin
  if jwt_role in ('anon', 'authenticated') then
    if new.beta_access is distinct from old.beta_access
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'These profile fields can only be changed by Drivn itself'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists user_profiles_guard on public.user_profiles;
create trigger user_profiles_guard before update on public.user_profiles
  for each row execute function public.guard_profile_columns();

drop policy if exists "Admin can read all requests" on public.spotify_requests;
drop policy if exists "Admin can update all requests" on public.spotify_requests;
