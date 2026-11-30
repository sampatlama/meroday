-- Private storage for uploaded PDF rosters.
--
-- Bucket `roster-imports` is NOT public: files are only reachable through RLS-checked
-- requests or short-lived signed URLs. Object names must be
--   <business_id>/<location_id>/<file name>.pdf
-- and only owners and managers responsible for that location may read, upload or delete.
-- Files are immutable once uploaded (no UPDATE policy).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('roster-imports', 'roster-imports', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "roster-imports: managers in scope can read"
  on storage.objects for select to authenticated
  using (bucket_id = 'roster-imports' and private.can_manage_roster_object(name));

create policy "roster-imports: managers in scope can upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'roster-imports' and private.can_manage_roster_object(name));

create policy "roster-imports: managers in scope can delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'roster-imports' and private.can_manage_roster_object(name));
