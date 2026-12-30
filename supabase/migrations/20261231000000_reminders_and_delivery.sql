-- Reminder delivery: notifications, push devices, the job that runs every 5 minutes, snooze and
-- move. Also closes a gap in the items migration: a change to an item could drop a reminder whose
-- time had come and that was not sent yet.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Tables ----------------------------------------------------------------------------------

alter table public.profiles add column push_declined_at timestamptz;

-- The only addresses a push message is ever sent to. The sender checks the same list again.
create function private.is_push_endpoint(address text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(length(address) <= 1000 and address ~
    '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[!-~]+$',
    false)
$$;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  item_id uuid not null,
  occurrence_id uuid not null,
  reminder_id uuid,
  kind text not null check (kind in ('reminder', 'due_today', 'overdue')),
  -- What makes a second copy impossible.
  key text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete cascade
);
create index notifications_of_user on public.notifications (user_id, created_at desc);

create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  endpoint text not null unique check (private.is_push_endpoint(endpoint)),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{16,40}=*$'),
  name text not null check (length(name) between 1 and 60),
  show_names boolean not null default false,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index push_devices_of_user on public.push_devices (user_id);

-- A test message is a delivery without a notification.
create table public.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  notification_id uuid references public.notifications (id) on delete cascade,
  device_id uuid not null references public.push_devices (id) on delete cascade,
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  status text not null default 'waiting'
    check (status in ('waiting', 'sent', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (notification_id, device_id)
);
create index push_deliveries_waiting on public.push_deliveries (next_try_at)
  where status = 'waiting';

create table public.job_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  result text not null check (result in ('ok', 'failed'))
);

create table public.app_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  type text not null,
  page text not null,
  version text not null
);

alter table public.notifications enable row level security;
alter table public.push_devices enable row level security;
alter table public.push_deliveries enable row level security;
alter table public.job_runs enable row level security;
alter table public.app_errors enable row level security;

create policy "read own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "read own devices" on public.push_devices
  for select to authenticated using (user_id = (select auth.uid()));

grant select on table public.notifications to authenticated;
-- The keys stay in the database.
grant select (id, user_id, endpoint, name, show_names, created_at, last_success_at)
  on public.push_devices to authenticated;

-- Changes to the items functions ----------------------------------------------------------

