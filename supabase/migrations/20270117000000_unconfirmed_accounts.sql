-- Accounts whose address is never confirmed are deleted after 7 days, as the privacy page says.
-- Adds one function and one scheduled job, and changes no row by itself. From its next run on, the
-- job deletes such accounts, including ones that are already there. A deleted account comes back
-- only from a backup. Going back: select cron.unschedule('renewly-forget-unconfirmed');
-- then drop function private.forget_unconfirmed();

-- The 7 days count from the last message sent for the account, so a link just sent still works.
-- An account that was ever confirmed or signed in is not touched. The sign-up list is not either:
-- the address may sign up again.
create function private.forget_unconfirmed()
returns void
language sql
set search_path = ''
as $$
  delete from auth.users
  where email_confirmed_at is null and phone_confirmed_at is null and last_sign_in_at is null
    and greatest(created_at, confirmation_sent_at, recovery_sent_at) < now() - interval '7 days';
$$;

select cron.schedule('renewly-forget-unconfirmed', '27 4 * * *', 'select private.forget_unconfirmed()');
