-- Private, immutable images shared only by members of the board named in the path.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('tracker-images','tracker-images',false,5242880,array['image/webp','image/png'])
on conflict (id) do nothing;

create policy tracker_images_read on storage.objects for select to authenticated
using (
 bucket_id='tracker-images' and exists (
  select 1 from public.tracker_members m
  where m.user_id=(select auth.uid()) and m.board_id::text=(storage.foldername(name))[1]
 )
);
create policy tracker_images_insert on storage.objects for insert to authenticated
with check (
 bucket_id='tracker-images'
 and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|png)$'
 and exists (
  select 1 from public.tracker_members m
  where m.user_id=(select auth.uid()) and m.board_id::text=(storage.foldername(name))[1]
 )
);
-- No update/delete policy: replacing or removing bytes would break other editors and undo.
