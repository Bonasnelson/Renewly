-- Prices, introductory prices, payments and provider details, for two users.
begin;
create extension if not exists pgtap with schema extensions;
set local client_min_messages = error;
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

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- A monthly item due in 10 days, at 10.00 for the next 45 days and 15.00 after.
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a01', p_name => 'Internet',
  p_category => 'subscriptions', p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date + 10, p_cost => 10,
  p_recurrence_unit => 'month', p_recurrence_interval => 1,
  p_terms => jsonb_build_object('intro_ends', (now() at time zone 'America/Toronto')::date + 45,
    'price_after', 15, 'provider', '  Example Telecom  ', 'cancel_url', 'https://example.com/cancel'));

select results_eq(
  $$ select provider, cancel_url, price_after from public.item_list $$,
  $$ values ('Example Telecom', 'https://example.com/cancel', 15::numeric(12,2)) $$,
  'the provider details and the price after are kept'
);
select results_eq($$ select cost from public.price_changes order by id $$,
  $$ values (10::numeric(12,2)) $$, 'the history starts with the first cost');
select results_eq(
  $$ select distinct (e ->> 'on_date')::date > (now() at time zone 'America/Toronto')::date + 45,
       (e ->> 'cost')::numeric
     from jsonb_array_elements(public.calendar_entries((now() at time zone 'America/Toronto')::date,
       (now() at time zone 'America/Toronto')::date + 200)) e
     where e ->> 'kind' in ('due', 'expected')
     order by 1 $$,
  $$ values (false, 10::numeric), (true, 15::numeric) $$,
  'a coming date costs what will be in force on it'
);

-- A rise, the same cost again, then a fall
select public.edit_item(p_id => '00000000-0000-0000-0000-000000000a01', p_version => 1,
  p_name => 'Internet', p_category => 'subscriptions', p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date + 10, p_cost => 12,
  p_recurrence_unit => 'month', p_recurrence_interval => 1);
select public.edit_item(p_id => '00000000-0000-0000-0000-000000000a01', p_version => 2,
  p_name => 'Internet', p_category => 'subscriptions', p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date + 10, p_cost => 12,
  p_recurrence_unit => 'month', p_recurrence_interval => 1);
select public.edit_item(p_id => '00000000-0000-0000-0000-000000000a01', p_version => 3,
  p_name => 'Internet', p_category => 'subscriptions', p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date + 10, p_cost => 11,
  p_recurrence_unit => 'month', p_recurrence_interval => 1);
select results_eq($$ select cost from public.price_changes order by id $$,
  $$ values (10::numeric(12,2)), (12::numeric(12,2)), (11::numeric(12,2)) $$,
  'each change is kept, and saving the same cost adds nothing');
select is((select count(*) from public.notifications where kind = 'price_rise'), 1::bigint,
  'only the rise is shown, once');

-- A payment
select public.record_payment((select id from public.occurrences),
  9.50, (now() at time zone 'America/Toronto')::date);
select public.record_payment((select id from public.occurrences),
  11, (now() at time zone 'America/Toronto')::date);
select results_eq($$ select amount, currency from public.payments $$,
  $$ values (11::numeric(12,2), 'CAD') $$, 'one payment a date; recording again replaces it');
select is((select due_date from public.occurrences), (now() at time zone 'America/Toronto')::date + 10,
  'a payment moves no date');
select throws_ok(
  $$ select public.record_payment((select id from public.occurrences), 1,
       (now() at time zone 'America/Toronto')::date + 1) $$,
  '22023', null, 'a payment cannot be dated ahead');

-- Refused terms
select throws_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-000000000a02', p_name => 'x',
       p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
       p_terms => '{"cancel_url":"javascript:alert(1)"}') $$,
  '23514', null, 'only a web address is taken as a link');
select throws_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-000000000a02', p_name => 'x',
       p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
       p_terms => '{"intro_ends":"2090-01-01"}') $$,
  '23514', null, 'an introductory price needs the price after it');

-- An introductory price that has ended
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a03', p_name => 'Gym',
  p_category => 'memberships', p_due_type => 'billing', p_due_date => '2091-01-01', p_cost => 20,
  p_terms => jsonb_build_object('intro_ends', (now() at time zone 'America/Toronto')::date - 1,
    'price_after', 30));
-- A date from the introductory period that is still open
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a04', p_name => 'Phone',
  p_category => 'subscriptions', p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date - 2, p_cost => 40,
  p_terms => jsonb_build_object('intro_ends', (now() at time zone 'America/Toronto')::date - 1,
    'price_after', 60));
reset role;
select is(private.end_intro_prices(), 1, 'only the price with no open date from the period moves');
select is(private.end_intro_prices(), 0, 'and only once');
set local role authenticated;
select results_eq(
  $$ select cost, intro_ends is null from public.items
     where id = '00000000-0000-0000-0000-000000000a03' $$,
  $$ values (30::numeric(12,2), true) $$, 'the price after becomes the cost');

-- Separation
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty(
  $$ select item_id from public.price_changes union all select item_id from public.payments $$,
  'B sees none of A''s prices or payments');
select throws_ok($$ select public.remove_payment('00000000-0000-0000-0000-000000000a01') $$,
  'P0002', null, 'B removes nothing of A''s');
reset role;
create temporary table a_date as select id from public.occurrences limit 1;
grant select on a_date to authenticated;
set local role authenticated;
select throws_ok($$ select public.record_payment((select id from a_date), 1, '2020-01-01') $$,
  'P0002', null, 'B cannot record a payment on A''s date');

select * from finish();
rollback;
