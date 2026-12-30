-- Release 1.1, package E: up to 10 named reminder sets. A set is copied onto an item when chosen,
-- so changing it changes no existing item. Adds one table and two functions, and puts the sets in
-- the export; account deletion empties the table by cascade.

create table public.reminder_sets (
  -- Made by the browser, so that a second press saves one set.
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  days integer[] not null check (private.is_reminder_days(days) and cardinality(days) > 0),
  -- Empty: the user's usual reminder time, at the moment the set is used.
  remind_at time,
  created_at timestamptz not null default now()
);
create unique index reminder_set_names on public.reminder_sets (user_id, lower(name));
alter table public.reminder_sets enable row level security;
create policy "read own reminder sets" on public.reminder_sets
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.reminder_sets to authenticated;

create function public.save_reminder_set(p_id uuid, p_name text, p_days integer[],
  p_time time default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if not exists (select 1 from public.reminder_sets s where s.id = p_id and s.user_id = owner)
    and (select count(*) from public.reminder_sets s where s.user_id = owner) >= 10 then
    raise exception 'more than 10 reminder sets' using errcode = 'RN010';
  end if;
  insert into public.reminder_sets as s (id, user_id, name, days, remind_at)
  values (p_id, owner, btrim(p_name, E' \t\r\n'), p_days, p_time)
  on conflict (id) do update set name = excluded.name, days = excluded.days,
    remind_at = excluded.remind_at
    where s.user_id = owner;
  -- The id belongs to somebody else.
  if not found then
    raise exception 'no such set' using errcode = 'P0002';
  end if;
end;
$$;

create function public.delete_reminder_set(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.reminder_sets s where s.id = p_id and s.user_id = owner;
  if not found then
    raise exception 'no such set' using errcode = 'P0002';
  end if;
end;
$$;

grant execute on function
  public.save_reminder_set(uuid, text, integer[], time without time zone),
  public.delete_reminder_set(uuid)
to authenticated;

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
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;
