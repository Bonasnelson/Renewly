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
    ('authenticated', 'public.notifications', 'SELECT'),
    ('authenticated', 'public.push_devices', 'SELECT'),
    ('authenticated', 'public.feed_links', 'SELECT'),
    ('authenticated', 'public.reminder_sets', 'SELECT'),
    ('authenticated', 'public.price_changes', 'SELECT'),
    ('authenticated', 'public.payments', 'SELECT'),
    ('authenticated', 'public.user_categories', 'SELECT'),
    ('authenticated', 'public.field_definitions', 'SELECT'),
    ('authenticated', 'public.field_values', 'SELECT'),
    ('authenticated', 'public.automation_rules', 'SELECT'),
    ('authenticated', 'public.rule_runs', 'SELECT'),
    ('authenticated', 'public.checklist_steps', 'SELECT'),
    ('authenticated', 'public.checklist_ticks', 'SELECT'),
    ('authenticated', 'public.account_events', 'SELECT'),
    ('authenticated', 'public.documents', 'SELECT'),
    ('authenticated', 'public.document_events', 'SELECT'),
    ('supabase_auth_admin', 'public.allowed_emails', 'SELECT');

prepare expected_function_rights as
  values
    ('authenticated', 'public.save_profile(text, text, text, text, time without time zone, integer[], integer[], integer[])'),
    ('authenticated', 'public.add_item(uuid, text, text, text, date, text, text, numeric, text, text, integer, boolean, jsonb, integer, jsonb)'),
    ('authenticated', 'public.edit_item(uuid, integer, text, text, text, date, text, text, numeric, text, text, integer, boolean, jsonb, jsonb)'),
    ('authenticated', 'public.renew_item(uuid, integer, date, numeric)'),
    ('authenticated', 'public.cancel_item(uuid, integer)'),
    ('authenticated', 'public.skip_item(uuid, integer)'),
    ('authenticated', 'public.change_due_date(uuid, integer, date)'),
    ('authenticated', 'public.correct_last_action(uuid, integer)'),
    ('authenticated', 'public.archive_item(uuid, integer)'),
    ('authenticated', 'public.restore_item(uuid, integer)'),
    ('authenticated', 'public.delete_item(uuid, integer)'),
    ('authenticated', 'public.pause_item(uuid, integer)'),
    ('authenticated', 'public.resume_item(uuid, integer, date)'),
    ('authenticated', 'public.set_cancel_pending(uuid, integer, boolean)'),
    ('authenticated', 'public.reactivate_item(uuid, integer, date)'),
    ('authenticated', 'public.import_items(jsonb)'),
    ('authenticated', 'public.bulk_change(text, jsonb, jsonb)'),
    ('authenticated', 'public.save_reminder_set(uuid, text, integer[], time without time zone)'),
    ('authenticated', 'public.delete_reminder_set(uuid)'),
    ('authenticated', 'public.record_payment(uuid, numeric, date)'),
    ('authenticated', 'public.remove_payment(uuid)'),
    ('authenticated', 'public.save_category(uuid, text, text, text)'),
    ('authenticated', 'public.delete_category(uuid)'),
    ('authenticated', 'public.save_field(uuid, text, text)'),
    ('authenticated', 'public.delete_field(uuid)'),
    ('authenticated', 'public.save_dashboard_cards(text[])'),
    ('authenticated', 'public.save_rule(uuid, integer, boolean, text, text, numeric, text)'),
    ('authenticated', 'public.delete_rule(uuid)'),
    ('authenticated', 'public.save_step(uuid, uuid, text)'),
    ('authenticated', 'public.delete_step(uuid)'),
    ('authenticated', 'public.tick_step(uuid, uuid, boolean)'),
    ('authenticated', 'public.note_export()'),
    ('authenticated', 'public.suggest_next_date(date, text, integer, integer)'),
    ('authenticated', 'public.renew_due_items()'),
    ('authenticated', 'public.snooze_reminder(uuid, date, time without time zone)'),
    ('authenticated', 'public.move_reminder(uuid, date, time without time zone, boolean)'),
    ('authenticated', 'public.mark_notification_read(uuid)'),
    ('authenticated', 'public.mark_all_notifications_read()'),
    ('authenticated', 'public.add_push_device(text, text, text, text, boolean)'),
    ('authenticated', 'public.remove_push_device(uuid, text)'),
    ('authenticated', 'public.send_test_message(uuid)'),
    ('authenticated', 'public.decline_push_offer()'),
    ('authenticated', 'public.create_feed_link()'),
    ('authenticated', 'public.remove_feed_link()'),
    ('authenticated', 'public.calendar_entries(date, date)'),
    ('authenticated', 'public.figures()'),
    ('authenticated', 'public.kept_up(date, date)'),
    ('authenticated', 'public.finish_onboarding()'),
    ('authenticated', 'public.delete_account()'),
    ('authenticated', 'public.sign_out_everywhere()'),
    ('authenticated', 'public.export_data()'),
    ('authenticated', 'public.reserve_document(uuid, text, text, integer)'),
    ('authenticated', 'public.document_stored(uuid)'),
    ('authenticated', 'public.delete_document(uuid)'),
    ('authenticated', 'public.note_document_download(uuid)'),
    ('service_role', 'public.sweep_documents()'),
    ('anon', 'public.storage_full()'),
    ('authenticated', 'public.storage_full()'),
    ('service_role', 'public.on_time_share(date, date)'),
    ('anon', 'public.read_feed(text)'),
    ('authenticated', 'public.read_feed(text)'),
    ('service_role', 'public.claim_push_deliveries(integer)'),
    ('service_role', 'public.record_push_delivery(uuid, text)'),
    ('anon', 'public.health()'),
    ('authenticated', 'public.health()'),
    ('anon', 'public.report_error(text, text, text)'),
    ('authenticated', 'public.report_error(text, text, text)'),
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
