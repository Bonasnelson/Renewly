-- An account whose address is never confirmed is deleted after 7 days, and no other account is.
begin;
create extension if not exists pgtap with schema extensions;

select plan(3);

insert into public.allowed_emails (address) values ('old@unconfirmed.example.com');

-- One account on each side of the limit, and one for each reason to keep an old one.
insert into auth.users (id, email, created_at, confirmation_sent_at, recovery_sent_at,
    email_confirmed_at, phone_confirmed_at, last_sign_in_at)
  select gen_random_uuid(), v.name || '@unconfirmed.example.com', now() - v.made, now() - v.confirmation,
    now() - v.recovery, now() - v.email_confirmed, now() - v.phone_confirmed, now() - v.signed_in
  from (values
    ('old', interval '7 days 1 hour', interval '7 days 1 hour',
      null::interval, null::interval, null::interval, null::interval),
    ('recent', interval '6 days 23 hours', interval '6 days 23 hours', null, null, null, null),
    ('sent-again', interval '30 days', interval '1 day', null, null, null, null),
    ('reset-asked', interval '30 days', interval '30 days', interval '1 day', null, null, null),
    ('confirmed', interval '30 days', null, null, interval '29 days', null, null),
    ('phone', interval '30 days', null, null, null, interval '29 days', null),
    ('signed-in', interval '30 days', null, null, null, null, interval '29 days')
  ) v(name, made, confirmation, recovery, email_confirmed, phone_confirmed, signed_in);

do $$ begin
  execute (select command from cron.job where jobname = 'renewly-forget-unconfirmed');
end $$;

select results_eq(
  $$ select split_part(email, '@', 1)::text from auth.users where email like '%@unconfirmed.example.com'
     order by 1 $$,
  $$ values ('confirmed'), ('phone'), ('recent'), ('reset-asked'), ('sent-again'), ('signed-in') $$,
  'only an account never confirmed for 7 days is deleted');
select is(
  (select count(*) from public.profiles p left join auth.users u on u.id = p.user_id
     where u.id is null),
  0::bigint, 'its profile goes with it');
select is(
  (select count(*) from public.allowed_emails where address = 'old@unconfirmed.example.com'),
  1::bigint, 'the address stays on the sign-up list');

select * from finish();
rollback;
