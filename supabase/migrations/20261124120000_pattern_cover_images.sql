-- Cover photos for pattern cards.
--
-- The extraction worker finds the main photo on the first page or two of a
-- pattern PDF (lib/patterns/cover-image.ts), renders it to a WebP and stores
-- it here. Cards read it through GET /api/patterns/[id]/cover, which signs a
-- short-lived URL, the same way the PDF itself is served.
--
-- Covers are keyed by the PDF's hash (<user_id>/covers/<pdf_sha256>.webp), so
-- every copy of one PDF shares a single image.

alter table patterns
  add column if not exists cover_image_path text;

comment on column patterns.cover_image_path is
  'Object path within the pattern-images bucket, e.g. <user_id>/covers/<sha256>.webp. '
  'Null when the PDF has no photo, or none has been generated yet.';

-- Private, like pattern-pdfs. Only the service-role worker writes to it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pattern-images', 'pattern-images', false, 2097152, array['image/webp'])
on conflict (id) do nothing;

-- Owners can read their own covers (needed to sign a URL with the caller's
-- client). No insert, update or delete policy: users never write here.
drop policy if exists "Users can read their own pattern images" on storage.objects;
create policy "Users can read their own pattern images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'pattern-images'
    and (auth.uid())::text = (storage.foldername(name))[1]
  );
