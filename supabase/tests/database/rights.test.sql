-- The real list of rights equals the expected one. A forgotten grant or revoke fails here.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

prepare table_rights as
  select r.role::text, n.nspname || '.' || c.relname, p.privilege::text
  from (values ('anon'), ('authenticated'), ('service_role'), ('supabase_auth_admin')) r(role)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(privilege)
  cross join pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private')
    and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and case when p.privilege in ('DELETE', 'TRUNCATE', 'TRIGGER')
          then has_table_privilege(r.role, c.oid, p.privilege)
          else has_any_column_privilege(r.role, c.oid, p.privilege)
        end;

prepare function_rights as
  select r.role::text, format('%s.%s(%s)', n.nspname, f.proname, oidvectortypes(f.proargtypes))
  from (values ('anon'), ('authenticated'), ('service_role'), ('supabase_auth_admin')) r(role)
  cross join pg_catalog.pg_proc f
  join pg_catalog.pg_namespace n on n.oid = f.pronamespace
  where n.nspname in ('public', 'private')
    and has_function_privilege(r.role, f.oid, 'EXECUTE');

prepare expected_table_rights as
  values
    ('authenticated', 'public.profiles', 'SELECT'),
    ('authenticated', 'public.items', 'SELECT'),
    ('authenticated', 'public.occurrences', 'SELECT'),
    ('authenticated', 'public.reminder_rules', 'SELECT'),
    ('authenticated', 'public.reminders', 'SELECT'),
    ('authenticated', 'public.item_events', 'SELECT'),
    ('authenticated', 'public.item_list', 'SELECT'),
    ('supabase_auth_admin', 'public.allowed_emails', 'SELECT');

prepare expected_function_rights as
  values
    ('authenticated', 'public.save_profile(text, text, text, text, time without time zone, integer[], integer[], integer[])'),
    ('authenticated', 'public.add_item(uuid, text, text, text, date, text, text, numeric, text, text, integer, boolean, jsonb, integer)'),
    ('authenticated', 'public.edit_item(uuid, integer, text, text, text, date, text, text, numeric, text, text, integer, boolean, jsonb)'),
    ('authenticated', 'public.renew_item(uuid, integer, date, numeric)'),
    ('authenticated', 'public.cancel_item(uuid, integer)'),
    ('authenticated', 'public.skip_item(uuid, integer)'),
    ('authenticated', 'public.change_due_date(uuid, integer, date)'),
    ('authenticated', 'public.correct_last_action(uuid, integer)'),
    ('authenticated', 'public.archive_item(uuid, integer)'),
    ('authenticated', 'public.restore_item(uuid, integer)'),
    ('authenticated', 'public.delete_item(uuid, integer)'),
    ('authenticated', 'public.suggest_next_date(date, text, integer, integer)'),
    ('authenticated', 'public.renew_due_items()'),
    ('supabase_auth_admin', 'public.refuse_unlisted_email(jsonb)');

select set_eq('table_rights', 'expected_table_rights', 'table rights are exactly the expected ones');
select set_eq('function_rights', 'expected_function_rights', 'function rights are exactly the expected ones');

select is_empty(
  $$ select r from (values ('anon'), ('authenticated'), ('service_role')) t(r)
     where has_schema_privilege(r, 'private', 'USAGE') $$,
  'no request role can use the private schema'
);

select is_empty(
  $$ select relname from pg_catalog.pg_class
     where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity $$,
  'every public table has row rules on'
);

-- A table or function added later starts with no rights.
create table public.probe (id int);
create function public.probe() returns int language sql as 'select 1';

select is_empty(
  $$ select r from (values ('anon'), ('authenticated'), ('service_role')) t(r)
     where has_table_privilege(r, 'public.probe', 'SELECT, INSERT, UPDATE, DELETE')
        or has_function_privilege(r, 'public.probe()', 'EXECUTE') $$,
  'new tables and functions are closed by default'
);

select * from finish();
rollback;
