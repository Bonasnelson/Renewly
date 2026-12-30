-- A reminder moved "this one only" stands in for its rule for that date, not for a later one.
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

select plan(3);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}');
create temporary table clock as select (now() at time zone 'America/Toronto')::date as today;
grant select on clock to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.add_item(p_id => ('00000000-0000-0000-0000-0000000000a' || n)::uuid, p_name => 'Item ' || n,
  p_category => 'other', p_due_type => 'expiration', p_due_date => today + 200,
  p_reminders => '[{"days_before":30}]')
  from clock, generate_series(1, 3) n;

-- Items 1 and 2 have their reminder moved, this one only.
select public.move_reminder(r.id, c.today + 175)
  from clock c, public.reminders r join public.occurrences o on o.id = r.occurrence_id
  where o.item_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2');

select public.change_due_date(i.id, i.version, c.today + 565)
  from clock c, public.items i where i.id = '00000000-0000-0000-0000-0000000000a1';
select results_eq(
  $$ select r.remind_on from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-0000000000a1' and r.source = 'rule' and r.status = 'pending' $$,
  $$ select today + 535 from clock $$,
  'a new due date gets the rule''s reminder again');

select public.edit_item(p_id => i.id, p_version => i.version, p_name => i.name, p_category => i.category,
    p_due_type => i.due_type, p_due_date => c.today + 200, p_terms => '{"notice_days":60}')
  from clock c, public.items i where i.id = '00000000-0000-0000-0000-0000000000a2';
select results_eq(
  $$ select r.remind_on from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-0000000000a2' and r.source = 'rule' and r.status = 'pending' $$,
  $$ select today + 110 from clock $$,
  'and so do new notice days');

-- A reminder already sent is not made again when the item is scheduled anew, as after a change of
-- time zone that puts its hour ahead once more.
reset role;
update public.reminders r set status = 'sent', sent_at = now()
  from public.occurrences o
  where o.id = r.occurrence_id and o.item_id = '00000000-0000-0000-0000-0000000000a3';
select private.schedule('00000000-0000-0000-0000-0000000000a3');
select results_eq(
  $$ select r.status from public.reminders r join public.occurrences o on o.id = r.occurrence_id
     where o.item_id = '00000000-0000-0000-0000-0000000000a3' $$,
  $$ values ('sent') $$,
  'a sent reminder is not repeated');

select * from finish();
rollback;
