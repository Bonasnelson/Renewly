-- Reminder delivery: the job run twice and late, moving and snoozing, push devices and their
-- deliveries, and separation between two users.
begin;
create extension if not exists pgtap with schema extensions;
set local client_min_messages = error;
-- pgTAP only: the schema also holds Supabase's own functions, which may not be granted here.
do $$
declare f regprocedure;
begin
  for f in select d.objid::regprocedure from pg_depend d join pg_extension e on e.oid = d.refobjid
    where d.classid = 'pg_proc'::regclass and d.refclassid = 'pg_extension'::regclass and d.deptype = 'e' and e.extname = 'pgtap'
  loop
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;
reset client_min_messages;

select plan(38);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.add_item('00000000-0000-0000-0000-000000000201', 'Passport', 'personal_documents',
  'expiration', '2091-06-30', p_reminders => '[{"days_before":60},{"days_before":30}]');

select isnt(public.add_push_device('https://fcm.googleapis.com/fcm/send/device-a', repeat('a', 87),
  repeat('b', 22), 'Phone'), null, 'a push device is saved');

select throws_ok(
  format($$ select public.add_push_device(%L, repeat('a', 87), repeat('b', 22), 'Bad') $$, address),
  '22023', null, 'refused address: ' || address)
from (values
  ('http://fcm.googleapis.com/x'),
  ('https://example.com/x'),
  ('https://fcm.googleapis.com.example.com/x'),
  ('https://fcm.googleapis.com@example.com/x'),
  ('https://169.254.169.254/latest')) t(address);

-- The job -----------------------------------------------------------------------------------
reset role;

-- Both reminders are now late, as after an outage.
-- A change made before the job runs does not lose a reminder whose time has come.
update public.reminders set send_at = now() - interval '2 days'
  where remind_on = date '2091-05-01';
update public.reminders set send_at = now() - interval '1 day'
  where remind_on = date '2091-05-31';
select private.schedule('00000000-0000-0000-0000-000000000201');
select results_eq(
  $$ select count(*)::int from public.reminders where status = 'pending' and send_at <= now() $$,
  $$ values (2) $$, 'due reminders survive a change made before the job ran');

select private.run_reminders();
select private.run_reminders();

select results_eq(
  $$ select kind, count(*)::int from public.notifications group by kind $$,
  $$ values ('reminder', 1) $$, 'two late reminders and two runs make one notification');
select results_eq(
  $$ select remind_on, status from public.reminders order by remind_on $$,
  $$ values (date '2091-05-01', 'skipped'), (date '2091-05-31', 'sent') $$,
  'the most current one is sent, the older one skipped');
select results_eq($$ select count(*)::int from public.push_deliveries $$, $$ values (1) $$,
  'one delivery for each device');

-- Due date and day after.
set local role authenticated;
select public.add_item('00000000-0000-0000-0000-000000000202', 'Fees', 'memberships', 'billing',
  '2020-01-15');
select public.add_item('00000000-0000-0000-0000-000000000203', 'Old entry', 'other', 'billing',
  '2020-01-15');
select public.add_item('00000000-0000-0000-0000-000000000204', 'Archived', 'other', 'billing',
  '2020-01-15');
select public.archive_item('00000000-0000-0000-0000-000000000204', 1);
reset role;
update public.items set created_at = '2019-01-01'
  where id in ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000204');
select private.run_reminders();
select private.run_reminders();
select results_eq(
  $$ select item_id, kind from public.notifications where kind <> 'reminder' $$,
  $$ values ('00000000-0000-0000-0000-000000000202'::uuid, 'overdue') $$,
  'one overdue notice: none for an archived item or one typed in already past');

select results_eq(
  $$ select private.is_short_rhythm('day', 59), private.is_short_rhythm('day', 60),
       private.is_short_rhythm('week', 8), private.is_short_rhythm('week', 9),
       private.is_short_rhythm('month', 1), private.is_short_rhythm('month', 2),
       private.is_short_rhythm(null, null) $$,
  $$ values (true, false, true, false, true, false, false) $$,
  'a short rhythm is under 60 days');

