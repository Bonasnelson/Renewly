-- Phase 6: onboarding, export, account deletion and signing out everywhere.
-- Adds one column, one table and four functions. No existing value is changed, except that
-- accounts which already hold an item are marked as onboarded.

alter table public.profiles add column onboarded_at timestamptz;

update public.profiles p set onboarded_at = now()
where exists (select 1 from public.items i where i.user_id = p.user_id);

-- Called when onboarding is finished or skipped. Until then every default already applies.
create function public.finish_onboarding()
returns void
language sql security definer
set search_path = ''
as $$
  update public.profiles p set onboarded_at = now()
  where p.user_id = (select auth.uid()) and p.onboarded_at is null;
$$;
grant execute on function public.finish_onboarding() to authenticated;

-- Deleted accounts, so that a restored backup can delete them again. A random id and nothing
-- else, closed to every request role.
create table public.deletions (
  user_id uuid primary key,
  deleted_at timestamptz not null default now()
);
alter table public.deletions enable row level security;
revoke all on table public.deletions from anon, authenticated, service_role;

-- Longer than a backup is kept (30 days).
select cron.schedule('renewly-forget-deletions', '17 4 * * *',
  $$ delete from public.deletions where deleted_at < now() - interval '60 days' $$);

-- Deletes the caller and nobody else: there is no parameter. Every table of the user's data
-- references the account and is emptied by cascade. The allow list is the one copy that does not.
create function public.delete_account()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := (select auth.uid());
begin
  if owner is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.deletions (user_id) values (owner) on conflict do nothing;
  delete from public.allowed_emails a
  using auth.users u
  where u.id = owner and lower(a.address) = lower(u.email);
  delete from auth.users u where u.id = owner;
end;
$$;
grant execute on function public.delete_account() to authenticated;

-- Push messages stop at once on every device. The sessions themselves are ended by the sign-in
-- service: the app signs out with the global scope after this.
create function public.sign_out_everywhere()
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.push_devices d where d.user_id = (select auth.uid());
$$;
grant execute on function public.sign_out_everywhere() to authenticated;

-- Everything Renewly holds about the caller. It runs with the caller's own rights, so the row
-- rules decide what is in it. Push keys and what a correction would restore are internal.
create function public.export_data()
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'email', (select auth.jwt() ->> 'email'),
    'profile', (select to_jsonb(p) - 'user_id' from public.profiles p),
    'items', (select coalesce(jsonb_agg(to_jsonb(i) - 'user_id' order by i.created_at, i.id), '[]')
      from public.items i),
    'occurrences', (select coalesce(jsonb_agg(to_jsonb(o) - 'user_id' order by o.item_id, o.due_date, o.id), '[]')
      from public.occurrences o),
    'reminder_rules', (select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.item_id, r.id), '[]')
      from public.reminder_rules r),
    'reminders', (select coalesce(jsonb_agg(to_jsonb(m) - 'user_id' order by m.send_at, m.id), '[]')
      from public.reminders m),
    'history', (select coalesce(jsonb_agg(to_jsonb(e) - 'user_id' - 'state_before' order by e.id), '[]')
      from public.item_events e),
    'notifications', (select coalesce(jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_at, n.id), '[]')
      from public.notifications n),
    'push_devices', (select coalesce(jsonb_agg(
        jsonb_build_object('name', d.name, 'show_names', d.show_names, 'created_at', d.created_at)
        order by d.created_at, d.id), '[]')
      from public.push_devices d),
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;
grant execute on function public.export_data() to authenticated;
