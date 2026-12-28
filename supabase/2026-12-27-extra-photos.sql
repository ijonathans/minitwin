-- Up to 5 customer photos per racquet (2026-12-27): the first stays in photo_path, the rest go here.
alter table public.order_items
  add column if not exists extra_photos text[] not null default '{}' check (cardinality(extra_photos) <= 4);
