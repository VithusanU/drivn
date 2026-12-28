-- Migration 025: daily Plan loop — commitments and evening check-ins.
--
-- commitments: "I will X by <day>". Checked in at the end of that day as
-- done / partial / missed, with an optional reason. Dates are the user's
-- LOCAL calendar date (YYYY-MM-DD), matching habit_completions.completed_date.
--
-- daily_checkins: one row per user per local day. Energy, focus and
-- motivation on a 1–5 scale, plus an optional note.

create table if not exists public.commitments (
  id            uuid default gen_random_uuid() primary key,
  user_id       uuid references auth.users(id) on delete cascade not null,
  title         text not null check (char_length(title) between 1 and 200),
  due_date      date not null,
  status        text not null default 'open'
                check (status in ('open', 'done', 'partial', 'missed')),
  reason        text check (reason is null or char_length(reason) <= 300),
  checked_in_at timestamptz,
  created_at    timestamptz default now() not null,
  updated_at    timestamptz default now() not null
);

alter table public.commitments enable row level security;
drop policy if exists "Users can CRUD own commitments" on public.commitments;
create policy "Users can CRUD own commitments" on public.commitments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists commitments_user_due_idx
  on public.commitments(user_id, due_date);

drop trigger if exists commitments_updated_at on public.commitments;
create trigger commitments_updated_at before update on public.commitments
  for each row execute procedure public.handle_updated_at();

create table if not exists public.daily_checkins (
  id            uuid default gen_random_uuid() primary key,
  user_id       uuid references auth.users(id) on delete cascade not null,
  checkin_date  date not null,
  energy        smallint not null check (energy between 1 and 5),
  focus         smallint not null check (focus between 1 and 5),
  motivation    smallint not null check (motivation between 1 and 5),
  note          text check (note is null or char_length(note) <= 500),
  created_at    timestamptz default now() not null,
  updated_at    timestamptz default now() not null,
  unique(user_id, checkin_date)
);

alter table public.daily_checkins enable row level security;
drop policy if exists "Users can CRUD own check-ins" on public.daily_checkins;
create policy "Users can CRUD own check-ins" on public.daily_checkins
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists daily_checkins_updated_at on public.daily_checkins;
create trigger daily_checkins_updated_at before update on public.daily_checkins
  for each row execute procedure public.handle_updated_at();
