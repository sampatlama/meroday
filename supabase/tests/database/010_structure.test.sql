-- Structural security guarantees that must hold for every table.
begin;
\ir ../helpers/fixtures.psql
select plan(9);

select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0,
  'every table in public has Row Level Security enabled'
);

select is(
  (select count(*)::int from pg_tables where schemaname = 'public'),
  20,
  'exactly the 20 application tables exist in public'
);

select is(
  (select count(*)::int from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and (has_table_privilege('anon', c.oid, 'SELECT')
       or has_table_privilege('anon', c.oid, 'INSERT')
       or has_table_privilege('anon', c.oid, 'UPDATE')
       or has_table_privilege('anon', c.oid, 'DELETE'))),
  0,
  'anon has no privileges on any table'
);

select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon cannot use the private schema');

select ok(
  not has_column_privilege('authenticated', 'public.invitations', 'token_hash', 'SELECT'),
  'clients can never read invitation token hashes'
);

select is(
  (select public from storage.buckets where id = 'roster-imports'),
  false,
  'roster-imports bucket is private'
);

select is(
  (select allowed_mime_types from storage.buckets where id = 'roster-imports'),
  array['application/pdf'],
  'roster-imports accepts PDFs only'
);

select ok(
  not has_function_privilege('anon', 'public.accept_invitation(text, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.create_business(text, public.business_industry, text, text, text, text, text)', 'EXECUTE'),
  'anon cannot call the RPC functions'
);

select tests.login_anon();
select throws_ok(
  'select * from public.businesses',
  '42501', null,
  'anon querying a table is denied'
);

select * from finish();
rollback;
