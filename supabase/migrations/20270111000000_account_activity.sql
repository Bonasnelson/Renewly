-- Release 2.0, package F: sign-ins and account actions, shown to the user and kept 12 months. No
-- address and nothing about a device beyond the name the user gave it. Adds one table, its triggers
-- and one function. Reports are read from the lists that exist. Going back means dropping the
-- triggers and restoring the earlier sign_out_everywhere and export.

create table public.account_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('sign_in', 'sign_out_everywhere', 'feed_link_made',
    'feed_link_removed', 'device_added', 'device_removed', 'export')),
  device text check (char_length(device) <= 60),
  at timestamptz not null default now()
);
create index account_events_of_user on public.account_events (user_id, id desc);
alter table public.account_events enable row level security;
create policy "read own account events" on public.account_events
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.account_events to authenticated;

-- Nothing is written for a user who is being deleted: their rows leave with them.
create function private.log_account(owner uuid, what text, device_name text default null)
returns void
language sql
set search_path = ''
as $$
  insert into public.account_events (user_id, kind, device)
    select u.id, what, left(device_name, 60) from auth.users u where u.id = owner
$$;

create function private.note_sign_in()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at then
    perform private.log_account(new.id, 'sign_in');
  end if;
  return null;
end;
$$;
create trigger note_sign_in after update of last_sign_in_at on auth.users
  for each row execute function private.note_sign_in();

create function private.note_feed_link()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.log_account(old.user_id, 'feed_link_removed');
  else
    perform private.log_account(new.user_id, 'feed_link_made');
  end if;
  return null;
end;
$$;
create trigger note_feed_link after insert or delete or update of secret_hash on public.feed_links
  for each row execute function private.note_feed_link();

create function private.note_device()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.log_account(old.user_id, 'device_removed', old.name);
  else
    perform private.log_account(new.user_id, 'device_added', new.name);
  end if;
  return null;
end;
$$;
create trigger note_device after insert or delete on public.push_devices
  for each row execute function private.note_device();

create or replace function public.sign_out_everywhere()
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.push_devices d where d.user_id = (select auth.uid());
  select private.log_account((select auth.uid()), 'sign_out_everywhere');
$$;

-- The export itself only reads, so the app says when it hands one out.
create function public.note_export()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  perform private.log_account(owner, 'export');
end;
$$;

select cron.schedule('renewly-forget-account-events', '47 4 * * *',
  $$ delete from public.account_events where at < now() - interval '12 months' $$);

create or replace function public.export_data()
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
    'reminder_sets', (select coalesce(jsonb_agg(to_jsonb(s) - 'user_id' order by s.created_at, s.id), '[]')
      from public.reminder_sets s),
    'price_changes', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.id), '[]')
      from public.price_changes c),
    'payments', (select coalesce(jsonb_agg(to_jsonb(y) - 'user_id' order by y.paid_on, y.occurrence_id), '[]')
      from public.payments y),
    'categories', (select coalesce(jsonb_agg(to_jsonb(u) - 'user_id' order by u.created_at, u.id), '[]')
      from public.user_categories u),
    'extra_fields', (select coalesce(jsonb_agg(to_jsonb(d) - 'user_id' order by d.created_at, d.id), '[]')
      from public.field_definitions d),
    'extra_values', (select coalesce(jsonb_agg(to_jsonb(v) - 'user_id' order by v.item_id, v.field_id), '[]')
      from public.field_values v),
    'rules', (select coalesce(jsonb_agg(to_jsonb(q) - 'user_id' order by q.created_at, q.id), '[]')
      from public.automation_rules q),
    'rule_history', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id' order by x.id), '[]')
      from public.rule_runs x),
    'checklist_steps', (select coalesce(jsonb_agg(to_jsonb(k) - 'user_id' order by k.item_id, k.position), '[]')
      from public.checklist_steps k),
    'checklist_ticks', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.ticked_at, t.step_id), '[]')
      from public.checklist_ticks t),
    'account_events', (select coalesce(jsonb_agg(to_jsonb(h) - 'user_id' order by h.id), '[]')
      from public.account_events h),
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;

grant execute on function public.note_export() to authenticated;
