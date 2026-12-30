-- Release 1.1: import and bulk changes, between two users.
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

select plan(17);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

prepare import_two as select public.import_items('[
  {"p_id":"00000000-0000-0000-0000-000000000101","p_name":"=1+1","p_category":"other",
   "p_due_type":"renewal","p_due_date":"2091-01-31","p_reminders":[{"days_before":7}],
   "p_terms":{"notice_days":30,"contract_end":"2092-01-31"}},
  {"p_id":"00000000-0000-0000-0000-000000000102","p_name":"Passport","p_category":"other",
   "p_due_type":"renewal","p_due_date":"2091-03-31","p_reminders":null}]');

-- Import
select results_eq('import_two', $$ values (2) $$, 'every row is saved');
select results_eq('import_two', $$ values (0) $$, 'a second press saves nothing more');
select results_eq($$ select name from public.items order by id $$,
  $$ values ('=1+1'), ('Passport') $$, 'a formula typed in a cell stays text');
select results_eq($$ select notice_days, contract_end from public.items order by id $$,
  $$ values (30, '2092-01-31'::date), (null::integer, null::date) $$, 'the terms in a row are saved');
select throws_ok($$ select public.import_items('[
    {"p_id":"00000000-0000-0000-0000-000000000103","p_name":"Good","p_category":"other",
     "p_due_type":"renewal","p_due_date":"2091-01-31"},
    {"p_id":"00000000-0000-0000-0000-000000000104","p_name":"Bad","p_category":"no-such",
     "p_due_type":"renewal","p_due_date":"2091-01-31"}]') $$,
  '23514', null, 'one bad row refuses the file');
select is((select count(*) from public.items), 2::bigint, 'and nothing of it is saved');
select throws_ok($$ select public.import_items(
    (select jsonb_agg(jsonb_build_object('p_id', gen_random_uuid())) from generate_series(1, 501))) $$,
  '22023', null, '501 rows are refused');

-- Bulk changes
select throws_ok($$ select public.bulk_change('category', '[
    {"id":"00000000-0000-0000-0000-000000000101","version":1},
    {"id":"00000000-0000-0000-0000-000000000102","version":9}]', '"insurance"') $$,
  'RN001', null, 'one stale version refuses the whole change');
select is((select count(*) from public.items where category = 'other'), 2::bigint,
  'and neither item changed');
select is(public.bulk_change('move_dates', '[
    {"id":"00000000-0000-0000-0000-000000000101","version":1},
    {"id":"00000000-0000-0000-0000-000000000102","version":1}]', '28'),
  2, 'two dates are moved');
select results_eq($$ select due_date from public.item_list order by id $$,
  $$ values ('2091-02-28'::date), ('2091-04-28'::date) $$, 'by the number of days given');
select public.bulk_change('reminders',
  '[{"id":"00000000-0000-0000-0000-000000000102","version":2}]', '[{"days_before":30}]');
select results_eq($$ select r.remind_on from public.reminders r
    join public.occurrences o on o.id = r.occurrence_id
    where o.item_id = '00000000-0000-0000-0000-000000000102' and r.status = 'pending' $$,
  $$ values ('2091-03-29'::date) $$, 'the new reminders replace the old ones');
select throws_ok($$ select public.bulk_change('archive',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'version', 1))
     from generate_series(1, 101))) $$,
  '22023', null, '101 items are refused');

-- User B
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select throws_ok($$ select public.bulk_change('delete',
    '[{"id":"00000000-0000-0000-0000-000000000101","version":2}]') $$,
  'P0002', null, 'B cannot delete an item of A');
select throws_ok($$ select public.import_items('[
    {"p_id":"00000000-0000-0000-0000-000000000101","p_name":"Mine","p_category":"other",
     "p_due_type":"renewal","p_due_date":"2091-01-31"}]') $$,
  '23505', null, 'B cannot write over an item of A by its id');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.bulk_change('archive',
  '[{"id":"00000000-0000-0000-0000-000000000101","version":2}]');
select is((select state from public.item_list where id = '00000000-0000-0000-0000-000000000101'),
  'archived', 'an item is archived');
select public.bulk_change('delete', '[{"id":"00000000-0000-0000-0000-000000000101","version":3},
  {"id":"00000000-0000-0000-0000-000000000102","version":3}]');
select is((select count(*) from public.items), 0::bigint, 'and both are deleted');

select * from finish();
rollback;
