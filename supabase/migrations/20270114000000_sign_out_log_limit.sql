-- Signing out everywhere adds one line a minute to the account log at most: the function can be
-- called directly and without limit, and each call added a row. Devices are removed on every call.
create or replace function public.sign_out_everywhere()
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.push_devices d where d.user_id = (select auth.uid());
  select private.log_account((select auth.uid()), 'sign_out_everywhere')
  where not exists (select 1 from public.account_events e
    where e.user_id = (select auth.uid()) and e.kind = 'sign_out_everywhere'
      and e.at > now() - interval '1 minute');
$$;