-- As before, except that a "days before" rule that stays in the list keeps its id, so that a
-- reminder moved away from it stays moved.
create or replace function private.set_reminders(item uuid, list jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  the_item public.items;
  open_date public.occurrences;
  zone text;
  usual_time time;
  entry jsonb;
  at_time time;
  on_date date;
  days integer;
  rule uuid;
  reminder uuid;
  rules uuid[] := '{}';
  kept uuid[] := '{}';
begin
  if jsonb_typeof(list) <> 'array' then
    raise exception 'reminders must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(list) > 10 then
    raise exception 'more than 10 reminders' using errcode = 'RN005';
  end if;

  select * into the_item from public.items i where i.id = item;
  select p.timezone, p.reminder_time into zone, usual_time
    from public.profiles p where p.user_id = the_item.user_id;
  select * into open_date from public.occurrences o where o.item_id = item and o.outcome is null;

  for entry in select e from jsonb_array_elements(list) e loop
    if jsonb_typeof(entry) <> 'object' or (entry ? 'days_before') = (entry ? 'date') then
      raise exception 'a reminder is days before or a date' using errcode = '22023';
    end if;
    at_time := coalesce((entry ->> 'time')::time, usual_time);

    if entry ? 'days_before' then
      days := (entry ->> 'days_before')::integer;
      insert into public.reminder_rules (item_id, user_id, days_before, remind_at)
      values (item, the_item.user_id, days, at_time)
      on conflict do nothing;
      select r.id into rule from public.reminder_rules r
        where r.item_id = item and r.days_before = days and r.remind_at = at_time;
      rules := rules || rule;
    else
      on_date := (entry ->> 'date')::date;
      if on_date is null then
        raise exception 'missing date' using errcode = '22023';
      end if;
      if open_date.id is null then
        raise exception 'no open date' using errcode = 'RN006';
      end if;
      -- One already there is kept as it is, even if its time has gone by.
      select r.id into reminder from public.reminders r
        where r.occurrence_id = open_date.id and r.source = 'chosen'
          and r.status in ('pending', 'stopped') and r.remind_on = on_date and r.remind_at = at_time
        limit 1;
      if reminder is null then
        if private.send_at(on_date, at_time, zone) <= now() then
          raise exception 'reminder not ahead' using errcode = 'RN007';
        end if;
        if the_item.auto_renew and on_date > open_date.due_date then
          raise exception 'reminder after the due date' using errcode = 'RN008';
        end if;
        insert into public.reminders (occurrence_id, user_id, source, remind_on, remind_at, send_at)
        values (open_date.id, the_item.user_id, 'chosen', on_date, at_time,
          private.send_at(on_date, at_time, zone))
        returning id into reminder;
      end if;
      kept := kept || reminder;
    end if;
  end loop;

  delete from public.reminder_rules r where r.item_id = item and r.id <> all (rules);
  delete from public.reminders r
    where r.occurrence_id = open_date.id and r.source = 'chosen'
      and r.status in ('pending', 'stopped') and r.id <> all (kept);
end;
$$;

-- As before, except that a reminder whose time has come is left for the job, and a rule whose
-- reminder was moved does not create it again for the same date.
create or replace function private.schedule(item uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  the_item public.items;
  open_date public.occurrences;
  zone text;
begin
  select * into the_item from public.items i where i.id = item;
  select * into open_date from public.occurrences o where o.item_id = item and o.outcome is null;
  if open_date.id is null then
    return;
  end if;
  select p.timezone into zone from public.profiles p where p.user_id = the_item.user_id;

  delete from public.reminders r
    where r.occurrence_id = open_date.id and r.source = 'rule' and r.status in ('pending', 'stopped')
      and not (r.status = 'pending' and r.send_at <= now() and exists (
        select 1 from public.reminder_rules x
        where x.id = r.rule_id and x.remind_at = r.remind_at
          and r.remind_on = open_date.due_date - x.days_before));

  if the_item.archived_at is not null then
    update public.reminders r set status = 'stopped'
      where r.occurrence_id = open_date.id and r.status = 'pending';
    return;
  end if;

  insert into public.reminders (occurrence_id, user_id, source, rule_id, remind_on, remind_at, send_at)
    select open_date.id, r.user_id, 'rule', r.id, open_date.due_date - r.days_before, r.remind_at,
      private.send_at(open_date.due_date - r.days_before, r.remind_at, zone)
    from public.reminder_rules r
    where r.item_id = item
      and private.send_at(open_date.due_date - r.days_before, r.remind_at, zone) > now()
      and not exists (
        select 1 from public.reminders m
        where m.occurrence_id = open_date.id and m.rule_id = r.id
          and (m.source <> 'rule' or m.status = 'pending'));

  update public.reminders r set status = 'pending'
    where r.occurrence_id = open_date.id and r.source <> 'rule' and r.status = 'stopped'
      and r.send_at > now() and not (the_item.auto_renew and r.remind_on > open_date.due_date);

  -- A self-renewing item moves on the next day, so a later reminder would be too late.
  update public.reminders r set status = 'stopped'
    where r.occurrence_id = open_date.id and r.source <> 'rule' and r.status = 'pending'
      and the_item.auto_renew and r.remind_on > open_date.due_date;
end;
$$;

-- The body of renew_due_items, for one user, so that the job can use it too.
create function private.move_self_renewing(owner uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  zone text;
  usual_time time;
  item public.items;
  open_date public.occurrences;
  next_due date;
  moved integer := 0;
begin
  select p.timezone, p.reminder_time into zone, usual_time
    from public.profiles p where p.user_id = owner for update;

  for item in
    select * from public.items i
    where i.user_id = owner and i.auto_renew and i.ended_at is null and i.archived_at is null
    for update
  loop
    select * into open_date from public.occurrences o where o.item_id = item.id and o.outcome is null;
    continue when open_date.id is null
      or private.send_at(open_date.due_date + 1, usual_time, zone) > now();

    -- A date years behind (it can be typed that way) is not replayed date by date: at a weekly
    -- rhythm one item from 1900 would write thousands of rows. About the last year is kept.
    if open_date.due_date < private.today(owner) - 400 then
      update public.occurrences o
        set due_date = private.next_date(o.due_date, item.recurrence_unit, item.recurrence_interval,
          item.anchor_day, private.today(owner) - 400)
        where o.id = open_date.id
        returning * into open_date;
    end if;

    -- One entry for each date that passed with nobody deciding.
    while private.send_at(open_date.due_date + 1, usual_time, zone) <= now() loop
      next_due := private.next_date(open_date.due_date, item.recurrence_unit,
        item.recurrence_interval, item.anchor_day, open_date.due_date);
      perform private.close_occurrence(open_date.id, 'renewed', false, open_date.due_date + 1);
      perform private.log_event(item.id, owner, 'auto_renewed',
        jsonb_build_object('due_date', open_date.due_date, 'next_due_date', next_due));
      insert into public.occurrences (item_id, user_id, due_date)
        values (item.id, owner, next_due) returning * into open_date;
    end loop;

    perform private.schedule(item.id);
    -- A reminder can fall on the very days the item moved on. The new date did not exist then, so
    -- it is added late, for the job to send.
    insert into public.reminders (occurrence_id, user_id, source, rule_id, remind_on, remind_at, send_at)
      select open_date.id, owner, 'rule', r.id, open_date.due_date - r.days_before, r.remind_at,
        private.send_at(open_date.due_date - r.days_before, r.remind_at, zone)
      from public.reminder_rules r
      where r.item_id = item.id
        and private.send_at(open_date.due_date - r.days_before, r.remind_at, zone)
          between now() - interval '2 days' and now();
    perform private.bump(item.id);
    moved := moved + 1;
  end loop;
  return moved;
end;
$$;

create or replace function public.renew_due_items()
returns integer
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.user_id = auth.uid()) then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  return private.move_self_renewing(auth.uid());
end;
$$;

-- The job ---------------------------------------------------------------------------------

-- Less than 60 days between two dates.
create function private.is_short_rhythm(unit text, amount integer)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(case unit
    when 'day' then amount < 60
    when 'week' then amount <= 8
    when 'month' then amount = 1
    else false
  end, false)
$$;

-- Wakes the send-push function. Its address and secret are set in the Vault of each project;
-- without them nothing is called.
create function private.call_sender()
returns void
language plpgsql
set search_path = ''
as $$
declare
  address text;
  secret text;
begin
  select s.decrypted_secret into address from vault.decrypted_secrets s
    where s.name = 'send_push_url';
  select s.decrypted_secret into secret from vault.decrypted_secrets s
    where s.name = 'send_push_secret';
  if address is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := address,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-send-push-secret', secret),
    timeout_milliseconds := 5000);
exception when others then
  -- The deliveries stay queued for the next run; the notifications must not be lost with them.
  raise warning 'send-push was not called: %', sqlstate;
end;
$$;

-- One transaction: a run that fails leaves nothing half sent.
create function private.run_reminders()
returns void
language plpgsql
set search_path = ''
as $$
declare
  owner uuid;
  noticed uuid[];
begin
  if not pg_try_advisory_xact_lock(hashtext('renewly.reminders')) then
    return;
  end if;
  -- Users' own changes lock their profile first, so the job and a change take turns.
  -- shortcut: every profile is locked for the whole run; go user by user if runs pass a second.
  perform 1 from public.profiles p order by p.user_id for update;

  for owner in
    select distinct i.user_id from public.items i
    where i.auto_renew and i.ended_at is null and i.archived_at is null
  loop
    perform private.move_self_renewing(owner);
  end loop;

  -- Due date and day after. A notice whose time was already past when the item was typed in is
  -- not sent.
  with open_dates as (
    select o.id as occurrence_id, o.user_id, o.item_id, o.due_date, i.auto_renew, i.created_at,
      private.is_short_rhythm(i.recurrence_unit, i.recurrence_interval) as short,
      private.send_at(o.due_date, p.reminder_time, p.timezone) as due_at,
      private.send_at(o.due_date + 1, p.reminder_time, p.timezone) as late_at
    from public.occurrences o
    join public.items i on i.id = o.item_id
    join public.profiles p on p.user_id = o.user_id
    where o.outcome is null and i.ended_at is null and i.archived_at is null
  ), notices as (
    select d.occurrence_id, d.user_id, d.item_id, d.due_date,
      case
        when not d.auto_renew and d.late_at <= now() and d.late_at > d.created_at then 'overdue'
        when d.due_at <= now() and d.due_at > d.created_at and not (d.auto_renew and d.short)
          and (d.auto_renew or d.late_at > now()) then 'due_today'
      end as kind
    from open_dates d
  ), added as (
    insert into public.notifications (user_id, item_id, occurrence_id, kind, key)
    select n.user_id, n.item_id, n.occurrence_id, n.kind,
      n.occurrence_id::text || ':' || n.kind || ':' || n.due_date::text
    from notices n where n.kind is not null
    on conflict (key) do nothing
    returning occurrence_id
  )
  select coalesce(array_agg(a.occurrence_id), '{}') into noticed from added a;

  -- Several late reminders of one date become the most current one. A notice just added says
  -- it already.
  with due as (
    select r.id, o.item_id, r.occurrence_id,
      row_number() over (partition by r.occurrence_id order by r.send_at desc, r.id) as place
    from public.reminders r
    join public.occurrences o on o.id = r.occurrence_id and o.outcome is null
    join public.items i on i.id = o.item_id and i.ended_at is null and i.archived_at is null
    where r.status = 'pending' and r.send_at <= now()
  ), marked as (
    update public.reminders r
      set status = case when d.place = 1 and d.occurrence_id <> all (noticed)
            then 'sent' else 'skipped' end,
        sent_at = case when d.place = 1 and d.occurrence_id <> all (noticed) then now() end
      from due d where r.id = d.id
      returning r.id, r.status, r.user_id, d.item_id, d.occurrence_id
  )
  insert into public.notifications (user_id, item_id, occurrence_id, reminder_id, kind, key)
    select m.user_id, m.item_id, m.occurrence_id, m.id, 'reminder', m.id::text
    from marked m where m.status = 'sent'
    on conflict (key) do nothing;

  insert into public.push_deliveries (user_id, notification_id, device_id)
    select n.user_id, n.id, d.id
    from public.notifications n
    join public.push_devices d on d.user_id = n.user_id
    where n.created_at = now()
    on conflict (notification_id, device_id) do nothing;

  delete from public.notifications n where n.created_at < now() - interval '12 months';
  delete from public.push_deliveries q where q.created_at < now() - interval '30 days';
  delete from public.job_runs j where j.ran_at < now() - interval '30 days';
  delete from public.app_errors e where e.at < now() - interval '30 days';
  insert into public.job_runs (result) values ('ok');

  if exists (select 1 from public.push_deliveries q
      where q.status = 'waiting' and q.next_try_at <= now()) then
    perform private.call_sender();
  end if;
end;
$$;

select cron.schedule('renewly-reminders', '*/5 * * * *', 'select private.run_reminders()');

-- Snooze and move -------------------------------------------------------------------------

create function private.require_ahead(self_renewing boolean, due date, on_date date, at_time time,
  zone text)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if on_date is null then
    raise exception 'missing date' using errcode = '22023';
  end if;
  if private.send_at(on_date, at_time, zone) <= now() then
    raise exception 'reminder not ahead' using errcode = 'RN007';
  end if;
  if self_renewing and on_date > due then
    raise exception 'reminder after the due date' using errcode = 'RN008';
  end if;
end;
$$;

create function public.snooze_reminder(p_item_id uuid, p_date date, p_time time default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items;
  open_date public.occurrences;
  zone text;
  usual_time time;
  at_time time;
begin
  select * into item from public.items i where i.id = p_item_id and i.user_id = owner for update;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  perform private.require_active(item);
  select * into open_date from public.occurrences o where o.item_id = item.id and o.outcome is null;
  if open_date.id is null then
    raise exception 'no open date' using errcode = 'RN006';
  end if;
  select p.timezone, p.reminder_time into zone, usual_time
    from public.profiles p where p.user_id = owner;
  at_time := coalesce(p_time, usual_time);
  perform private.require_ahead(item.auto_renew, open_date.due_date, p_date, at_time, zone);

  delete from public.reminders r
    where r.occurrence_id = open_date.id and r.source = 'snooze'
      and r.status in ('pending', 'stopped');
  insert into public.reminders (occurrence_id, user_id, source, remind_on, remind_at, send_at)
    values (open_date.id, owner, 'snooze', p_date, at_time,
      private.send_at(p_date, at_time, zone));
  return private.bump(item.id);
end;
$$;

-- "This one" becomes a chosen date; it keeps its rule, which is how the rule knows not to
-- create it again. "All future ones" changes the rule.
create function public.move_reminder(p_reminder_id uuid, p_date date, p_time time default null,
  p_all_future boolean default false)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items;
  open_date public.occurrences;
  reminder public.reminders;
  zone text;
  at_time time;
  days integer;
begin
  select i.* into item from public.reminders r
    join public.occurrences o on o.id = r.occurrence_id
    join public.items i on i.id = o.item_id
    where r.id = p_reminder_id and r.user_id = owner
    for update of i;
  if not found then
    raise exception 'no such reminder' using errcode = 'P0002';
  end if;
  perform private.require_active(item);
  select * into reminder from public.reminders r where r.id = p_reminder_id;
  select * into open_date from public.occurrences o where o.id = reminder.occurrence_id;
  if reminder.status <> 'pending' or open_date.outcome is not null then
    raise exception 'only a pending reminder moves' using errcode = 'RN006';
  end if;
  select p.timezone into zone from public.profiles p where p.user_id = owner;
  at_time := coalesce(p_time, reminder.remind_at);
  perform private.require_ahead(item.auto_renew, open_date.due_date, p_date, at_time, zone);

  if p_all_future then
    days := open_date.due_date - p_date;
    if reminder.source <> 'rule' or days not between 1 and 3650 then
      raise exception 'not offered for this reminder' using errcode = 'RN006';
    end if;
    if exists (select 1 from public.reminder_rules x
        where x.item_id = item.id and x.days_before = days and x.remind_at = at_time
          and x.id <> reminder.rule_id) then
      delete from public.reminder_rules x where x.id = reminder.rule_id;
    else
      update public.reminder_rules x set days_before = days, remind_at = at_time
        where x.id = reminder.rule_id;
    end if;
    perform private.schedule(item.id);
  else
    update public.reminders r
      set source = case when r.source = 'rule' then 'chosen' else r.source end,
        remind_on = p_date, remind_at = at_time,
        send_at = private.send_at(p_date, at_time, zone)
      where r.id = reminder.id;
  end if;
  return private.bump(item.id);
end;
$$;

-- Notification centre ---------------------------------------------------------------------

create function public.mark_notification_read(p_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  update public.notifications n set read_at = now()
  where n.id = p_id and n.user_id = auth.uid() and n.read_at is null
$$;

create function public.mark_all_notifications_read()
returns void
language sql security definer
set search_path = ''
as $$
  update public.notifications n set read_at = now()
  where n.user_id = auth.uid() and n.read_at is null
$$;

-- Push devices ----------------------------------------------------------------------------

create function public.add_push_device(p_endpoint text, p_p256dh text, p_auth text, p_name text,
  p_show_names boolean default false)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  device uuid;
begin
  if not private.is_push_endpoint(p_endpoint) then
    raise exception 'not a push service' using errcode = '22023';
  end if;
  -- One address belongs to one user: whoever the browser now holds it for.
  delete from public.push_devices d where d.endpoint = p_endpoint and d.user_id <> owner;
  update public.push_devices d
    set p256dh = p_p256dh, auth_secret = p_auth, name = btrim(p_name), show_names = p_show_names
    where d.endpoint = p_endpoint
    returning d.id into device;
  if device is null then
    if (select count(*) from public.push_devices d where d.user_id = owner) >= 10 then
      raise exception '10 devices' using errcode = 'RN009';
    end if;
    insert into public.push_devices (user_id, endpoint, p256dh, auth_secret, name, show_names)
      values (owner, p_endpoint, p_p256dh, p_auth, btrim(p_name), p_show_names)
      returning id into device;
  end if;
  return device;
end;
$$;

-- By id from Settings, by address when a device signs out.
create function public.remove_push_device(p_id uuid default null, p_endpoint text default null)
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.push_devices d
  where d.user_id = auth.uid() and (d.id = p_id or d.endpoint = p_endpoint)
$$;

create function public.send_test_message(p_device_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  insert into public.push_deliveries (user_id, device_id)
    select d.user_id, d.id from public.push_devices d
    where d.id = p_device_id and d.user_id = owner;
  if not found then
    raise exception 'no such device' using errcode = 'P0002';
  end if;
  perform private.call_sender();
end;
$$;

create function public.decline_push_offer()
returns void
language sql security definer
set search_path = ''
as $$
  update public.profiles p set push_declined_at = now() where p.user_id = auth.uid()
$$;

-- For send-push ---------------------------------------------------------------------------

-- Hands out what is due for sending, after checking again that it still should be sent. A
-- claimed delivery is not handed out again for 2 minutes.
create function public.claim_push_deliveries(p_limit integer default 50)
returns table (delivery_id uuid, endpoint text, p256dh text, auth_secret text, language text,
  kind text, item_id uuid, item_name text, tag text)
language sql security definer
set search_path = ''
as $$
  update public.push_deliveries q set status = 'cancelled'
    from public.notifications n
    join public.occurrences o on o.id = n.occurrence_id
    join public.items i on i.id = n.item_id
    where q.notification_id = n.id and q.status = 'waiting'
      and (o.outcome is not null or i.ended_at is not null or i.archived_at is not null);

  with picked as (
    select q.id from public.push_deliveries q
    where q.status = 'waiting' and q.next_try_at <= now()
    order by q.next_try_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ), leased as (
    update public.push_deliveries q set next_try_at = now() + interval '2 minutes'
    from picked where q.id = picked.id
    returning q.id, q.notification_id, q.device_id, q.user_id
  )
  select l.id, d.endpoint, d.p256dh, d.auth_secret, p.language, coalesce(n.kind, 'test'),
    n.item_id, case when d.show_names then i.name end, coalesce(n.id, l.id)::text
  from leased l
  join public.push_devices d on d.id = l.device_id
  join public.profiles p on p.user_id = l.user_id
  left join public.notifications n on n.id = l.notification_id
  left join public.items i on i.id = n.item_id
$$;

-- 'sent', 'gone' (the push service says the device no longer exists) or 'retry'. A send is
-- retried 5 times over 6 hours.
create function public.record_push_delivery(p_id uuid, p_result text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_result = 'sent' then
    update public.push_deliveries q set status = 'sent', attempts = q.attempts + 1
      where q.id = p_id;
    update public.push_devices d set last_success_at = now()
      from public.push_deliveries q where q.id = p_id and d.id = q.device_id;
  elsif p_result = 'gone' then
    delete from public.push_devices d
      using public.push_deliveries q where q.id = p_id and d.id = q.device_id;
  elsif p_result = 'retry' then
    update public.push_deliveries q
      set attempts = q.attempts + 1,
        status = case when q.attempts >= 5 then 'failed' else 'waiting' end,
        next_try_at = now() + make_interval(
          mins => coalesce((array[5, 15, 40, 120, 180])[q.attempts + 1], 180))
      where q.id = p_id;
  else
    raise exception 'unknown result' using errcode = '22023';
  end if;
end;
$$;

-- For visitors ----------------------------------------------------------------------------

create function public.health()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case when exists (
    select 1 from public.job_runs j
    where j.result = 'ok' and j.ran_at > now() - interval '15 minutes'
  ) then 'ok' else 'late' end
$$;

-- Only the kind of error, the path and the version: nothing that says who or what.
create function public.report_error(p_type text, p_page text, p_version text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_type is null or p_page is null or p_version is null
    or p_type !~ '^[A-Za-z0-9_.-]{1,60}$'
    or p_page !~ '^/[a-z0-9/_\[\]-]{0,100}$'
    or p_version !~ '^[A-Za-z0-9_.-]{1,40}$' then
    raise exception 'not an error report' using errcode = '22023';
  end if;
  -- Anyone can call this, so it cannot be allowed to fill the database.
  if (select count(*) from public.app_errors e where e.at > now() - interval '1 hour') >= 100 then
    return;
  end if;
  insert into public.app_errors (type, page, version) values (p_type, p_page, p_version);
end;
$$;

grant execute on function
  public.snooze_reminder(uuid, date, time),
  public.move_reminder(uuid, date, time, boolean),
  public.mark_notification_read(uuid),
  public.mark_all_notifications_read(),
  public.add_push_device(text, text, text, text, boolean),
  public.remove_push_device(uuid, text),
  public.send_test_message(uuid),
  public.decline_push_offer()
to authenticated;

grant execute on function
  public.claim_push_deliveries(integer),
  public.record_push_delivery(uuid, text)
to service_role;

grant execute on function
  public.health(),
  public.report_error(text, text, text)
to anon, authenticated;
