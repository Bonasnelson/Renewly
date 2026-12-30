-- Items: add, edit, outcomes, correction, archive, delete and separation between two users.
-- Far-future dates keep the reminders ahead of "now"; past dates are far enough back to stay past.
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

select plan(78);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- Add
select is(
  public.add_item(
    p_id => '00000000-0000-0000-0000-000000000101', p_name => '  Car insurance ',
    p_category => 'insurance', p_due_type => 'renewal', p_due_date => '2091-01-31',
    p_cost => 120.50, p_recurrence_unit => 'month', p_recurrence_interval => 1,
    p_reminders => '[{"days_before":30},{"days_before":7},{"date":"2091-01-10","time":"18:30"}]'
  ),
  1, 'an added item starts at version 1'
);
select results_eq(
  $$ select name, cost, currency, anchor_day, auto_renew, version from public.items $$,
  $$ values ('Car insurance', 120.50::numeric, 'CAD', 31::smallint, false, 1) $$,
  'the name is trimmed, the currency is the user''s and the anchor day is the due day'
);
select results_eq(
  $$ select due_date, outcome from public.occurrences $$,
  $$ values ('2091-01-31'::date, null::text) $$,
  'one open due date'
);
select results_eq(
  $$ select source, remind_on, remind_at, send_at, status from public.reminders order by remind_on $$,
  $$ values
    ('rule', '2091-01-01'::date, '09:00'::time, '2091-01-01 14:00+00'::timestamptz, 'pending'),
    ('chosen', '2091-01-10'::date, '18:30'::time, '2091-01-10 23:30+00'::timestamptz, 'pending'),
    ('rule', '2091-01-24'::date, '09:00'::time, '2091-01-24 14:00+00'::timestamptz, 'pending') $$,
  'reminders are pending at the user''s local time'
);

select is(
  public.add_item(p_id => '00000000-0000-0000-0000-000000000101', p_name => 'Pressed twice',
    p_category => 'other', p_due_type => 'billing', p_due_date => '2091-05-05'),
  1, 'the same id again is not an error'
);
select results_eq(
  $$ select count(*)::int, min(name) from public.items $$,
  $$ values (1, 'Car insurance') $$,
  'and creates nothing'
);

-- Refused input
prepare add(text, text, text, date, numeric, text, integer, boolean, jsonb) as
  select public.add_item(p_id => '00000000-0000-0000-0000-0000000001ff', p_name => $1, p_category => $2,
    p_due_type => $3, p_due_date => $4, p_cost => $5, p_recurrence_unit => $6,
    p_recurrence_interval => $7, p_auto_renew => $8, p_reminders => $9);
select throws_ok($$ execute add('   ', 'other', 'billing', '2091-01-01', null, null, null, false, '[]') $$,
  '23514', null, 'a blank name is refused');
select throws_ok($$ execute add(repeat('x', 121), 'other', 'billing', '2091-01-01', null, null, null, false, '[]') $$,
  '23514', null, 'a name of 121 characters is refused');
select throws_ok($$ execute add('x', 'boats', 'billing', '2091-01-01', null, null, null, false, '[]') $$,
  '23514', null, 'an unknown category is refused');
select throws_ok($$ execute add('x', 'other', 'birthday', '2091-01-01', null, null, null, false, '[]') $$,
  '23514', null, 'an unknown date type is refused');
select throws_ok($$ execute add('x', 'other', 'billing', null, null, null, null, false, '[]') $$,
  '22023', null, 'a missing due date is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', -0.01, null, null, false, '[]') $$,
  '23514', null, 'a negative cost is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', 'NaN', null, null, false, '[]') $$,
  '23514', null, 'a cost that is not a number is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, 'day', 6, false, '[]') $$,
  '23514', null, 'a repeat shorter than 7 days is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, 'month', null, false, '[]') $$,
  '23514', null, 'a repeat unit without a number is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, null, null, true, '[]') $$,
  '23514', null, 'automatic renewal needs a repeat');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, null, null, false,
    '[{"days_before":1},{"days_before":2},{"days_before":3},{"days_before":4},{"days_before":5},{"days_before":6},{"days_before":7},{"days_before":8},{"days_before":9},{"days_before":10},{"days_before":11}]') $$,
  'RN005', null, 'an eleventh reminder is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, null, null, false, '[{"days_before":0}]') $$,
  '23514', null, 'a reminder is at least one day before');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, null, null, false, '[{"days_before":1,"date":"2090-12-01"}]') $$,
  '22023', null, 'a reminder is either days before or a date');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, null, null, false, '[{"date":"2020-01-01"}]') $$,
  'RN007', null, 'a chosen date in the past is refused');
