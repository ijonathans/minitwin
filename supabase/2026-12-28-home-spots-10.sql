-- Home "Meet the twins": up to 10 spots instead of 4 (2026-12-28).
alter table public.community_posts drop constraint community_posts_featured_slot_check;
alter table public.community_posts add constraint community_posts_featured_slot_check check (featured_slot between 1 and 10);
