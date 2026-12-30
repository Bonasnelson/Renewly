-- Reminder settings, the user's own timezone, "due soon" and the limits per user.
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

select plan(22);

-- Kiritimati and Pago Pago are 25 hours apart, so their "today" never matches.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.com', '{"timezone":"Pacific/Kiritimati"}'),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.com', '{"timezone":"Pacific/Pago_Pago"}');

select results_eq(
  $$ select currency, reminder_time, reminder_days_documents, reminder_days_long, reminder_days_short
     from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  $$ values ('CAD', '09:00'::time, '{180,90,30}'::int[], '{30,14,7,1}'::int[], '{3,1}'::int[]) $$,
  'a new profile has the default reminders'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$ select public.save_profile('en', 'America/Toronto', 'system', 'USD', '07:30', '{60,30}', '{14}', '{}') $$,
  'reminder settings are saved'
);
select lives_ok($$ select public.save_profile('fr', 'America/Toronto', 'dark') $$,
  'the three-value save still works');
select results_eq(
  $$ select currency, reminder_time, reminder_days_documents, reminder_days_long, reminder_days_short
     from public.profiles $$,
  $$ values ('USD', '07:30'::time, '{60,30}'::int[], '{14}'::int[], '{}'::int[]) $$,
  'and leaves the reminder settings alone'
);
select throws_ok($$ select public.save_profile('en', 'America/Toronto', 'system', 'XXX') $$,
  '23514', null, 'an unknown currency is refused');
select throws_ok($$ select public.save_profile('en', 'America/Toronto', 'system', 'CAD', '09:00', '{0}') $$,
  '23514', null, 'zero days before is refused');
select throws_ok($$ select public.save_profile('en', 'America/Toronto', 'system', 'CAD', '09:00', '{1,1}') $$,
  '23514', null, 'a repeated number of days is refused');
select throws_ok($$ select public.save_profile('en', 'America/Toronto', 'system', 'CAD', '09:00', '{1,null}') $$,
  '23514', null, 'a missing number of days is refused');
select throws_ok($$ select public.save_profile('en', 'America/Toronto', 'system', 'CAD', '09:00', '{1,2,3,4,5,6,7,8,9,10,11}') $$,
  '23514', null, 'an eleventh default reminder is refused');

select public.add_item(p_id => '00000000-0000-0000-0000-000000000201', p_name => 'Lease',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-02-01',
  p_reminders => '[{"days_before":22}]');
select results_eq(
  $$ select i.currency, r.remind_at, r.send_at from public.items i, public.reminders r $$,
  $$ values ('USD', '07:30'::time, '2091-01-10 12:30+00'::timestamptz) $$,
  'a new item uses the saved currency and reminder time'
);
select public.save_profile('en', 'America/Halifax', 'system');
select results_eq(
  $$ select remind_at, send_at from public.reminders $$,
  $$ values ('07:30'::time, '2091-01-10 11:30+00'::timestamptz) $$,
  'a new timezone moves pending reminders to the same local hour'
);

