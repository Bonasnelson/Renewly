-- Phase 6: onboarding, export, signing out everywhere and account deletion, between two users.
begin;
create extension if not exists pgtap with schema extensions;
-- The migration stops new functions from being runnable by everyone, pgTAP's included.
set local client_min_messages = error;
-- pgTAP only: the schema also holds Supabase's own functions, which may not be granted here.
do $$
declare f regprocedure;
begin
  for f in select d.objid::regprocedure from pg_depend d join pg_extension e on e.oid = d.refobjid
    where d.classid = 'pg_proc'::regclass and d.refclassid = 'pg_extension'::regclass and d.deptype = 'e' and e.extname = 'pgtap'
  loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
reset client_min_messages;

select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');
insert into public.allowed_emails (address) values ('A@example.com'), ('b@example.com');

-- One item, device and calendar link each, and for A a row in every table of release 2.0.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","email":"a@example.com"}';
select public.save_category('00000000-0000-0000-0000-000000000301', 'Home of A', 'teal', 'home');
select public.save_field('00000000-0000-0000-0000-000000000401', 'Floor of A', 'text');
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000101', p_name => 'Lease of A',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-01-31',
  p_cost => 10, p_reminders => '[{"days_before":30}]',
  p_terms => '{"custom_category_id":"00000000-0000-0000-0000-000000000301","fields":{"00000000-0000-0000-0000-000000000401":"second"}}'
);
select public.save_reminder_set('00000000-0000-0000-0000-000000000501', 'Set of A', '{30}');
select public.save_rule('00000000-0000-0000-0000-000000000601', 30, false);
select public.save_step('00000000-0000-0000-0000-000000000701', '00000000-0000-0000-0000-000000000101', 'Step of A');
select public.tick_step('00000000-0000-0000-0000-000000000701', o.id, true),
  public.record_payment(o.id, 10, '2026-01-01')
  from public.occurrences o where o.item_id = '00000000-0000-0000-0000-000000000101';
select public.add_push_device('https://fcm.googleapis.com/fcm/send/device-a', repeat('a', 87),
  repeat('b', 22), 'Phone of A');
select public.create_feed_link();
select public.note_export();
-- Only the job writes what a rule did.
reset role;
insert into public.rule_runs (rule_id, user_id, item_id, occurrence_id, due_date, run_on)
  select '00000000-0000-0000-0000-000000000601', o.user_id, o.item_id, o.id, o.due_date, '2091-01-01'
  from public.occurrences o where o.item_id = '00000000-0000-0000-0000-000000000101';
set local role authenticated;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated","email":"b@example.com"}';
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000201', p_name => 'Lease of B',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-01-31',
  p_reminders => '[{"days_before":30}]'
);
select public.add_push_device('https://fcm.googleapis.com/fcm/send/device-b', repeat('a', 87),
  repeat('b', 22), 'Phone of B');
select public.save_category('00000000-0000-0000-0000-000000000302', 'Home of B', 'teal', 'home');
select public.save_step('00000000-0000-0000-0000-000000000702', '00000000-0000-0000-0000-000000000201', 'Step of B');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","email":"a@example.com"}';

-- Onboarding
select is((select onboarded_at from public.profiles), null, 'a new account is not onboarded');
select public.finish_onboarding();
select isnt((select onboarded_at from public.profiles), null, 'finishing onboarding is recorded');

-- Export
select is(public.export_data() ->> 'email', 'a@example.com', 'the export names the account');
select is(
  jsonb_path_query_array(public.export_data(), '$.items[*].name'),
  '["Lease of A"]'::jsonb,
  'the export holds the caller''s items and no other'
);
select is(jsonb_array_length(public.export_data() -> 'occurrences'), 1, 'with their dates');
select is(
  jsonb_path_query_array(public.export_data(), '$.push_devices[*].name'),
  '["Phone of A"]'::jsonb,
  'and their devices'
);
select ok(
  public.export_data()::text !~ '(fcm\.googleapis|aaaaaaaa|secret|state_before|of B|user_id)',
  'no push address, key, secret or other user is in it'
);
select is_empty(
  $$ select k from unnest(array['reminder_sets', 'price_changes', 'payments', 'categories',
      'extra_fields', 'extra_values', 'rules', 'rule_history', 'checklist_steps', 'checklist_ticks',
      'account_events']) k
    where coalesce(jsonb_array_length(public.export_data() -> k), 0) = 0 $$,
  'every list of release 2.0 is in it'
);
select throws_ok('select * from public.deletions', '42501', null, 'deletions are closed to users');

-- Sign out everywhere
select public.sign_out_everywhere();
select is((select count(*) from public.push_devices), 0::bigint, 'the caller''s devices are gone');

-- Delete
select public.delete_account();
reset role;

select is_empty(
  $$ select id from auth.users where id = '00000000-0000-0000-0000-00000000000a' $$,
  'the account is gone'
);
-- Every table with a user_id, so one added later is covered too.
create temp table leftovers (name text, n bigint);
do $$
declare t record;
begin
  for t in select c.table_schema s, c.table_name n from information_schema.columns c
    join information_schema.tables i using (table_schema, table_name)
    where c.column_name = 'user_id' and c.table_schema in ('public', 'private')
      and i.table_type = 'BASE TABLE' and c.table_name <> 'deletions'
  loop
    execute format('insert into leftovers select %L, count(*) from %I.%I where user_id::text = %L',
      t.n, t.s, t.n, '00000000-0000-0000-0000-00000000000a');
  end loop;
end $$;
select is_empty('select name from leftovers where n > 0', 'no row of the deleted user is left');
select is_empty(
  $$ select address from public.allowed_emails where lower(address) = 'a@example.com' $$,
  'the address is off the allow list'
);
select results_eq(
  'select user_id from public.deletions',
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid) $$,
  'the deletion is recorded for a restore'
);
select is(
  (select count(*) from public.items where user_id = '00000000-0000-0000-0000-00000000000b'),
  1::bigint, 'the other user''s item stays'
);
select is(
  (select count(*) from public.push_devices where user_id = '00000000-0000-0000-0000-00000000000b'),
  1::bigint, 'and their device'
);
select is(
  (select count(*) from public.allowed_emails where address = 'b@example.com'),
  1::bigint, 'and their address'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok('select public.delete_account()', '42501', null, 'without a user nothing is deleted');

select * from finish();
rollback;
