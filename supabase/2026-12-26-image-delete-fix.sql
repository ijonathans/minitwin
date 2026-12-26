-- Storage deletes only work on files the user can also read (2026-12-26). Without these, photos removed in Admin stayed in storage.
create policy "admin read community images" on storage.objects for select to authenticated
  using (bucket_id = 'community-images' and (select private.is_admin()));
create policy "admin read product images" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (select private.is_admin()));
