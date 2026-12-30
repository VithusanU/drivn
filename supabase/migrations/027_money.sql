-- Migration 027: Money v1
--
-- Purchases land as you pay (Apple Pay through an iPhone Shortcut), with
-- quick adds for everything else. A monthly statement (CSV) is matched line
-- by line against what was already logged. Spending is checked against a
-- monthly budget per category and the month's income.
--
-- Money data is opt-in: nothing is stored until the user turns Money on,
-- which records money_settings.consent_at. Every table is private to its
-- owner. Safe to run more than once.

create table if not exists public.money_settings (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  consent_at       timestamptz,
  currency         text not null default 'CAD' check (currency in ('CAD','USD')),
  monthly_income   numeric check (monthly_income is null or monthly_income >= 0),
  -- sha-256 of the Apple Pay capture key; the key itself is shown once
  capture_key_hash text unique,
  capture_key_hint text check (capture_key_hint is null or char_length(capture_key_hint) <= 8),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.money_categories (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 40),
  monthly_budget  numeric check (monthly_budget is null or monthly_budget >= 0),
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.statement_imports (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  file_name     text check (file_name is null or char_length(file_name) <= 200),
  period_start  date not null,
  period_end    date not null,
  lines_total   integer not null default 0,
  lines_matched integer not null default 0,
  lines_added   integer not null default 0,
  created_at    timestamptz not null default now()
);

create table if not exists public.transactions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  occurred_on   date not null,
  amount        numeric not null check (amount > 0 and amount < 1000000),
  kind          text not null default 'spend' check (kind in ('spend','refund','income')),
  merchant      text not null check (char_length(merchant) between 1 and 120),
  category_id   uuid references public.money_categories(id) on delete set null,
  source        text not null check (source in ('apple_pay','manual','statement')),
  note          text check (note is null or char_length(note) <= 300),
  -- set once a statement line confirms this purchase
  statement_import_id uuid references public.statement_imports(id) on delete set null,
  matched_at    timestamptz,
  -- a purchase logged during the month that its statement didn't list
  flagged       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists transactions_user_date_idx on public.transactions(user_id, occurred_on desc);

-- Merchant → category choices the user made, so the next purchase from the
-- same place is sorted the same way.
create table if not exists public.merchant_rules (
  user_id     uuid not null references auth.users(id) on delete cascade,
  merchant_key text not null check (char_length(merchant_key) between 1 and 120),
  category_id uuid not null references public.money_categories(id) on delete cascade,
  updated_at  timestamptz not null default now(),
  primary key (user_id, merchant_key)
);

do $$
declare t text;
begin
  foreach t in array array['money_settings','money_categories','statement_imports','transactions','merchant_rules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Users manage own %s" on public.%I', t, t);
    execute format('create policy "Users manage own %s" on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id)', t, t);
  end loop;
end $$;

-- A category or import can only point at the same user's rows.
create or replace function public.check_money_owner()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.money_categories c where c.id = new.category_id and c.user_id = new.user_id
  ) then
    raise exception 'Unknown category' using errcode = '23503';
  end if;
  if tg_table_name = 'transactions' and new.statement_import_id is not null and not exists (
    select 1 from public.statement_imports s where s.id = new.statement_import_id and s.user_id = new.user_id
  ) then
    raise exception 'Unknown statement' using errcode = '23503';
  end if;
  return new;
end;
$$;
drop trigger if exists transactions_owner on public.transactions;
create trigger transactions_owner before insert or update on public.transactions
  for each row execute function public.check_money_owner();
drop trigger if exists merchant_rules_owner on public.merchant_rules;
create trigger merchant_rules_owner before insert or update on public.merchant_rules
  for each row execute function public.check_money_owner();

drop trigger if exists money_settings_updated_at on public.money_settings;
create trigger money_settings_updated_at before update on public.money_settings
  for each row execute procedure public.handle_updated_at();
drop trigger if exists money_categories_updated_at on public.money_categories;
create trigger money_categories_updated_at before update on public.money_categories
  for each row execute procedure public.handle_updated_at();
drop trigger if exists transactions_updated_at on public.transactions;
create trigger transactions_updated_at before update on public.transactions
  for each row execute procedure public.handle_updated_at();

-- Each purchase is also a shared activity record (no merchant, just the
-- amount), so other sections and Home can read spending.
create or replace function public.record_money_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.activity where ref_table = 'transactions' and ref_id = old.id;
    return old;
  end if;
  delete from public.activity where ref_table = 'transactions' and ref_id = new.id;
  insert into public.activity (user_id, section, kind, amount, unit, ref_table, ref_id, occurred_at)
  values (new.user_id, 'money', case new.kind when 'spend' then 'purchase' else new.kind end,
          new.amount, null, 'transactions', new.id, new.occurred_on::timestamptz)
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.record_money_activity() from public, anon, authenticated;
drop trigger if exists transactions_activity on public.transactions;
create trigger transactions_activity after insert or update of amount, kind, occurred_on or delete on public.transactions
  for each row execute function public.record_money_activity();
