-- Reminder rules run by the job, and checklists, for two users.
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

select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');
-- So that "today at the reminder time" has passed whenever the test runs.
update public.profiles set reminder_time = '00:00';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- Due in 5 days: a policy at 200, and a gym at 20.
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a01', p_name => 'Home policy',
  p_category => 'insurance', p_due_type => 'renewal',
  p_due_date => (now() at time zone 'America/Toronto')::date + 5, p_cost => 200);
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a02', p_name => 'Gym',
  p_category => 'memberships', p_due_type => 'billing',
  p_due_date => (now() at time zone 'America/Toronto')::date + 5, p_cost => 20);

-- Two rules that both match the policy only, and one whose day has not come.
select public.save_rule(p_id => '00000000-0000-0000-0000-0000000000e1', p_days_before => 10,
  p_repeat_daily => false, p_category => 'insurance');
select public.save_rule(p_id => '00000000-0000-0000-0000-0000000000e2', p_days_before => 5,
  p_repeat_daily => true, p_cost_over => 100, p_currency => 'CAD');
select public.save_rule(p_id => '00000000-0000-0000-0000-0000000000e3', p_days_before => 4,
  p_repeat_daily => true);

reset role;
select private.run_reminders();
select private.run_reminders();
set local role authenticated;

select results_eq($$ select rule_id from public.rule_runs order by rule_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000e1'::uuid),
       ('00000000-0000-0000-0000-0000000000e2'::uuid) $$,
  'each matching rule ran once, though the job ran twice');
select results_eq($$ select item_id, kind from public.notifications $$,
  $$ values ('00000000-0000-0000-0000-000000000a01'::uuid, 'reminder') $$,
  'one notification for the date');
select results_eq($$ select version from public.items order by id $$, $$ values (1), (1) $$,
  'no item was changed');

select throws_ok(
  $$ select public.save_rule(p_id => gen_random_uuid(), p_days_before => 1,
       p_repeat_daily => false, p_cost_over => 5) $$,
  '23514', null, 'an amount needs its currency');

-- A checklist on the policy
select public.save_step('00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-000000000a01', ' Compare two offers ');
select public.tick_step('00000000-0000-0000-0000-0000000000d1',
  (select id from public.occurrences where item_id = '00000000-0000-0000-0000-000000000a01'), true);
select public.tick_step('00000000-0000-0000-0000-0000000000d1',
  (select id from public.occurrences where item_id = '00000000-0000-0000-0000-000000000a01'), true);
select results_eq($$ select name from public.checklist_steps $$,
  $$ values ('Compare two offers') $$, 'the step is kept');
select is((select count(*) from public.checklist_ticks), 1::bigint, 'ticked once');
select throws_ok(
  $$ select public.tick_step('00000000-0000-0000-0000-0000000000d1',
       (select id from public.occurrences where item_id = '00000000-0000-0000-0000-000000000a02'),
       true) $$,
  'P0002', null, 'a step is not ticked for another item''s date');
select lives_ok(
  $$ select public.save_step(gen_random_uuid(), '00000000-0000-0000-0000-000000000a01', 's' || n)
     from generate_series(2, 20) n $$,
  'twenty steps');
select throws_ok(
  $$ select public.save_step(gen_random_uuid(), '00000000-0000-0000-0000-000000000a01', 's21') $$,
  'RN014', null, 'not twenty-one');
select lives_ok(
  $$ select public.save_rule(p_id => gen_random_uuid(), p_days_before => 1, p_repeat_daily => false)
     from generate_series((select count(*) + 1 from public.automation_rules)::int, 20) n $$,
  'twenty rules');
select throws_ok(
  $$ select public.save_rule(p_id => gen_random_uuid(), p_days_before => 1, p_repeat_daily => false) $$,
  'RN013', null, 'not twenty-one rules');

-- Separation
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty(
  $$ select user_id from public.automation_rules union all select user_id from public.rule_runs
     union all select user_id from public.checklist_steps
     union all select user_id from public.checklist_ticks $$,
  'B sees none of A''s rules, history or checklists');
select throws_ok($$ select public.delete_rule('00000000-0000-0000-0000-0000000000e1') $$,
  'P0002', null, 'B cannot delete A''s rule');
select throws_ok(
  $$ select public.save_step(gen_random_uuid(), '00000000-0000-0000-0000-000000000a01', 'x') $$,
  'P0002', null, 'B cannot add a step to A''s item');
select throws_ok(
  $$ select public.save_rule(p_id => '00000000-0000-0000-0000-0000000000e1', p_days_before => 1,
       p_repeat_daily => false) $$,
  'P0002', null, 'B cannot take over A''s rule');

select * from finish();
rollback;
