-- Gallery videos (2026-12-26): one optional MP4 per post, uploaded in Admin → Reviews & Instagram.
-- Only adds things: existing posts, photos and rules don't change.
alter table public.community_posts add column if not exists video_url text
  check (video_url is null or (video_url like 'https://%' and length(video_url) <= 500));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-videos', 'community-videos', true, 52428800, array['video/mp4'])
on conflict (id) do nothing;

-- Anyone can watch (public bucket); only admins can add, change or delete. Same rules as community-images.
create policy "admin upload community videos" on storage.objects for insert to authenticated
  with check (bucket_id = 'community-videos' and (select private.is_admin()));
create policy "admin update community videos" on storage.objects for update to authenticated
  using (bucket_id = 'community-videos' and (select private.is_admin()));
create policy "admin delete community videos" on storage.objects for delete to authenticated
  using (bucket_id = 'community-videos' and (select private.is_admin()));
-- Storage deletes only work on files the user can also read, so admins need this too.
create policy "admin read community videos" on storage.objects for select to authenticated
  using (bucket_id = 'community-videos' and (select private.is_admin()));
