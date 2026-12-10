-- ===========================================================================
-- Supabase / Postgres exposure hardening.
--
-- The application connects with DATABASE_URL as the table owner, so it is not
-- affected by RLS. Supabase additionally exposes the `public` schema through its
-- auto-generated Data API (PostgREST) to the `anon` and `authenticated` roles.
-- This file removes that surface entirely: RLS on, no policies, no grants.
--
-- Apply with:  psql "$DATABASE_URL" -f db/rls-hardening.sql
-- Roll back:   psql "$DATABASE_URL" -f db/rls-hardening-rollback.sql
--
-- Safe to run twice.
-- ===========================================================================

begin;

-- 1. row level security on every table in the public schema.
--    With no policies, every row is invisible to a role that is subject to RLS.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('alter table public.%I force row level security', t.tablename);
  end loop;
end $$;

-- 2. remove the Data API's privileges on everything that exists now
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
revoke all on schema public from anon, authenticated;

-- 3. and on everything created later
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

commit;

-- Verification (run these after applying; every count must be 0 except the first):
--   select relname, relrowsecurity from pg_class
--    where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname;
--   select count(*) from information_schema.role_table_grants
--    where table_schema = 'public' and grantee in ('anon','authenticated');
--   select count(*) from information_schema.role_usage_grants
--    where grantee in ('anon','authenticated') and object_schema = 'public';
