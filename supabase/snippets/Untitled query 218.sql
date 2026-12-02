-- 1. Count records in local application tables
select
  schemaname,
  relname as table_name,
  n_live_tup as estimated_rows
from
  pg_stat_user_tables
where
  schemaname in ('public', 'private')
order by
  schemaname,
  relname;

-- 2. Count authentication accounts
select
  COUNT(*) as local_auth_users
from
  auth.users;

-- 3. List storage buckets
select
  id,
  name
from
  storage.buckets;

-- 4. Count uploaded files
select
  COUNT(*) as local_storage_files
from
  storage.objects;