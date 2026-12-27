-- Abandoned checkouts keep the country and discount code, so the reminder email shows the right total (2026-12-26).
alter table public.checkout_drafts
  add column if not exists country text check (country ~ '^[A-Z]{2}$'),
  add column if not exists discount_code text check (char_length(discount_code) <= 20);
