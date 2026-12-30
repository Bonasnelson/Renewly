-- What the privacy page says is deleted after 30 days and after 12 months.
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

select plan(5);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a01', p_name => 'Kept item',
  p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01');
select public.save_rule(p_id => '00000000-0000-0000-0000-0000000000e1', p_days_before => 1,
  p_repeat_daily => false);
reset role;

-- One row on each side of every limit.
insert into public.app_errors (type, page, version, at) values
  ('Error', '/old', 't', now() - interval '31 days'),
  ('Error', '/kept', 't', now() - interval '29 days');
insert into public.job_runs (result, ran_at) values
  ('failed', now() - interval '31 days'),
  ('failed', now() - interval '29 days');
insert into public.notifications (user_id, item_id, occurrence_id, kind, key, created_at)
  select o.user_id, o.item_id, o.id, 'reminder', v.key, now() - v.age
  from public.occurrences o,
    (values ('old', interval '12 months 1 day'), ('kept', interval '11 months')) v(key, age)
  where o.item_id = '00000000-0000-0000-0000-000000000a01';
insert into public.rule_runs (rule_id, user_id, item_id, occurrence_id, due_date, run_on, ran_at)
  select '00000000-0000-0000-0000-0000000000e1', o.user_id, o.item_id, o.id, v.day, v.day,
    now() - v.age
  from public.occurrences o,
    (values (date '2001-01-01', interval '12 months 1 day'),
            (date '2002-01-01', interval '11 months')) v(day, age)
  where o.item_id = '00000000-0000-0000-0000-000000000a01';
insert into public.account_events (user_id, kind, device, at) values
  ('00000000-0000-0000-0000-00000000000a', 'export', 'old', now() - interval '12 months 1 day'),
  ('00000000-0000-0000-0000-00000000000a', 'export', 'kept', now() - interval '11 months');

select private.run_reminders();
do $$ begin
  execute (select command from cron.job where jobname = 'renewly-forget-account-events');
end $$;

select results_eq($$ select page from public.app_errors where page in ('/old', '/kept') $$,
  $$ values ('/kept') $$, 'faults are kept for 30 days');
select is(
  (select count(*) from public.job_runs where result = 'failed'
     and ran_at < now() - interval '28 days'),
  1::bigint, 'job runs are kept for 30 days');
select results_eq($$ select key from public.notifications where key in ('old', 'kept') $$,
  $$ values ('kept') $$, 'notifications are kept for 12 months');
select results_eq($$ select due_date from public.rule_runs $$,
  $$ values (date '2002-01-01') $$, 'what the rules did is kept for 12 months');
select results_eq($$ select device from public.account_events where kind = 'export' $$,
  $$ values ('kept') $$, 'account actions are kept for 12 months');

select * from finish();
rollback;
