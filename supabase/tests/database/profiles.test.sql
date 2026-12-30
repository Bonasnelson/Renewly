-- Profile creation, separation between two users, save_profile.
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

select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"language":"fr","timezone":"America/Vancouver"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"language":"de","timezone":"Mars/Olympus"}'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', null);

select results_eq(
  $$ select user_id, language, timezone, theme, saved_at is null from public.profiles
     where user_id in ('00000000-0000-0000-0000-00000000000a',
                       '00000000-0000-0000-0000-00000000000b',
                       '00000000-0000-0000-0000-00000000000c')
     order by user_id $$,
  $$ values
    ('00000000-0000-0000-0000-00000000000a'::uuid, 'fr', 'America/Vancouver', 'system', true),
    ('00000000-0000-0000-0000-00000000000b'::uuid, 'en', 'America/Toronto', 'system', true),
    ('00000000-0000-0000-0000-00000000000c'::uuid, 'en', 'America/Toronto', 'system', true) $$,
  'each new account gets a never-saved profile; unknown values become the defaults'
);

-- Signed in as A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  $$ select user_id from public.profiles $$,
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid) $$,
  'A reads only the profile of A'
);
select throws_ok(
  $$ update public.profiles set theme = 'dark' where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  '42501', null, 'A cannot update B directly'
);
select throws_ok(
  $$ delete from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  '42501', null, 'A cannot delete B'
);
select throws_ok(
  $$ insert into public.profiles (user_id) values ('00000000-0000-0000-0000-00000000000d') $$,
  '42501', null, 'A cannot create a profile directly'
);

select lives_ok(
  $$ select public.save_profile('en', 'Europe/Paris', 'dark') $$,
  'A saves a valid profile'
);
select results_eq(
  $$ select language, timezone, theme, saved_at is not null from public.profiles $$,
  $$ values ('en', 'Europe/Paris', 'dark', true) $$,
  'the saved values are there, marked as saved'
);
select throws_ok(
  $$ select public.save_profile('en', 'Mars/Olympus', 'dark') $$,
  '22023', null, 'unknown timezone refused'
);
select throws_ok(
  $$ select public.save_profile('en', null, 'dark') $$,
  '22023', null, 'missing timezone refused'
);
select throws_ok(
  $$ select public.save_profile('de', 'Europe/Paris', 'dark') $$,
  '23514', null, 'unknown language refused'
);
select throws_ok(
  $$ select public.save_profile('en', 'Europe/Paris', 'pink') $$,
  '23514', null, 'unknown theme refused'
);
select results_eq(
  $$ select language, timezone, theme from public.profiles $$,
  $$ values ('en', 'Europe/Paris', 'dark') $$,
  'a refused save changes nothing'
);

reset role;
select results_eq(
  $$ select language, timezone, theme, saved_at is null from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  $$ values ('en', 'America/Toronto', 'system', true) $$,
  'saving as A left B unchanged'
);

-- A session whose account has no profile must not be told the save worked.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}';
select throws_ok(
  $$ select public.save_profile('en', 'Europe/Paris', 'dark') $$,
  'P0002', null, 'saving without a profile fails'
);

-- A visitor.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from public.profiles $$, '42501', null, 'a visitor cannot read profiles');
select throws_ok($$ select * from public.allowed_emails $$, '42501', null, 'a visitor cannot read the address list');
select throws_ok(
  $$ select public.save_profile('en', 'Europe/Paris', 'dark') $$,
  '42501', null, 'a visitor cannot save a profile'
);

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is_empty(
  $$ select 1 from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  'deleting the account deletes its profile'
);

select * from finish();
rollback;