-- Move and snooze ---------------------------------------------------------------------------
set local role authenticated;
select public.add_item('00000000-0000-0000-0000-000000000205', 'Permit', 'personal_documents',
  'expiration', '2091-06-30', p_reminders => '[{"days_before":30}]');

select lives_ok(
  $$ select public.move_reminder((select r.id from public.reminders r join public.occurrences o
       on o.id = r.occurrence_id where o.item_id = '00000000-0000-0000-0000-000000000205'),
       '2091-05-20') $$, 'move this one');
select public.edit_item('00000000-0000-0000-0000-000000000205', 2, 'Work permit',
  'personal_documents', 'expiration', '2091-06-30',
  p_reminders => '[{"days_before":30},{"date":"2091-05-20"}]');
select results_eq(
  $$ select r.source, r.remind_on from public.reminders r join public.occurrences o
       on o.id = r.occurrence_id where o.item_id = '00000000-0000-0000-0000-000000000205' $$,
  $$ values ('chosen', date '2091-05-20') $$,
  'the rule does not bring the moved reminder back');

select public.snooze_reminder('00000000-0000-0000-0000-000000000205', '2091-06-01');
select public.snooze_reminder('00000000-0000-0000-0000-000000000205', '2091-06-02');
select results_eq(
  $$ select r.remind_on from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-000000000205' and r.source = 'snooze' $$,
  $$ values (date '2091-06-02') $$, 'a new snooze replaces the pending one');

select throws_ok(
  $$ select public.snooze_reminder('00000000-0000-0000-0000-000000000205', '2020-01-01') $$,
  'RN007', null, 'a snooze must be ahead');

select public.add_item('00000000-0000-0000-0000-000000000206', 'Plan', 'subscriptions', 'renewal',
  '2091-06-30', p_recurrence_unit => 'year', p_recurrence_interval => 1, p_auto_renew => true,
  p_reminders => '[{"days_before":30}]');
select throws_ok(
  $$ select public.snooze_reminder('00000000-0000-0000-0000-000000000206', '2091-07-01') $$,
  'RN008', null, 'not past the due date of a self-renewing item');

select public.move_reminder((select r.id from public.reminders r join public.occurrences o
  on o.id = r.occurrence_id where o.item_id = '00000000-0000-0000-0000-000000000206'),
  '2091-06-20', null, true);
select results_eq(
  $$ select days_before from public.reminder_rules
     where item_id = '00000000-0000-0000-0000-000000000206' $$,
  $$ values (10) $$, 'all future ones changes the rule');

-- Separation --------------------------------------------------------------------------------
select set_config('renewly.reminder', (select r.id::text from public.reminders r
  where r.status = 'pending' limit 1), true);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select is_empty($$ select id from public.notifications $$, 'B sees no notification of A');
select is_empty($$ select id from public.push_devices $$, 'B sees no device of A');
select throws_ok(
  $$ select public.move_reminder(current_setting('renewly.reminder')::uuid, '2091-05-01') $$,
  'P0002', null, 'B cannot move a reminder of A');
select throws_ok(
  $$ select public.snooze_reminder('00000000-0000-0000-0000-000000000205', '2091-06-02') $$,
  'P0002', null, 'B cannot snooze an item of A');
select public.mark_all_notifications_read();
select public.remove_push_device(p_endpoint => 'https://fcm.googleapis.com/fcm/send/device-a');

select public.add_push_device('https://web.push.apple.com/b-' || n, repeat('a', 87),
  repeat('b', 22), 'Phone ' || n) from generate_series(1, 10) n;
