-- Profit in Admin (2026-12-26). Costs are private: the "settings" table can be read by anyone, so they get their own admin-only tables.
alter table public.orders add column if not exists postage_cents integer check (postage_cents between 0 and 1000000);

create table if not exists public.business_costs (
  id integer primary key default 1 check (id = 1),
  cost_per_mini_cents integer not null default 40 check (cost_per_mini_cents between 0 and 100000),
  updated_at timestamptz not null default now()
);
insert into public.business_costs (id) values (1) on conflict do nothing;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  what text not null check (char_length(what) between 1 and 120),
  amount_cents integer not null check (amount_cents between 1 and 10000000),
  created_at timestamptz not null default now()
);
create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc);

alter table public.business_costs enable row level security;
alter table public.expenses enable row level security;
revoke all on public.business_costs, public.expenses from anon, authenticated;
grant select, update on public.business_costs to authenticated;
grant select, insert, delete on public.expenses to authenticated;

create policy "admin read costs" on public.business_costs for select to authenticated using ((select private.is_admin()));
create policy "admin update costs" on public.business_costs for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin read expenses" on public.expenses for select to authenticated using ((select private.is_admin()));
create policy "admin insert expenses" on public.expenses for insert to authenticated with check ((select private.is_admin()));
create policy "admin delete expenses" on public.expenses for delete to authenticated using ((select private.is_admin()));
