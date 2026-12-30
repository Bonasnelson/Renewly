-- Sign-ins and account actions, for two users.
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

select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

update auth.users set last_sign_in_at = now() where id = '00000000-0000-0000-0000-00000000000a';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.add_push_device('https://fcm.googleapis.com/fcm/send/a', repeat('B', 87),
  repeat('A', 22), 'Kitchen tablet', false);
select public.create_feed_link();
select public.note_export();
select public.sign_out_everywhere();
-- A call repeated at once adds no line: the list below holds one.
select public.sign_out_everywhere();

select results_eq($$ select kind, device from public.account_events order by id $$,
  $$ values ('sign_in', null), ('device_added', 'Kitchen tablet'), ('feed_link_made', null),
       ('export', null), ('device_removed', 'Kitchen tablet'), ('sign_out_everywhere', null) $$,
  'each action is kept with no more than a device name');
select is(jsonb_array_length(public.export_data() -> 'account_events'), 6,
  'the export holds them');

reset role;
update public.account_events set at = at - interval '2 minutes' where kind = 'sign_out_everywhere';
set local role authenticated;
select public.sign_out_everywhere();
select is((select count(*) from public.account_events where kind = 'sign_out_everywhere'), 2::bigint,
  'and is logged again a minute later');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty($$ select id from public.account_events $$, 'B sees none of A''s');
select throws_ok($$ insert into public.account_events (user_id, kind)
  values ('00000000-0000-0000-0000-00000000000b', 'sign_in') $$, '42501', null,
  'nobody writes the log by hand');

-- Deleting an account that has a device and a calendar link still works.
select public.add_push_device('https://fcm.googleapis.com/fcm/send/b', repeat('B', 87),
  repeat('A', 22), 'Phone', false);
select public.create_feed_link();
select lives_ok($$ select public.delete_account() $$, 'the account is deleted');
reset role;
select is((select count(*) from public.account_events
  where user_id = '00000000-0000-0000-0000-00000000000b'), 0::bigint, 'and its log with it');

select * from finish();
rollback;
