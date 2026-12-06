-- Note images: public Supabase Storage bucket 'note-images'.
-- Run once in the Supabase SQL editor.
--
-- Public so <img src> works on published notes without login. Uploads happen
-- server-side via the service role (POST /api/notes/image), so no INSERT policy
-- for end users is required. The server only accepts WebP/GIF, max 10 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'note-images', 'note-images', true,
  10485760,
  array['image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may READ objects in the bucket (images on published notes).
drop policy if exists note_images_public_read on storage.objects;
create policy note_images_public_read on storage.objects for select using (
  bucket_id = 'note-images'
);
