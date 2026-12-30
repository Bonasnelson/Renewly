-- Dashboard and analytics: figures, coming dates, the share handled on time and separation.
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

select plan(12);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

-- The users' own today.
create temporary table clock as select (now() at time zone 'America/Toronto')::date as today;
grant select on clock to authenticated, service_role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.add_item(p_id => '00000000-0000-0000-0000-000000000401', p_name => 'Overdue',
  p_category => 'other', p_due_type => 'billing', p_due_date => today - 10, p_cost => 5) from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000402', p_name => 'Once',
  p_category => 'other', p_due_type => 'expiration', p_due_date => today + 5,
  p_reminders => '[{"days_before":1}]') from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000403', p_name => 'Weekly',
  p_category => 'subscriptions', p_due_type => 'billing', p_due_date => today + 10, p_cost => 7,
  p_recurrence_unit => 'week', p_recurrence_interval => 1) from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000404', p_name => 'Monthly',
  p_category => 'subscriptions', p_due_type => 'billing', p_due_date => today + 40, p_cost => 10,
  p_recurrence_unit => 'month', p_recurrence_interval => 1) from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000405', p_name => 'Thirty days',
  p_category => 'memberships', p_due_type => 'renewal', p_due_date => today + 50, p_cost => 30,
  p_recurrence_unit => 'day', p_recurrence_interval => 30) from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000406', p_name => 'Biennial',
  p_category => 'insurance', p_due_type => 'renewal', p_due_date => today + 400, p_cost => 100,
  p_recurrence_unit => 'year', p_recurrence_interval => 2) from clock;

select results_eq(
  $$ select i->>'name', (i->>'yearly_cost')::numeric, (i->>'days_left')::int,
       (i->>'pending_reminders')::int, i->>'status'
     from jsonb_array_elements(public.figures()->'items') i $$,
  $$ values ('Overdue', null::numeric, -10, 0, 'overdue'),
     ('Once', null, 5, 1, 'due_soon'),
     ('Weekly', 365, 10, 0, 'upcoming'),
     ('Monthly', 120, 40, 0, 'upcoming'),
     ('Thirty days', 365, 50, 0, 'upcoming'),
     ('Biennial', 50, 400, 0, 'upcoming') $$,
  'yearly cost, days left, pending reminders and status of each item, soonest first');

-- An overdue date and one further than the twelfth month ahead are not "coming".
select results_eq(
  $$ select i.name, count(*) filter (where not (d->>'expected')::boolean)::int,
       bool_or((d->>'expected')::boolean)
     from jsonb_array_elements(public.figures()->'dates') d
     join public.items i on i.id = (d->>'item_id')::uuid
     group by i.name order by i.name $$,
  $$ values ('Monthly', 1, true), ('Once', 1, false), ('Thirty days', 1, true), ('Weekly', 1, true) $$,
  'each coming item has its open date, and repeating ones their expected dates');

select public.add_item(p_id => '00000000-0000-0000-0000-000000000407', p_name => 'Gym',
  p_category => 'memberships', p_due_type => 'renewal', p_due_date => today + 100, p_cost => 60,
  p_recurrence_unit => 'year', p_recurrence_interval => 1) from clock;
select public.cancel_item('00000000-0000-0000-0000-000000000407', 1);
select results_eq(
  $$ select i->>'state', (i->>'cancelled')::boolean, (i->>'yearly_cost')::numeric
     from jsonb_array_elements(public.figures()->'items') i where i->>'name' = 'Gym' $$,
  $$ values ('ended', true, 60::numeric) $$,
  'a cancelled item shows the yearly cost it stopped');

-- History. Skipped: handled ten days late. Today: handled today. Auto: renews by itself.
-- Late entry: already past when it was added, so it never counts.
select public.add_item(p_id => '00000000-0000-0000-0000-000000000408', p_name => 'Skipped',
  p_category => 'other', p_due_type => 'billing', p_due_date => today - 20) from clock;
select public.skip_item('00000000-0000-0000-0000-000000000408', 1);
select public.add_item(p_id => '00000000-0000-0000-0000-000000000409', p_name => 'Today',
  p_category => 'insurance', p_due_type => 'renewal', p_due_date => today) from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000410', p_name => 'Auto',
  p_category => 'subscriptions', p_due_type => 'billing', p_due_date => today - 40, p_cost => 9,
  p_recurrence_unit => 'month', p_recurrence_interval => 1, p_auto_renew => true) from clock;
select public.add_item(p_id => '00000000-0000-0000-0000-000000000411', p_name => 'Late entry',
  p_category => 'other', p_due_type => 'billing', p_due_date => today - 2) from clock;

reset role;
update public.items set created_at = '2020-01-01' where id <> '00000000-0000-0000-0000-000000000411';
insert into public.reminders (occurrence_id, user_id, source, remind_on, remind_at, send_at,
    sent_at, status)
  select o.id, o.user_id, 'chosen', c.today - 7, '09:00', now() - interval '7 days',
    now() - interval '7 days', 'sent'
  from public.occurrences o, clock c
  where o.item_id = '00000000-0000-0000-0000-000000000409';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.cancel_item('00000000-0000-0000-0000-000000000409', 1);
select public.renew_due_items();

select results_eq(
  $$ select k->>'name', k->>'outcome', (k->>'on_time')::boolean, (k->>'days_early')::int,
       (k->>'reminder_days_before')::int
     from jsonb_array_elements(
       public.kept_up((select today - 60 from clock), (select today from clock))) k
     where (k->>'counted')::boolean $$,
  $$ values ('Skipped', 'no_action', false, -20, null::int),
     ('Overdue', null, false, null, null),
     ('Today', 'cancelled', true, 0, 7) $$,
  'handled late, still overdue and handled on the day after a reminder');

select results_eq(
  $$ select k->>'name', count(*)::int
     from jsonb_array_elements(
       public.kept_up((select today - 60 from clock), (select today from clock))) k
     where not (k->>'counted')::boolean group by 1 $$,
  $$ values ('Auto', 2) $$,
  'dates that renewed with nobody deciding are listed apart');

select is_empty(
  $$ select 1 from jsonb_array_elements(
       public.kept_up((select today - 60 from clock), (select today from clock))) k
     where k->>'name' = 'Late entry' $$,
  'a date already past when its item was added is left out');

select throws_ok($$ select public.kept_up(current_date, current_date - 1) $$, '22023', null,
  'a backwards range is refused');
select throws_ok($$ select public.on_time_share(current_date - 60, current_date) $$, '42501', null,
  'a user cannot read the share across users');

-- Another user
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is(public.figures()->'items', '[]'::jsonb, 'another user sees none of these items');
select public.add_item(p_id => '00000000-0000-0000-0000-000000000412', p_name => 'Theirs',
  p_category => 'other', p_due_type => 'billing', p_due_date => today - 1) from clock;

reset role;
update public.items set created_at = '2020-01-01' where id = '00000000-0000-0000-0000-000000000412';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select results_eq(
  $$ select k->>'name' from jsonb_array_elements(
       public.kept_up((select today - 60 from clock), (select today from clock))) k $$,
  $$ values ('Theirs') $$,
  'and only their own history');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select public.figures() $$, '42501', null, 'a visitor has no figures');

set local role service_role;
select is(
  public.on_time_share((select today - 60 from clock), (select today from clock)),
  '{"users": 2, "counted": 4, "on_time": 1}'::jsonb,
  'the share across users counts dates, not items or names');

select * from finish();
rollback;