select throws_ok($$ execute add('x', 'other', 'billing', '2091-01-01', null, 'year', 1, true, '[{"date":"2091-01-02"}]') $$,
  'RN008', null, 'a self-renewing item refuses a reminder after its due date');
select results_eq($$ select count(*)::int from public.items $$, $$ values (1) $$,
  'a refused item leaves nothing behind');

-- Separation
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty(
  $$ select id from public.items
     union all select id from public.occurrences
     union all select id from public.reminder_rules
     union all select id from public.reminders
     union all select item_id from public.item_events
     union all select id from public.item_list $$,
  'B sees nothing of A'
);
select throws_ok($$ select public.renew_item('00000000-0000-0000-0000-000000000101', 1, '2091-02-28') $$,
  'P0002', null, 'B cannot renew A''s item');
select throws_ok($$ select public.edit_item('00000000-0000-0000-0000-000000000101', 1, 'Mine', 'other', 'billing', '2091-01-31') $$,
  'P0002', null, 'B cannot edit it');
select throws_ok($$ select public.cancel_item('00000000-0000-0000-0000-000000000101', 1) $$,
  'P0002', null, 'B cannot cancel it');
select throws_ok($$ select public.skip_item('00000000-0000-0000-0000-000000000101', 1) $$,
  'P0002', null, 'B cannot skip it');
select throws_ok($$ select public.change_due_date('00000000-0000-0000-0000-000000000101', 1, '2091-03-01') $$,
  'P0002', null, 'B cannot move its date');
select throws_ok($$ select public.correct_last_action('00000000-0000-0000-0000-000000000101', 1) $$,
  'P0002', null, 'B cannot correct it');
select throws_ok($$ select public.archive_item('00000000-0000-0000-0000-000000000101', 1) $$,
  'P0002', null, 'B cannot archive it');
select throws_ok($$ select public.restore_item('00000000-0000-0000-0000-000000000101', 1) $$,
  'P0002', null, 'B cannot restore it');
select throws_ok($$ select public.delete_item('00000000-0000-0000-0000-000000000101', 1) $$,
  'P0002', null, 'B cannot delete it');
select throws_ok($$ update public.items set name = 'Mine' $$,
  '42501', null, 'items cannot be changed directly');
select throws_ok($$ delete from public.occurrences $$,
  '42501', null, 'due dates cannot be deleted directly');
select throws_ok($$ insert into public.item_events (item_id, user_id, type)
    values ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000000b', 'edited') $$,
  '42501', null, 'history cannot be written directly');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from public.item_list $$, '42501', null, 'a visitor cannot read items');
select throws_ok($$ select public.renew_due_items() $$, '42501', null, 'a visitor cannot run the item functions');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- Renew
select throws_ok($$ select public.renew_item('00000000-0000-0000-0000-000000000101', 2, '2091-02-28') $$,
  'RN001', null, 'a change made from an old version is refused');
select throws_ok($$ select public.renew_item('00000000-0000-0000-0000-000000000101', 1, '2091-01-31') $$,
  '22023', null, 'the next date must be later than the closed one');
select is(public.renew_item('00000000-0000-0000-0000-000000000101', 1, '2091-02-28', 130), 2, 'renewed');
select results_eq(
  $$ select due_date, outcome, decided_by_user, resolved_on is not null, cost, currency
     from public.occurrences order by due_date $$,
  $$ values
    ('2091-01-31'::date, 'renewed', true, true, 120.50::numeric, 'CAD'),
    ('2091-02-28'::date, null, false, false, null::numeric, null) $$,
  'the closed date keeps its cost and the next one is open'
);
select results_eq($$ select cost, anchor_day from public.items $$,
  $$ values (130.00::numeric, 31::smallint) $$,
  'the new cost applies from now on and the 31st is kept through February');
