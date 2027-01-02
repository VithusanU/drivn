-- Migration 028: bills
--
-- Money that has to go out on a set day (rent, phone, insurance, a card
-- payment). Each bill keeps its next due date; marking it paid logs the
-- payment as a purchase and moves the due date on by its repeat. A daily
-- job sends a reminder a few days before, on the day, and once the day
-- after if it still isn't paid. Private to its owner, like the rest of
-- Money. Safe to run more than once.

create table if not exists public.bills (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 80),
  amount             numeric not null check (amount > 0 and amount < 1000000),
  category_id        uuid references public.money_categories(id) on delete set null,
  due_date           date not null,
  due_day            smallint check (due_day is null or due_day between 1 and 31),
  repeat             text not null default 'monthly'
                     check (repeat in ('once','weekly','biweekly','monthly','quarterly','yearly')),
  remind_days_before smallint not null default 3 check (remind_days_before between 0 and 14),
  autopay            boolean not null default false,
  active             boolean not null default true,
  last_paid_on       date,
  last_reminded_on   date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists bills_user_due_idx on public.bills(user_id, due_date) where active;

alter table public.bills enable row level security;
drop policy if exists "Users manage own bills" on public.bills;
create policy "Users manage own bills" on public.bills for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- The payment a bill was paid with.
alter table public.transactions add column if not exists bill_id uuid references public.bills(id) on delete set null;

-- The user's time zone, so "due today" means their today.
alter table public.money_settings add column if not exists timezone text
  check (timezone is null or char_length(timezone) <= 64);

-- A category, statement or bill can only point at the same user's rows.
-- The transaction-only checks sit inside their own IF, so the function
-- never reads a column that bills or merchant_rules don't have.
create or replace function public.check_money_owner()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.money_categories c where c.id = new.category_id and c.user_id = new.user_id
  ) then
    raise exception 'Unknown category' using errcode = '23503';
  end if;
  if tg_table_name = 'transactions' then
    if new.statement_import_id is not null and not exists (
      select 1 from public.statement_imports s where s.id = new.statement_import_id and s.user_id = new.user_id
    ) then
      raise exception 'Unknown statement' using errcode = '23503';
    end if;
    if new.bill_id is not null and not exists (
      select 1 from public.bills b where b.id = new.bill_id and b.user_id = new.user_id
    ) then
      raise exception 'Unknown bill' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists bills_owner on public.bills;
create trigger bills_owner before insert or update on public.bills
  for each row execute function public.check_money_owner();
drop trigger if exists bills_updated_at on public.bills;
create trigger bills_updated_at before update on public.bills
  for each row execute procedure public.handle_updated_at();