-- "Today" is the user's day.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}';
select public.add_item(p_id => '00000000-0000-0000-0000-000000000202', p_name => 'East',
  p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01');
select public.cancel_item('00000000-0000-0000-0000-000000000202', 1);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
select public.add_item(p_id => '00000000-0000-0000-0000-000000000203', p_name => 'West',
  p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01');
select public.cancel_item('00000000-0000-0000-0000-000000000203', 1);
reset role;
select ok(
  (select resolved_on from public.occurrences where item_id = '00000000-0000-0000-0000-000000000202')
  > (select resolved_on from public.occurrences where item_id = '00000000-0000-0000-0000-000000000203'),
  'the same moment is recorded on each user''s own date'
);

-- "Due soon": 180 days for personal documents, 7 for a short rhythm, 30 for the rest.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
create temporary table due (n int, days int, category text, unit text, amount int);
insert into due values
  (1, -1, 'other', null, null), (2, 0, 'other', null, null), (3, 30, 'other', null, null),
  (4, 31, 'other', null, null), (5, 180, 'personal_documents', null, null),
  (6, 181, 'personal_documents', null, null), (7, 7, 'other', 'month', 1),
  (8, 8, 'other', 'month', 1), (9, 8, 'other', 'week', 8), (10, 8, 'other', 'week', 9);
select count(public.add_item(
  p_id => format('00000000-0000-0000-0000-0000000003%s', lpad(d.n::text, 2, '0'))::uuid,
  p_name => lpad(d.n::text, 2, '0'), p_category => d.category, p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date + d.days,
  p_recurrence_unit => d.unit, p_recurrence_interval => d.amount
)) from due d;
select results_eq(
  $$ select name, status from public.item_list order by name $$,
  $$ values ('01', 'overdue'), ('02', 'due_soon'), ('03', 'due_soon'), ('04', 'upcoming'),
            ('05', 'due_soon'), ('06', 'upcoming'), ('07', 'due_soon'), ('08', 'upcoming'),
            ('09', 'upcoming'), ('10', 'due_soon') $$,
  'status follows the user''s today and the kind of item'
);

-- 500 active items
reset role;
delete from public.items where user_id = '00000000-0000-0000-0000-00000000000c';
insert into public.items (id, user_id, name, category, due_type, currency, anchor_day)
  select gen_random_uuid(), '00000000-0000-0000-0000-00000000000c', 'filler', 'other', 'billing', 'CAD', 1
  from generate_series(1, 499);
set local role authenticated;
select lives_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-000000000401', p_name => 'five hundredth',
       p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01') $$,
  'the 500th active item is accepted'
);
prepare one_more as select public.add_item(p_id => '00000000-0000-0000-0000-000000000402', p_name => 'one more',
  p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01');
select throws_ok('one_more', 'RN002', null, 'the 501st active item is refused');
select public.archive_item('00000000-0000-0000-0000-000000000401', 1);
select lives_ok('one_more', 'an archived item makes room');
select throws_ok($$ select public.restore_item('00000000-0000-0000-0000-000000000401', 2) $$,
  'RN002', null, 'restoring respects the limit');

-- 2,000 items in all
reset role;
insert into public.items (id, user_id, name, category, due_type, currency, anchor_day, ended_at)
  select gen_random_uuid(), '00000000-0000-0000-0000-00000000000c', 'old', 'other', 'billing', 'CAD', 1, now()
  from generate_series(1, 2000 - 501);
delete from public.items where id = '00000000-0000-0000-0000-000000000402';
set local role authenticated;
select lives_ok('one_more', 'the 2,000th item is accepted');
select throws_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-000000000403', p_name => 'too many',
       p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01') $$,
  'RN003', null, 'the 2,001st item is refused'
);

-- 300 changes an hour
reset role;
delete from public.items where user_id = '00000000-0000-0000-0000-00000000000c';
delete from private.changes where user_id = '00000000-0000-0000-0000-00000000000c';
insert into private.changes (user_id, at)
  select '00000000-0000-0000-0000-00000000000c', now() - interval '2 hours' from generate_series(1, 300);
insert into private.changes (user_id, at)
  select '00000000-0000-0000-0000-00000000000c', now() from generate_series(1, 299);
set local role authenticated;
select lives_ok('one_more', 'the 300th change of the hour is accepted; older ones do not count');
select throws_ok('one_more', 'RN004', null, 'the 301st is refused');

-- A date typed far in the past is not replayed week by week.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
select public.add_item(p_id => '00000000-0000-0000-0000-000000000901', p_name => 'Old',
  p_category => 'other', p_due_type => 'billing', p_due_date => '1900-01-01',
  p_recurrence_unit => 'week', p_recurrence_interval => 1, p_auto_renew => true);
select public.renew_due_items();
select ok(
  (select count(*) from public.item_events
   where item_id = '00000000-0000-0000-0000-000000000901' and type = 'auto_renewed') between 50 and 60,
  'only about the last year of missed dates is written'
);

select * from finish();
rollback;
