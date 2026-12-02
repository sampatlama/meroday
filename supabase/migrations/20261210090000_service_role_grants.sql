-- The cloud project does not grant new public tables to service_role by default, so the
-- Edge Functions (process-pdf-import, pdf-retention, send-push), which use the service-role
-- key, failed with "permission denied" (42501). service_role is backend-only and already
-- bypasses RLS; this gives it the table privileges Supabase normally grants by default.
-- Nothing changes for anon or authenticated.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
