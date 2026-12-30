-- The figures with the most active items an account can hold.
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

create temporary table clock as select (now() at time zone 'America/Toronto')::date as today;
grant select on clock to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- 100 overdue at 5, 200 due in five days at 10, 200 yearly at 120 due in a hundred days. None of
-- these dates depends on the month the test runs in.
select is(
  public.import_items((
    select jsonb_agg(jsonb_build_object(
      'p_id', gen_random_uuid(), 'p_name', 'Item ' || n, 'p_category', 'other',
      'p_due_type', 'billing',
      'p_due_date', today + case when n <= 100 then -10 when n <= 300 then 5 else 100 end,
      'p_cost', case when n <= 100 then 5 when n <= 300 then 10 else 120 end,
      'p_recurrence_unit', case when n > 300 then 'year' end,
      'p_recurrence_interval', case when n > 300 then 1 end))
    from clock, generate_series(1, 500) n)),
  500, 'five hundred items are imported');

create temporary table figures as select public.figures() as f;

select results_eq(
  $$ select i->>'status', count(*)::int, sum((i->>'cost')::numeric)
     from figures, jsonb_array_elements(f->'items') i group by 1 order by 1 $$,
  $$ values ('due_soon', 200, 2000::numeric), ('overdue', 100, 500), ('upcoming', 200, 24000) $$,
  'every item is there, with its status and cost');

select is(
  (select sum((i->>'yearly_cost')::numeric) from figures, jsonb_array_elements(f->'items') i),
  24000::numeric, 'the yearly cost adds up over the 200 that repeat');

select results_eq(
  $$ select (d->>'expected')::boolean, count(*)::int, sum((d->>'cost')::numeric)
     from figures, jsonb_array_elements(f->'dates') d group by 1 $$,
  $$ values (false, 400, 26000::numeric) $$,
  'each coming date is there once, and no overdue one');

select throws_ok(
  $$ select public.add_item(p_id => gen_random_uuid(), p_name => 'One more', p_category => 'other',
       p_due_type => 'billing', p_due_date => '2091-01-01') $$,
  'RN002', null, 'and no room is left for another');

select * from finish();
rollback;