select throws_ok(
  $$ select public.add_push_device('https://web.push.apple.com/b-11', repeat('a', 87),
       repeat('b', 22), 'Phone 11') $$, 'RN009', null, 'at most 10 devices');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select results_eq(
  $$ select count(*)::int from public.notifications where read_at is null $$, $$ values (2) $$,
  'B did not mark A''s notifications read');
select public.mark_all_notifications_read();
select is_empty($$ select id from public.notifications where read_at is null $$, 'all read');
select results_eq($$ select count(*)::int from public.push_devices $$, $$ values (1) $$,
  'B did not remove A''s device');
select throws_ok($$ select * from public.claim_push_deliveries() $$, '42501', null,
  'a signed-in user cannot read the send queue');

-- Sending -----------------------------------------------------------------------------------
reset role;
set local role service_role;
create temporary table claimed on commit drop as select * from public.claim_push_deliveries();
select results_eq($$ select kind, item_name from claimed order by kind $$,
  $$ values ('overdue', null::text), ('reminder', null) $$,
  'the item name stays off unless the device asks for it');
select is_empty($$ select * from public.claim_push_deliveries() $$,
  'a claimed delivery is not handed out twice');

select public.record_push_delivery(delivery_id, 'retry') from claimed where kind = 'overdue';
select public.record_push_delivery(delivery_id, 'sent') from claimed where kind = 'reminder';
reset role;
select results_eq(
  $$ select status, attempts, next_try_at - now() from public.push_deliveries order by status $$,
  $$ values ('sent', 1, interval '2 minutes'), ('waiting', 1, interval '5 minutes') $$,
  'a failed send waits, a good one is done');
update public.push_deliveries set attempts = 5 where status = 'waiting';
select public.record_push_delivery(id, 'retry') from public.push_deliveries where status = 'waiting';
select results_eq(
  $$ select count(*)::int from public.push_deliveries where status = 'failed' $$,
  $$ values (1) $$, 'given up after five retries');
select public.record_push_delivery(id, 'gone') from public.push_deliveries where status = 'sent';
select is_empty(
  $$ select id from public.push_devices where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  'a dead device is removed');

-- Visitors ----------------------------------------------------------------------------------
delete from public.job_runs;
set local role anon;
select is(public.health(), 'late', 'no recent run');
select lives_ok($$ select public.report_error('TypeError', '/en/items', '1.0.0') $$,
  'a visitor reports an error');
select throws_ok($$ select public.report_error('TypeError', 'a@example.com', '1.0.0') $$,
  '22023', null, 'a page is a path, never free text');
reset role;
select private.run_reminders();
set local role anon;
select is(public.health(), 'ok', 'a run makes it healthy');

-- Load --------------------------------------------------------------------------------------
reset role;
insert into public.reminders (occurrence_id, user_id, source, remind_on, remind_at, send_at)
  select o.id, o.user_id, 'chosen', date '2091-01-01', '09:00', now() - n * interval '1 second'
  from public.occurrences o, generate_series(1, 5000) n
  where o.item_id = '00000000-0000-0000-0000-000000000205' and o.outcome is null;
select private.run_reminders();
select results_eq(
  $$ select status, count(*)::int from public.reminders
     where remind_on = date '2091-01-01' group by status order by status $$,
  $$ values ('sent', 1), ('skipped', 4999) $$, '5,000 late reminders in one run');

-- A reminder that falls while a self-renewing item moves on: due two days ago, every week, six
-- days before, so the next date's reminder was yesterday.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.add_item('00000000-0000-0000-0000-000000000207', 'Weekly', 'subscriptions', 'renewal',
  (now() at time zone 'America/Toronto')::date - 2, p_recurrence_unit => 'week',
  p_recurrence_interval => 1, p_auto_renew => true, p_reminders => '[{"days_before":6}]');
reset role;
select private.run_reminders();
select results_eq(
  $$ select r.status from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-000000000207' $$,
  $$ values ('sent') $$, 'a reminder of the new date is not lost when the item moves on');

select * from finish();
rollback;
