-- Customer referrals (2026-12-29). Admin → Discounts → Referrals.
-- A customer gets their own code; every paid order with it counts toward a free twin (their own orders too, without the % off).
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 5 and 254 and email = lower(btrim(email))),
  target integer not null default 5 check (target between 1 and 100), -- paid orders needed for one free twin
  active boolean not null default true,
  note text check (char_length(note) <= 300),
  code_email_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists referrals_email_key on public.referrals (email);

-- Two new kinds of code: "referral" (the customer's code, any number of uses) and "free_twin" (the reward: one twin free, one use).
alter table public.discount_codes add column if not exists referral_id uuid references public.referrals(id) on delete cascade;
alter table public.discount_codes add column if not exists reward_orders integer check (reward_orders between 1 and 100); -- free_twin: how many orders it was given for
alter table public.discount_codes add column if not exists emailed_at timestamptz;
alter table public.discount_codes drop constraint if exists discount_codes_kind_check;
alter table public.discount_codes add constraint discount_codes_kind_check check (kind in ('thank_you', 'promo', 'affiliate', 'referral', 'free_twin'));
alter table public.discount_codes add constraint discount_codes_referral_check check ((kind in ('referral', 'free_twin')) = (referral_id is not null) and (kind <> 'free_twin' or reward_orders is not null));
create unique index if not exists discount_codes_one_referral_code on public.discount_codes (referral_id) where kind = 'referral';
create index if not exists discount_codes_referral_idx on public.discount_codes (referral_id) where referral_id is not null;

-- Which referral an order counts for. No foreign key on purpose (same as affiliate_id), so renaming or removing a code never touches orders.
alter table public.orders add column if not exists referral_id uuid;
create index if not exists orders_referral_idx on public.orders (referral_id) where referral_id is not null;

alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;
grant select, insert, update, delete on public.referrals to authenticated;
create policy "admin read referrals" on public.referrals for select to authenticated using ((select private.is_admin()));
create policy "admin insert referrals" on public.referrals for insert to authenticated with check ((select private.is_admin()));
create policy "admin update referrals" on public.referrals for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin delete referrals" on public.referrals for delete to authenticated using ((select private.is_admin()));
