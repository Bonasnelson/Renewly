-- The temporary database only. These are the made-up addresses of the end-to-end tests
-- (tests/e2e/helpers.ts): one for each screen width and purpose.
insert into public.allowed_emails (address)
select format('e2e-%s-%s@example.com', width, purpose)
from unnest(array['desktop', 'phone']) as width,
     unnest(array['save', 'fail', 'signout', 'return', 'screens', 'items', 'calendar', 'push', 'dashboard', 'feed', 'account', 'everywhere', 'leave', 'import', 'onboarding', 'cards', 'notices', 'files', 'wide']) as purpose;
