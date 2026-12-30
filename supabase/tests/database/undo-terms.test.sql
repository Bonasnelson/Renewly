-- Undoing a renewal brings back what was cleared after it: the introductory price and a pending
-- cancellation.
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

select plan(4);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}');
create temporary table clock as select (now() at time zone 'America/Toronto')::date as today;
grant select on clock to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- The introductory price ended yesterday; the date it still covers was not renewed yet.
select public.add_item(p_id => ('00000000-0000-0000-0000-0000000000a' || n)::uuid, p_name => 'Item ' || n,
  p_category => 'other', p_due_type => 'expiration', p_due_date => today - 5, p_cost => 10,
  p_terms => jsonb_build_object('intro_ends', today - 1, 'price_after', 20))
  from clock, generate_series(1, 2) n;
select public.add_item(p_id => '00000000-0000-0000-0000-0000000000a3', p_name => 'Item 3',
  p_category => 'other', p_due_type => 'expiration', p_due_date => today + 40)
  from clock;

-- Item 1 is renewed, then the job moves it to the price after.
select public.renew_item(i.id, i.version, c.today + 25)
  from clock c, public.items i where i.id = '00000000-0000-0000-0000-0000000000a1';
reset role;
select private.end_intro_prices();
set local role authenticated;
select public.correct_last_action(i.id, i.version)
  from public.items i where i.id = '00000000-0000-0000-0000-0000000000a1';
select results_eq(
  $$ select cost, intro_ends, price_after from public.items
     where id = '00000000-0000-0000-0000-0000000000a1' $$,
  $$ select 10.00, today - 1, 20.00 from clock $$,
  'undo after the price moved brings the introductory price back');

-- Item 2 is renewed with a new price, which drops the introductory one.
select public.renew_item(i.id, i.version, c.today + 25, 25)
  from clock c, public.items i where i.id = '00000000-0000-0000-0000-0000000000a2';
select public.correct_last_action(i.id, i.version)
  from public.items i where i.id = '00000000-0000-0000-0000-0000000000a2';
select results_eq(
  $$ select cost, intro_ends, price_after from public.items
     where id = '00000000-0000-0000-0000-0000000000a2' $$,
  $$ select 10.00, today - 1, 20.00 from clock $$,
  'and so does undo after a new price was typed');

select public.set_cancel_pending(i.id, i.version, true)
  from public.items i where i.id = '00000000-0000-0000-0000-0000000000a3';
select public.renew_item(i.id, i.version, c.today + 400)
  from clock c, public.items i where i.id = '00000000-0000-0000-0000-0000000000a3';
select public.correct_last_action(i.id, i.version)
  from public.items i where i.id = '00000000-0000-0000-0000-0000000000a3';
select isnt(
  (select cancel_requested_at from public.items where id = '00000000-0000-0000-0000-0000000000a3'),
  null, 'undo of a renewal keeps the cancellation that was asked');

-- Paused since the renewal: the undo still works, and the pause stays.
select public.renew_item(i.id, i.version, c.today + 400)
  from clock c, public.items i where i.id = '00000000-0000-0000-0000-0000000000a3';
select public.pause_item(i.id, i.version)
  from public.items i where i.id = '00000000-0000-0000-0000-0000000000a3';
select lives_ok($$ select public.correct_last_action(i.id, i.version)
  from public.items i where i.id = '00000000-0000-0000-0000-0000000000a3' $$,
  'undo works on an item paused since the renewal');

select * from finish();
rollback;
