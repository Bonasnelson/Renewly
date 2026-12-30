-- Only listed addresses can create an account.
-- The sign-in service's role cannot be assumed from a test, so its row rule is checked by name.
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

select plan(14);

insert into public.allowed_emails (address) values ('listed@example.com'), ('Mixed.Case@Example.com');

select is(
  public.refuse_unlisted_email('{"user":{"email":"listed@example.com"}}'),
  '{}'::jsonb, 'a listed address is accepted'
);
select is(
  public.refuse_unlisted_email('{"user":{"email":"Listed@EXAMPLE.com"}}'),
  '{}'::jsonb, 'capitals at sign-up do not matter'
);
select is(
  public.refuse_unlisted_email('{"user":{"email":"mixed.case@example.com"}}'),
  '{}'::jsonb, 'capitals in the list do not matter'
);
select is(
  public.refuse_unlisted_email('{"user":{"email":"other@example.com"}}'),
  '{"error":{"http_code":403,"message":"not_listed"}}'::jsonb,
  'an unlisted address is refused'
);
select is(
  public.refuse_unlisted_email('{"user":{}}'),
  '{"error":{"http_code":403,"message":"not_listed"}}'::jsonb,
  'a sign-up without an address is refused'
);
select is(
  public.refuse_unlisted_email('{"user":{"email":"l_sted@example.com"}}'),
  '{"error":{"http_code":403,"message":"not_listed"}}'::jsonb,
  'the address is compared as text, not as a pattern'
);

select throws_ok(
  $$ insert into public.allowed_emails (address) values ('LISTED@example.com') $$,
  '23505', null, 'one address cannot be listed twice with different capitals'
);
select throws_ok(
  $$ insert into public.allowed_emails (address) values (' spaced@example.com') $$,
  '23514', null, 'an address with a stray space is not accepted into the list'
);

select policies_are('public', 'allowed_emails', array['auth server reads the list']);
select policy_roles_are('public', 'allowed_emails', 'auth server reads the list', array['supabase_auth_admin']);

set local role anon;
select throws_ok(
  $$ select public.refuse_unlisted_email('{"user":{"email":"listed@example.com"}}') $$,
  '42501', null, 'a visitor cannot probe the list through the hook'
);

set local role authenticated;
select throws_ok($$ select * from public.allowed_emails $$, '42501', null, 'a user cannot read the list');
select throws_ok(
  $$ insert into public.allowed_emails (address) values ('friend@example.com') $$,
  '42501', null, 'a user cannot add to the list'
);
select throws_ok(
  $$ select public.refuse_unlisted_email('{"user":{"email":"listed@example.com"}}') $$,
  '42501', null, 'a user cannot probe the list through the hook'
);

reset role;
select * from finish();
rollback;