select results_eq(
  $$ select r.remind_on from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.outcome is null and r.status = 'pending' order by 1 $$,
  $$ values ('2091-01-29'::date), ('2091-02-21'::date) $$,
  'rules are copied to the new date; the chosen date is not'
);
select results_eq(
  $$ select count(*)::int from public.reminders where status = 'stopped' $$,
  $$ values (3) $$, 'the reminders of the closed date are stopped');
select results_eq($$ select type from public.item_events order by id desc $$,
  $$ values ('renewed'), ('created') $$, 'history lists newest first');

-- Correct
select is(public.correct_last_action('00000000-0000-0000-0000-000000000101', 2), 3, 'corrected');
select results_eq(
  $$ select o.due_date, o.outcome, i.cost from public.occurrences o join public.items i on i.id = o.item_id $$,
  $$ values ('2091-01-31'::date, null::text, 120.50::numeric) $$,
  'the closed date is open again with its cost'
);
select results_eq(
  $$ select source, remind_on, status from public.reminders order by remind_on $$,
  $$ values ('rule', '2091-01-01'::date, 'pending'), ('chosen', '2091-01-10'::date, 'pending'),
            ('rule', '2091-01-24'::date, 'pending') $$,
  'its reminders still ahead are back'
);
select throws_ok($$ select public.correct_last_action('00000000-0000-0000-0000-000000000101', 3) $$,
  'RN006', null, 'the same action cannot be corrected twice');

-- Change the due date
select is(public.change_due_date('00000000-0000-0000-0000-000000000101', 3, '2091-03-15'), 4, 'date changed');
select results_eq(
  $$ select source, remind_on from public.reminders where status = 'pending' order by remind_on $$,
  $$ values ('chosen', '2091-01-10'::date), ('rule', '2091-02-13'::date), ('rule', '2091-03-08'::date) $$,
  '"days before" reminders follow the new date; chosen dates stay'
);
select results_eq($$ select anchor_day from public.items $$, $$ values (15::smallint) $$,
  'choosing another day changes the anchor day');

-- Edit
select is(
  public.edit_item('00000000-0000-0000-0000-000000000101', 4, 'Car', 'vehicle_documents', 'expiration',
    '2091-03-15', p_cost => null, p_recurrence_unit => 'month', p_recurrence_interval => 1),
  5, 'edited'
);
select results_eq(
  $$ select name, category, due_type, cost, (select count(*)::int from public.reminder_rules) from public.items $$,
  $$ values ('Car', 'vehicle_documents', 'expiration', null::numeric, 2) $$,
  'an emptied cost is unknown, and reminders not sent with the edit are kept'
);
select results_eq(
  $$ select type, details ->> 'from', details ->> 'to' from public.item_events order by id desc limit 1 $$,
  $$ values ('cost_changed', '120.50', null::text) $$,
  'history records the change of cost'
);
select is(
  public.edit_item('00000000-0000-0000-0000-000000000101', 5, 'Car', 'vehicle_documents', 'expiration',
    '2091-03-15', p_recurrence_unit => 'month', p_recurrence_interval => 1, p_reminders => '[]'),
  6, 'edited again'
);
select is_empty(
  $$ select 1 from public.reminder_rules union all select 1 from public.reminders where status = 'pending' $$,
  'an empty list removes the reminders'
);

-- No action needed, on an item that repeats
select is(public.skip_item('00000000-0000-0000-0000-000000000101', 6), 7, 'skipped');
select results_eq(
  $$ select due_date, outcome from public.occurrences order by due_date $$,
  $$ values ('2091-03-15'::date, 'no_action'), ('2091-04-15'::date, null) $$,
  'the next date opens'
);

-- Cancel, then restore the mistake
select is(public.cancel_item('00000000-0000-0000-0000-000000000101', 7), 8, 'cancelled');
select results_eq(
  $$ select state, status, due_date from public.item_list $$,
  $$ values ('ended', null::text, '2091-04-15'::date) $$,
  'a cancelled item has ended'
);
select throws_ok($$ select public.renew_item('00000000-0000-0000-0000-000000000101', 8, '2091-05-15') $$,
  'RN006', null, 'an ended item cannot be renewed');
