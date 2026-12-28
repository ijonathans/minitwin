-- New Gallery post type: Instagram Story (2026-12-28).
alter table public.community_posts drop constraint community_posts_kind_check;
alter table public.community_posts add constraint community_posts_kind_check
  check (kind in ('instagram', 'instagram_story', 'review', 'custom_order'));
