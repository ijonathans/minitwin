-- MINI TWIN store: database schema as applied to Supabase project "minitwin" (txlqioqdekesxbgqdosp) on 2026-11-22.
-- Reference copy. Already applied; don't re-run against the same project.

-- ===== Admins =====
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "admins read self" on public.admins for select to authenticated using (user_id = (select auth.uid()));

create schema if not exists private;
grant usage on schema private to anon, authenticated;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end; $$;

-- To make someone an admin (after creating their user in Authentication > Users):
--   insert into public.admins (user_id) select id from auth.users where email = 'admin@ignatiusjonathan.com';

-- ===== Catalog =====
create table public.products (
  id text primary key, brand text not null, name text not null,
  price_cents integer not null check (price_cents >= 0), img text,
  featured boolean not null default false, active boolean not null default true,
  requires_photo boolean not null default false, note text, sort integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.product_options (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('strings','grip','finish')), label text not null,
  extra_cents integer not null default 0 check (extra_cents >= 0), sort integer not null default 0,
  active boolean not null default true, unique (kind, label)
);
create table public.settings (
  id integer primary key default 1 check (id = 1),
  shipping_flat_cents integer not null default 500, free_shipping_over_cents integer not null default 6000,
  updated_at timestamptz not null default now()
);
-- RLS: everyone reads active products/options + settings; only admins write.

-- ===== Orders =====
create type public.order_status as enum ('pending_payment','paid','printing','shipped','cancelled','refunded');
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number integer not null unique,            -- shown as MT-1001, MT-1002...
  status public.order_status not null default 'pending_payment',
  email text, customer_name text, phone text, shipping_address jsonb, notes text,
  subtotal_cents integer, shipping_cents integer, total_cents integer, currency text default 'usd',
  stripe_session_id text unique, stripe_payment_intent text, tracking_number text, admin_notes text,
  paid_at timestamptz, shipped_at timestamptz, created_at timestamptz, updated_at timestamptz
);
create table public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  product_name text not null, strings text, grip text, finish text,
  unit_price_cents integer not null, qty integer not null check (qty between 1 and 20), photo_path text
);
-- RLS: no guest access at all. Admins read/update. The create-checkout Edge Function writes with the service role.

-- ===== Storage =====
-- racquet-photos  (private, 10 MB, images): guests upload via one-time signed URL; only admins can view.
-- product-images  (public, 5 MB, images):   admins upload product photos from /admin/products.html.
