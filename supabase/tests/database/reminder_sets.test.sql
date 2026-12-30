-- Release 1.1: named reminder sets, between two users.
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

select plan(9);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.save_reminder_set('00000000-0000-0000-0000-000000000301', ' Passports ', '{180,90,30}');
select public.save_reminder_set('00000000-0000-0000-0000-000000000301', 'Passports', '{180,30}', '09:00');
select results_eq($$ select name, days, remind_at from public.reminder_sets $$,
  $$ values ('Passports', '{180,30}'::integer[], '09:00'::time) $$,
  'saving the same set again changes it');
select throws_ok($$ select public.save_reminder_set(gen_random_uuid(), 'passports', '{1}') $$,
  '23505', null, 'two sets cannot share a name');
select throws_ok($$ select public.save_reminder_set(gen_random_uuid(), 'Empty', '{}') $$,
  '23514', null, 'a set has at least one day');
select public.save_reminder_set(gen_random_uuid(), 'Set ' || n, '{7}') from generate_series(2, 10) n;
select throws_ok($$ select public.save_reminder_set(gen_random_uuid(), 'Eleventh', '{7}') $$,
  'RN010', null, 'an eleventh set is refused');
select is(jsonb_array_length(public.export_data() -> 'reminder_sets'), 10,
  'the export holds the sets');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.reminder_sets), 0::bigint, 'B sees none of A''s sets');
select throws_ok(
  $$ select public.save_reminder_set('00000000-0000-0000-0000-000000000301', 'Mine', '{1}') $$,
  'P0002', null, 'B cannot write over a set of A');
select throws_ok(
  $$ select public.delete_reminder_set('00000000-0000-0000-0000-000000000301') $$,
  'P0002', null, 'B cannot delete it');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.delete_reminder_set('00000000-0000-0000-0000-000000000301');
select is((select count(*) from public.reminder_sets), 9::bigint, 'A deletes a set');

select * from finish();
rollback;
