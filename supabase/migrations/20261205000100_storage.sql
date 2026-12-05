-- Photos des signalements : bucket privé, dépôt possible sans compte, lecture réservée à la direction du golf.
-- Chemin des fichiers : <slug-du-golf>/<id-du-signalement>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "joueurs déposent des photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'report-photos');

create policy "direction lit les photos de son golf" on storage.objects for select to authenticated
  using (
    bucket_id = 'report-photos'
    and exists (
      select 1 from public.tenants t
      where t.slug = (storage.foldername(name))[1] and public.is_member(t.id)
    )
  );
