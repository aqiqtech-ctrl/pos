-- =====================================================================
--  Aqiq Tech POS  —  06_images.sql
--  Storage for product photos. Run once in the SQL Editor, after 05.
--  Anyone can view a photo by its link (the cashier and e-menu need this);
--  only an active owner/manager can upload, and only to their own business folder.
--  Files are stored as  product-images/<business_id>/<random>.jpg
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_images_insert on storage.objects;
create policy product_images_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.businesses b
      where b.id::text = (storage.foldername(objects.name))[1]
        and public.is_member(b.id, array['owner','manager'])
    )
  );
