-- Read-only check of the live Supabase schema before applying migrations.
-- Run in Supabase SQL Editor and review the results before changing the database.

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('users', 'masters', 'messages', 'user_profiles')
order by table_name, ordinal_position;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in ('users', 'masters', 'messages', 'user_profiles'))
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

select id, public
from storage.buckets
where id = 'photos';
