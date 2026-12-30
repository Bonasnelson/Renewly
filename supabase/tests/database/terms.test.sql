-- Release 1.1: notice period, contract end, free trial, paused, cancellation pending and
-- reactivate, between two users. Far-future dates keep the reminders ahead of "now".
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

select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- Notice period: reminders count from the cancel-by date
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000101', p_name => 'Phone plan',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-03-31',
  p_reminders => '[{"days_before":1}]', p_terms => '{"notice_days":31}'
);
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000102', p_name => 'Gym',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2092-03-31',
  p_reminders => '[{"days_before":1}]', p_terms => '{"notice_days":31}'
);
select results_eq(
  $$ select item_id::text, r.remind_on from public.reminders r
     join public.occurrences o on o.id = r.occurrence_id order by 1 $$,
  $$ values ('00000000-0000-0000-0000-000000000101', '2091-02-27'::date),
            ('00000000-0000-0000-0000-000000000102', '2092-02-28'::date) $$,
  'a reminder counts from the cancel-by date, at a month end and in a leap year'
);
select results_eq(
  $$ select cancel_by from public.item_list order by id $$,
  $$ values ('2091-02-28'::date), ('2092-02-29'::date) $$,
  'the cancel-by date is the due date minus the notice period'
);
select public.edit_item('00000000-0000-0000-0000-000000000101', 1, 'Phone plan', 'other',
  'renewal', '2091-03-31');
select is((select notice_days from public.items where id = '00000000-0000-0000-0000-000000000101'),
  31, 'an edit that says nothing about the terms keeps them');
select throws_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-0000000001ff', p_name => 'Too long',
       p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-03-31',
       p_terms => '{"notice_days":366}') $$,
  '23514', null, 'a notice period over 365 days is refused'
);

-- Paused
select public.pause_item('00000000-0000-0000-0000-000000000101', 2);
select results_eq(
  $$ select state, status from public.item_list where id = '00000000-0000-0000-0000-000000000101' $$,
  $$ values ('paused', null::text) $$, 'a paused item has its own state and no status'
);
select is((select count(*) from public.reminders r join public.occurrences o on o.id = r.occurrence_id
  where o.item_id = '00000000-0000-0000-0000-000000000101' and r.status = 'pending'),
  0::bigint, 'it has no reminder waiting');
select ok(public.calendar_entries('2091-01-01', '2091-12-31')::text !~ 'Phone plan',
  'and it is not in the calendar');
select throws_ok(
  $$ select public.renew_item('00000000-0000-0000-0000-000000000101', 3, '2092-03-31') $$,
  'RN006', null, 'it cannot be renewed before it is resumed'
);
select public.resume_item('00000000-0000-0000-0000-000000000101', 3, '2091-06-30');
select results_eq(
  $$ select r.remind_on from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-000000000101' and r.status = 'pending' $$,
  $$ values ('2091-05-29'::date) $$, 'resuming creates the reminders again from the new date'
);

-- Cancellation pending, then confirmed
select public.set_cancel_pending('00000000-0000-0000-0000-000000000101', 4, true);
select results_eq(
  $$ select state, cancel_requested_at is not null from public.item_list
     where id = '00000000-0000-0000-0000-000000000101' $$,
  $$ values ('active', true) $$, 'a pending cancellation leaves the item active'
);
select is((select count(*) from public.reminders r join public.occurrences o on o.id = r.occurrence_id
  where o.item_id = '00000000-0000-0000-0000-000000000101' and r.status = 'pending'),
  1::bigint, 'its reminders stay');
select throws_ok($$ select public.pause_item('00000000-0000-0000-0000-000000000101', 5) $$,
  'RN006', null, 'it cannot be paused while the cancellation is pending');
select public.cancel_item('00000000-0000-0000-0000-000000000101', 5);
select results_eq(
  $$ select state, cancel_requested_at is null from public.item_list
     where id = '00000000-0000-0000-0000-000000000101' $$,
  $$ values ('ended', true) $$, 'confirming the cancellation ends the item'
);

-- Reactivate
select public.reactivate_item('00000000-0000-0000-0000-000000000101', 6, '2091-08-31');
select results_eq(
  $$ select state, due_date from public.item_list where id = '00000000-0000-0000-0000-000000000101' $$,
  $$ values ('active', '2091-08-31'::date) $$, 'reactivating opens the ended item on a new date'
);
select is((select count(*) from public.item_events
  where item_id = '00000000-0000-0000-0000-000000000101' and type = 'reactivated'),
  1::bigint, 'and is written in the history');
select throws_ok($$ select public.correct_last_action('00000000-0000-0000-0000-000000000101', 7) $$,
  'RN006', null, 'the cancellation before it can no longer be corrected');

-- Free trial
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000103', p_name => 'Music trial',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-01-31',
  p_recurrence_unit => 'month', p_recurrence_interval => 1, p_terms => '{"free_trial":true}'
);
select public.renew_item('00000000-0000-0000-0000-000000000103', 1, '2091-02-28');
select is((select free_trial from public.items where id = '00000000-0000-0000-0000-000000000103'),
  false, 'renewing removes the trial mark');
select public.correct_last_action('00000000-0000-0000-0000-000000000103', 2);
select is((select free_trial from public.items where id = '00000000-0000-0000-0000-000000000103'),
  true, 'correcting the renewal brings it back');

-- Contract end
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000104', p_name => 'Internet',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-07-31',
  p_terms => '{"contract_end":"2091-07-15"}'
);
select ok(public.calendar_entries('2091-07-01', '2091-07-31')
  @> '[{"kind":"contract_end","on_date":"2091-07-15","name":"Internet"}]'::jsonb,
  'the contract end is in the calendar');

-- The job sends nothing for a paused item, even a reminder left waiting.
select public.add_item(
  p_id => '00000000-0000-0000-0000-000000000105', p_name => 'Storage',
  p_category => 'other', p_due_type => 'renewal', p_due_date => '2091-01-31',
  p_reminders => '[{"days_before":1}]'
);
select public.pause_item('00000000-0000-0000-0000-000000000105', 1);
reset role;
update public.reminders r set status = 'pending', send_at = now() - interval '1 minute'
  from public.occurrences o where o.id = r.occurrence_id
  and o.item_id in ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000105');
select private.run_reminders();
select results_eq(
  $$ select item_id::text from public.notifications order by 1 $$,
  $$ values ('00000000-0000-0000-0000-000000000102') $$,
  'only the item that is not paused is notified'
);

-- User B can change nothing of user A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.item_list), 0::bigint, 'B sees none of A''s items');
select throws_ok($$ select public.pause_item('00000000-0000-0000-0000-000000000101', 7) $$,
  'P0002', null, 'B cannot pause it');
select throws_ok($$ select public.resume_item('00000000-0000-0000-0000-000000000105', 2, '2091-03-31') $$,
  'P0002', null, 'B cannot resume it');
select throws_ok($$ select public.set_cancel_pending('00000000-0000-0000-0000-000000000101', 7, true) $$,
  'P0002', null, 'B cannot mark it as being cancelled');
select throws_ok($$ select public.reactivate_item('00000000-0000-0000-0000-000000000101', 7, '2091-03-31') $$,
  'P0002', null, 'B cannot reactivate it');
select throws_ok(
  $$ select public.edit_item('00000000-0000-0000-0000-000000000101', 7, 'Mine', 'other', 'renewal',
       '2091-03-31', p_terms => '{"notice_days":1}') $$,
  'P0002', null, 'B cannot change its terms'
);

select * from finish();
rollback;
