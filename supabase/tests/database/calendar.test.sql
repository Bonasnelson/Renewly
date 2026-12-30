-- The feed link and the calendar reads: secret, replacement, removal and separation of two users.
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

select plan(17);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

create temporary table links (n integer primary key, secret text not null);
grant select, insert on links to anon, authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.add_item('00000000-0000-0000-0000-000000000301', 'Lease', 'other', 'renewal',
  current_date + 30, p_notes => 'private note', p_cost => 12, p_recurrence_unit => 'year',
  p_recurrence_interval => 1, p_reminders => '[{"days_before":10}]');

insert into links select 1, public.create_feed_link();
select matches((select secret from links where n = 1), '^[0-9a-f]{64}$', 'a long random secret');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select results_eq(
  $$ select e->>'kind', (e->>'date')::date - current_date, e->>'name'
     from jsonb_array_elements(public.read_feed((select secret from links where n = 1))->'entries') e $$,
  $$ values ('reminder', 20, 'Lease'), ('due', 30, 'Lease') $$,
  'a visitor with the secret reads the due date and the reminder, and no expected date');
select doesnt_match(public.read_feed((select secret from links where n = 1))::text,
  'private note|cost|notes', 'the feed holds no notes and no costs');
select is(public.read_feed(repeat('0', 64)), null, 'an unknown secret reads nothing');
select throws_ok($$ select * from public.feed_links $$, '42501', null,
  'a visitor cannot read the link table');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
insert into links select 2, public.create_feed_link();
select is(public.read_feed((select secret from links where n = 1)), null, 'a replaced link stops');
select isnt(public.read_feed((select secret from links where n = 2)), null, 'the new link works');

select results_eq(
  $$ select e->>'kind', (e->>'on_date')::date
     from jsonb_array_elements(public.calendar_entries(current_date, current_date + 800)) e $$,
  $$ values ('reminder', current_date + 20), ('due', current_date + 30),
     ('expected', (current_date + 30 + interval '1 year')::date) $$,
  'the calendar adds the repeats of the next 24 months, marked expected');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
insert into links select 3, public.create_feed_link();
select is(public.read_feed((select secret from links where n = 3))->'entries', '[]'::jsonb,
  'another user''s feed holds only their own dates');
select is(public.calendar_entries(current_date, current_date + 800), '[]'::jsonb,
  'another user''s calendar holds only their own dates');
select throws_ok($$ select public.calendar_entries(current_date, current_date + 801) $$, '22023',
  null, 'too long a range is refused');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.archive_item('00000000-0000-0000-0000-000000000301', 1);
select is(public.calendar_entries(current_date, current_date + 800), '[]'::jsonb,
  'an archived item leaves the calendar');
select public.remove_feed_link();
select is(public.read_feed((select secret from links where n = 2)), null, 'a removed link stops');

-- Kept before the date (PRD 86): a self-renewing item and an ordinary one, both renewed early.
select public.add_item('00000000-0000-0000-0000-000000000302', 'Music', 'subscriptions', 'billing',
  current_date + 30, p_cost => 10, p_recurrence_unit => 'month', p_recurrence_interval => 1,
  p_auto_renew => true);
select public.add_item('00000000-0000-0000-0000-000000000303', 'Permit', 'other', 'renewal',
  current_date + 40);
select public.renew_item('00000000-0000-0000-0000-000000000302', 1, current_date + 60, 15);
select public.renew_item('00000000-0000-0000-0000-000000000303', 1, current_date + 400);
insert into links select 4, public.create_feed_link();

select results_eq(
  $$ select e->>'name', (e->>'on_date')::date - current_date, (e->>'cost')::numeric
     from jsonb_array_elements(public.calendar_entries(current_date, current_date + 45)) e
     where (e->>'kept')::boolean $$,
  $$ values ('Music', 30, 10::numeric) $$,
  'the kept date stays at what it cost then, and an ordinary early renewal is not marked');
select results_eq(
  $$ select e->>'name', (e->>'date')::date - current_date
     from jsonb_array_elements(public.read_feed((select secret from links where n = 4))->'entries') e
     where (e->>'kept')::boolean $$,
  $$ values ('Music', 30) $$,
  'the feed holds it too');
select is(
  (select count(*) from jsonb_array_elements(public.figures()->'dates') d
    where (d->>'kept')::boolean),
  1::bigint, 'and the amounts due');

reset role;
update public.occurrences set due_date = current_date - 5
  where item_id = '00000000-0000-0000-0000-000000000302' and outcome = 'renewed';
set local role authenticated;
select is_empty(
  $$ select e from jsonb_array_elements(public.calendar_entries(current_date - 30, current_date + 45)) e
     where (e->>'kept')::boolean $$,
  'once the date has passed it is gone');

select * from finish();
rollback;