select is(public.correct_last_action('00000000-0000-0000-0000-000000000101', 8), 9, 'cancellation corrected');
select results_eq($$ select state from public.item_list $$, $$ values ('active') $$, 'the item is active again');

-- No action needed, on an item that does not repeat
select public.add_item(p_id => '00000000-0000-0000-0000-000000000102', p_name => 'Warranty',
  p_category => 'warranties', p_due_type => 'expiration', p_due_date => '2091-06-30',
  p_reminders => '[{"days_before":30},{"date":"2091-05-01","time":"09:00"}]');
select is(public.skip_item('00000000-0000-0000-0000-000000000102', 1), 2, 'dismissed');
select results_eq(
  $$ select state from public.item_list where id = '00000000-0000-0000-0000-000000000102' $$,
  $$ values ('ended') $$, 'it ends'
);
select public.correct_last_action('00000000-0000-0000-0000-000000000102', 2);

-- Archive and restore
select is(public.archive_item('00000000-0000-0000-0000-000000000102', 3), 4, 'archived');
select is_empty(
  $$ select 1 from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-000000000102' and r.status = 'pending' $$,
  'an archived item has no pending reminder'
);
select throws_ok($$ select public.cancel_item('00000000-0000-0000-0000-000000000102', 4) $$,
  'RN006', null, 'an archived item takes no action');
select is(public.restore_item('00000000-0000-0000-0000-000000000102', 4), 5, 'restored');
select results_eq(
  $$ select r.source, r.remind_on from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-000000000102' and r.status = 'pending' order by 2 $$,
  $$ values ('chosen', '2091-05-01'::date), ('rule', '2091-05-31'::date) $$,
  'restoring brings the reminders still ahead back'
);

-- Self-renewing items move on when read. The first date is three months back, inside the year that
-- is replayed date by date (limits.test.sql covers what is older).
select public.add_item(p_id => '00000000-0000-0000-0000-000000000103', p_name => 'Streaming',
  p_category => 'subscriptions', p_due_type => 'billing',
  p_due_date => (date_trunc('month', now() at time zone 'America/Toronto') - interval '3 months')::date,
  p_recurrence_unit => 'month', p_recurrence_interval => 1, p_auto_renew => true);
select public.add_item(p_id => '00000000-0000-0000-0000-000000000104', p_name => 'Passport',
  p_category => 'personal_documents', p_due_type => 'expiration', p_due_date => '2020-01-31');
select is(public.renew_due_items(), 1, 'only the self-renewing item moves');
select results_eq(
  $$ select due_date, decided_by_user, resolved_on from public.occurrences
     where item_id = '00000000-0000-0000-0000-000000000103' order by due_date limit 3 $$,
  $$ select day::date, false, day::date + 1
     from (select date_trunc('month', now() at time zone 'America/Toronto') - make_interval(months => ago) as day
       from (values (3), (2), (1)) as m(ago)) as d
     order by 1 $$,
  'each date nobody decided on is kept in the history'
);
select results_eq(
  $$ select id, due_date >= (now() at time zone 'America/Toronto')::date - 1, status = 'overdue'
     from public.item_list
     where id in ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000104')
     order by id $$,
  $$ values ('00000000-0000-0000-0000-000000000103'::uuid, true, false),
            ('00000000-0000-0000-0000-000000000104'::uuid, false, true) $$,
  'the self-renewing item has caught up; the other is overdue'
);
select is(public.renew_due_items(), 0, 'reading again changes nothing');
select throws_ok(
  $$ select public.correct_last_action('00000000-0000-0000-0000-000000000103',
       (select version from public.items where id = '00000000-0000-0000-0000-000000000103')) $$,
  'RN006', null, 'an automatic renewal cannot be corrected'
);

-- Delete
select lives_ok($$ select public.delete_item('00000000-0000-0000-0000-000000000101', 9) $$, 'deleted');
select is_empty(
  $$ select 1 from public.occurrences where item_id = '00000000-0000-0000-0000-000000000101'
     union all select 1 from public.reminder_rules where item_id = '00000000-0000-0000-0000-000000000101'
     union all select 1 from public.item_events where item_id = '00000000-0000-0000-0000-000000000101' $$,
  'its dates, rules and history go with it'
);

select * from finish();
rollback;
