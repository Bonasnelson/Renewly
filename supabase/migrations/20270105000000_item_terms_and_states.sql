-- Release 1.1, package A: notice period, contract end, free trial, paused, cancellation pending and
-- reactivate. Adds columns and replaces functions; no existing row changes. Going back means
-- restoring the earlier functions and view; the new columns can stay unused.

alter table public.items
  add column notice_days integer check (notice_days between 0 and 365),
  add column contract_end date,
  add column free_trial boolean not null default false,
  add column paused_at timestamptz,
  add column cancel_requested_at timestamptz,
  add constraint paused_or_cancelling check (paused_at is null or cancel_requested_at is null);

-- Set by the trigger below, so that correcting a renewal brings the trial mark back.
alter table public.occurrences add column was_trial boolean not null default false;

alter table public.item_events drop constraint item_events_type_check;
alter table public.item_events add constraint item_events_type_check check (type in ('created',
  'edited', 'date_changed', 'cost_changed', 'renewed', 'cancelled', 'no_action', 'auto_renewed',
  'corrected', 'archived', 'restored', 'paused', 'resumed', 'cancel_requested', 'cancel_withdrawn',
  'reactivated'));

create or replace view public.item_list with (security_invoker = true) as
select
  i.id, i.user_id, i.name, i.category, i.due_type, i.description, i.notes, i.cost, i.currency,
  i.recurrence_unit, i.recurrence_interval, i.anchor_day, i.auto_renew, i.ended_at, i.archived_at,
  i.version, i.created_at, o.due_date,
  case
    when i.archived_at is not null then 'archived'
    when i.ended_at is not null then 'ended'
    when i.paused_at is not null then 'paused'
    else 'active'
  end as state,
  case
    when i.archived_at is not null or i.ended_at is not null or i.paused_at is not null then null
    when o.due_date < t.today and not i.auto_renew then 'overdue'
    when o.due_date - t.today <= case
      -- A rhythm of less than 60 days.
      when (i.recurrence_unit = 'day' and i.recurrence_interval < 60)
        or (i.recurrence_unit = 'week' and i.recurrence_interval < 9)
        or (i.recurrence_unit = 'month' and i.recurrence_interval = 1) then 7
      when i.category = 'personal_documents' then 180
      else 30
    end then 'due_soon'
    else 'upcoming'
  end as status,
  i.notice_days, i.contract_end, i.free_trial, i.paused_at, i.cancel_requested_at,
  -- Never stored: it follows the due date.
  o.due_date - i.notice_days as cancel_by
from public.items i
join public.profiles p on p.user_id = i.user_id
cross join lateral (select (now() at time zone p.timezone)::date as today) t
-- The open date, or for an ended item the last one.
left join lateral (
  select c.due_date from public.occurrences c
  where c.item_id = i.id
  order by (c.outcome is null) desc, c.due_date desc
  limit 1
) o on true;

-- An item that ended is neither paused nor waiting for its cancellation.
create function private.clear_waiting_states()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.ended_at is not null then
    new.paused_at := null;
    new.cancel_requested_at := null;
  end if;
  return new;
end;
$$;
create trigger clear_waiting_states before update on public.items
  for each row execute function private.clear_waiting_states();

-- Renewing or keeping ends a free trial. Renewing by hand also drops a pending cancellation.
create function private.end_trial()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.outcome is null and new.outcome = 'renewed' then
    select i.free_trial into new.was_trial from public.items i where i.id = new.item_id;
    update public.items i set free_trial = false,
      cancel_requested_at = case when new.decided_by_user then null else i.cancel_requested_at end
      where i.id = new.item_id;
  elsif new.outcome is null and old.was_trial then
    update public.items i set free_trial = true where i.id = new.item_id;
    new.was_trial := false;
  end if;
  return new;
end;
$$;
create trigger end_trial before update of outcome on public.occurrences
  for each row execute function private.end_trial();

create function private.set_terms(item uuid, terms jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if terms is null then
    return;
  end if;
  if jsonb_typeof(terms) <> 'object' then
    raise exception 'terms must be an object' using errcode = '22023';
  end if;
  update public.items i set
    notice_days = (terms ->> 'notice_days')::integer,
    contract_end = (terms ->> 'contract_end')::date,
    free_trial = coalesce((terms ->> 'free_trial')::boolean, false)
  where i.id = item;
end;
$$;

-- A paused item takes no renewal, date change or reminder until it is resumed.
create or replace function private.require_active(item public.items)
returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if item.ended_at is not null or item.archived_at is not null or item.paused_at is not null then
    raise exception 'not possible in this state' using errcode = 'RN006';
  end if;
end;
$$;

-- Reminder dates count from the cancel-by date ----------------------------------------------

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
          and r.remind_on = open_date.due_date - coalesce(the_item.notice_days, 0) - x.days_before));

  if the_item.archived_at is not null or the_item.paused_at is not null then
    update public.reminders r set status = 'stopped'
      where r.occurrence_id = open_date.id and r.status = 'pending';
    return;
  end if;

  insert into public.reminders (occurrence_id, user_id, source, rule_id, remind_on, remind_at, send_at)
    select open_date.id, r.user_id, 'rule', r.id, open_date.due_date - coalesce(the_item.notice_days, 0) - r.days_before, r.remind_at,
      private.send_at(open_date.due_date - coalesce(the_item.notice_days, 0) - r.days_before, r.remind_at, zone)
    from public.reminder_rules r
    where r.item_id = item
      and private.send_at(open_date.due_date - coalesce(the_item.notice_days, 0) - r.days_before, r.remind_at, zone) > now()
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

create or replace function private.move_self_renewing(owner uuid)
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
      and i.paused_at is null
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
      select open_date.id, owner, 'rule', r.id, open_date.due_date - coalesce(item.notice_days, 0) - r.days_before, r.remind_at,
        private.send_at(open_date.due_date - coalesce(item.notice_days, 0) - r.days_before, r.remind_at, zone)
      from public.reminder_rules r
      where r.item_id = item.id
        and private.send_at(open_date.due_date - coalesce(item.notice_days, 0) - r.days_before, r.remind_at, zone)
          between now() - interval '2 days' and now();
    perform private.bump(item.id);
    moved := moved + 1;
  end loop;
  return moved;
end;
$$;

create or replace function private.run_reminders()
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
    where o.outcome is null and i.ended_at is null and i.archived_at is null and i.paused_at is null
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
      and i.paused_at is null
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

create or replace function public.claim_push_deliveries(p_limit integer default 50)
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
      and (o.outcome is not null or i.ended_at is not null or i.archived_at is not null
        or i.paused_at is not null);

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

create or replace function public.move_reminder(p_reminder_id uuid, p_date date, p_time time default null,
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
    days := open_date.due_date - coalesce(item.notice_days, 0) - p_date;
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

-- Add and edit, with the new fields ---------------------------------------------------------

drop function public.add_item(uuid, text, text, text, date, text, text, numeric, text, text, integer,
  boolean, jsonb, integer);
drop function public.edit_item(uuid, integer, text, text, text, date, text, text, numeric, text, text,
  integer, boolean, jsonb);

create function private.create_item(
  owner uuid,
  p_id uuid,
  p_name text,
  p_category text,
  p_due_type text,
  p_due_date date,
  p_description text default '',
  p_notes text default '',
  p_cost numeric default null,
  p_currency text default null,
  p_recurrence_unit text default null,
  p_recurrence_interval integer default null,
  p_auto_renew boolean default false,
  p_reminders jsonb default '[]',
  -- Only when the date is a suggested one, such as 28 February for the 31st.
  p_anchor_day integer default null,
  p_terms jsonb default null
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  seen integer;
begin
  -- A second press of Save.
  select i.version into seen from public.items i where i.id = p_id and i.user_id = owner;
  if found then
    return seen;
  end if;

  if p_due_date is null
    or (p_anchor_day is not null and not private.on_anchor(p_due_date, p_anchor_day)) then
    raise exception 'due date not allowed' using errcode = '22023';
  end if;
  if (select count(*) from public.items i where i.user_id = owner) >= 2000 then
    raise exception '2000 items' using errcode = 'RN003';
  end if;
  perform private.require_room(owner);

  insert into public.items (id, user_id, name, category, due_type, description, notes, cost, currency,
    recurrence_unit, recurrence_interval, anchor_day, auto_renew)
  values (p_id, owner, btrim(p_name, E' \t\r\n'), p_category, p_due_type,
    btrim(coalesce(p_description, ''), E' \t\r\n'), coalesce(p_notes, ''), p_cost,
    coalesce(p_currency, (select p.currency from public.profiles p where p.user_id = owner)),
    p_recurrence_unit, p_recurrence_interval,
    coalesce(p_anchor_day, extract(day from p_due_date)::integer), coalesce(p_auto_renew, false));
  insert into public.occurrences (item_id, user_id, due_date) values (p_id, owner, p_due_date);
  perform private.set_terms(p_id, p_terms);
  perform private.set_reminders(p_id, coalesce(p_reminders, '[]'));
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'created', jsonb_build_object('due_date', p_due_date));
  return 1;
end;
$$;

create function public.add_item(
  p_id uuid,
  p_name text,
  p_category text,
  p_due_type text,
  p_due_date date,
  p_description text default '',
  p_notes text default '',
  p_cost numeric default null,
  p_currency text default null,
  p_recurrence_unit text default null,
  p_recurrence_interval integer default null,
  p_auto_renew boolean default false,
  p_reminders jsonb default '[]',
  -- Only when the date is a suggested one, such as 28 February for the 31st.
  p_anchor_day integer default null,
  p_terms jsonb default null
)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  return private.create_item(owner, p_id, p_name, p_category, p_due_type, p_due_date, p_description, p_notes, p_cost, p_currency, p_recurrence_unit, p_recurrence_interval, p_auto_renew, p_reminders, p_anchor_day, p_terms);
end;
$$;

create function public.edit_item(
  p_id uuid,
  p_version integer,
  p_name text,
  p_category text,
  p_due_type text,
  p_due_date date,
  p_description text default '',
  p_notes text default '',
  p_cost numeric default null,
  p_currency text default null,
  p_recurrence_unit text default null,
  p_recurrence_interval integer default null,
  p_auto_renew boolean default false,
  p_reminders jsonb default null,
  -- Left empty (null), the notice period, contract end and trial mark stay as they are.
  p_terms jsonb default null
)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  old_item public.items := private.lock_item(owner, p_id, p_version);
  new_item public.items;
  current_due date;
  cost_changed boolean;
begin
  if p_due_date is null then
    raise exception 'due date not allowed' using errcode = '22023';
  end if;

  update public.items i set
    name = btrim(p_name, E' \t\r\n'),
    category = p_category,
    due_type = p_due_type,
    description = btrim(coalesce(p_description, ''), E' \t\r\n'),
    notes = coalesce(p_notes, ''),
    cost = p_cost,
    currency = coalesce(p_currency, i.currency),
    recurrence_unit = p_recurrence_unit,
    recurrence_interval = p_recurrence_interval,
    auto_renew = coalesce(p_auto_renew, false)
  where i.id = p_id
  returning i.* into new_item;
  perform private.set_terms(p_id, p_terms);

  cost_changed := new_item.cost is distinct from old_item.cost or new_item.currency <> old_item.currency;
  if cost_changed then
    perform private.log_event(p_id, owner, 'cost_changed',
      jsonb_build_object('from', old_item.cost, 'to', new_item.cost, 'currency', new_item.currency));
  end if;

  select o.due_date into current_due from public.occurrences o
    where o.item_id = p_id order by (o.outcome is null) desc, o.due_date desc limit 1;
  if p_due_date <> current_due then
    perform private.move_due_date(new_item, p_due_date);
  elsif not cost_changed then
    perform private.log_event(p_id, owner, 'edited', '{}');
  end if;

  if p_reminders is not null then
    perform private.set_reminders(p_id, p_reminders);
  end if;
  perform private.schedule(p_id);
  return private.bump(p_id);
end;
$$;

create or replace function public.cancel_item(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
  closed public.occurrences;
begin
  -- A paused item can be cancelled without resuming it first.
  if item.ended_at is not null or item.archived_at is not null then
    raise exception 'not possible in this state' using errcode = 'RN006';
  end if;
  select * into closed from public.occurrences o where o.item_id = p_id and o.outcome is null;
  perform private.close_occurrence(closed.id, 'cancelled', true, private.today(owner));
  update public.items i set ended_at = now() where i.id = p_id;
  perform private.log_event(p_id, owner, 'cancelled', jsonb_build_object('due_date', closed.due_date),
    jsonb_build_object('occurrence_id', closed.id, 'anchor_day', item.anchor_day));
  return private.bump(p_id);
end;
$$;

create or replace function public.correct_last_action(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
  last_action public.item_events;
  old_state jsonb;
begin
  select * into last_action from public.item_events e
    where e.item_id = p_id and e.corrected_at is null
      and e.type in ('renewed', 'cancelled', 'no_action', 'auto_renewed', 'reactivated')
    order by e.id desc limit 1;
  if last_action.id is null or last_action.type in ('auto_renewed', 'reactivated') or item.archived_at is not null then
    raise exception 'nothing to correct' using errcode = 'RN006';
  end if;
  if item.ended_at is not null then
    perform private.require_room(owner);
  end if;
  old_state := last_action.state_before;

  delete from public.occurrences o where o.id = (old_state ->> 'opened_id')::uuid;
  update public.occurrences o
    set outcome = null, decided_by_user = false, resolved_at = null, resolved_on = null,
      cost = null, currency = null
    where o.id = (old_state ->> 'occurrence_id')::uuid;
  update public.items i set
    ended_at = null,
    anchor_day = (old_state ->> 'anchor_day')::smallint,
    cost = case when (old_state ->> 'cost_changed')::boolean then (old_state ->> 'cost')::numeric else i.cost end
    where i.id = p_id;
  update public.item_events e set corrected_at = now() where e.id = last_action.id;
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'corrected',
    jsonb_build_object('due_date', last_action.details -> 'due_date', 'undone', last_action.type));
  return private.bump(p_id);
end;
$$;

grant execute on function
  public.add_item(uuid, text, text, text, date, text, text, numeric, text, text, integer, boolean,
    jsonb, integer, jsonb),
  public.edit_item(uuid, integer, text, text, text, date, text, text, numeric, text, text, integer,
    boolean, jsonb, jsonb)
to authenticated;

-- States ------------------------------------------------------------------------------------

create function public.pause_item(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  perform private.require_active(item);
  if item.cancel_requested_at is not null then
    raise exception 'cancellation pending' using errcode = 'RN006';
  end if;
  update public.items i set paused_at = now() where i.id = p_id;
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'paused', '{}');
  return private.bump(p_id);
end;
$$;

-- Asks for the next date and creates the reminders again, as restoring does.
create function public.resume_item(p_id uuid, p_version integer, p_due_date date)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  if item.paused_at is null or item.archived_at is not null then
    raise exception 'not paused' using errcode = 'RN006';
  end if;
  if p_due_date is null then
    raise exception 'due date not allowed' using errcode = '22023';
  end if;
  update public.items i set paused_at = null where i.id = p_id;
  if p_due_date is distinct from (select o.due_date from public.occurrences o
      where o.item_id = p_id and o.outcome is null) then
    perform private.move_due_date(item, p_due_date);
  end if;
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'resumed', '{}');
  return private.bump(p_id);
end;
$$;

-- True: asked of the provider, not confirmed. False takes that back. "Confirm cancelled" is
-- cancel_item.
create function public.set_cancel_pending(p_id uuid, p_version integer, p_pending boolean)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  perform private.require_active(item);
  if p_pending is null or p_pending = (item.cancel_requested_at is not null) then
    raise exception 'not possible in this state' using errcode = 'RN006';
  end if;
  update public.items i set cancel_requested_at = case when p_pending then now() end
    where i.id = p_id;
  perform private.log_event(p_id, owner,
    case when p_pending then 'cancel_requested' else 'cancel_withdrawn' end, '{}');
  return private.bump(p_id);
end;
$$;

-- Reopens an ended item on a new date. An action written in the history, not a state.
create function public.reactivate_item(p_id uuid, p_version integer, p_due_date date)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  if item.ended_at is null or item.archived_at is not null then
    raise exception 'not ended' using errcode = 'RN006';
  end if;
  if p_due_date is null then
    raise exception 'due date not allowed' using errcode = '22023';
  end if;
  perform private.require_room(owner);
  update public.items i set ended_at = null, anchor_day = extract(day from p_due_date)
    where i.id = p_id;
  insert into public.occurrences (item_id, user_id, due_date) values (p_id, owner, p_due_date);
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'reactivated', jsonb_build_object('due_date', p_due_date));
  return private.bump(p_id);
end;
$$;

grant execute on function
  public.pause_item(uuid, integer),
  public.resume_item(uuid, integer, date),
  public.set_cancel_pending(uuid, integer, boolean),
  public.reactivate_item(uuid, integer, date)
to authenticated;

-- Reads: a paused item leaves the calendar, the feed and the amounts due ---------------------

create or replace function private.kept_dates(owner uuid, today date)
returns table (occurrence_id uuid, item_id uuid, name text, category text, due_date date,
  cost numeric, currency text)
language sql stable
set search_path = ''
as $$
  select o.id, i.id, i.name, i.category, o.due_date, o.cost, o.currency
  from public.items i
  join public.occurrences o on o.item_id = i.id
  where i.user_id = owner and i.auto_renew and i.ended_at is null and i.archived_at is null
    and i.paused_at is null
    and o.outcome = 'renewed' and o.decided_by_user and o.due_date >= today
$$;

create or replace function public.read_feed(p_secret text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('language', p.language, 'entries', coalesce((
    select jsonb_agg(
        jsonb_build_object('id', e.id, 'kind', e.kind, 'date', e.on_date, 'item_id', e.item_id,
          'name', e.name, 'kept', e.kept)
        order by e.on_date, e.id)
    from (
      select o.id, 'due' as kind, o.due_date as on_date, i.id as item_id, i.name, false as kept
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        where i.user_id = f.user_id and i.ended_at is null and i.archived_at is null
          and i.paused_at is null
      union all
      select r.id, 'reminder', r.remind_on, i.id, i.name, false
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        join public.reminders r on r.occurrence_id = o.id and r.status = 'pending'
        where i.user_id = f.user_id and i.ended_at is null and i.archived_at is null
          and i.paused_at is null
      union all
      select k.occurrence_id, 'due', k.due_date, k.item_id, k.name, true
        from private.kept_dates(f.user_id, private.today(f.user_id)) k
    ) e), '[]'::jsonb))
  from public.feed_links f
  join public.profiles p on p.user_id = f.user_id
  where f.secret_hash = sha256(convert_to(p_secret, 'UTF8'))
$$;

create or replace function public.calendar_entries(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  today date := private.today(owner);
  last_expected date;
begin
  if today is null then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then
    raise exception 'range not allowed' using errcode = '22023';
  end if;
  last_expected := least(p_to, (today + interval '24 months')::date);

  return (
    with open_dates as (
      select i.id as item_id, i.name, i.category, i.auto_renew, i.recurrence_unit,
          i.recurrence_interval, i.anchor_day, i.cost, i.currency, o.id as occurrence_id, o.due_date
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        where i.user_id = owner and i.ended_at is null and i.archived_at is null
          and i.paused_at is null
    ), entries as (
      select 'due' as kind, d.due_date as on_date, null::time as at_time, d.item_id, d.name,
          d.category, d.due_date, d.auto_renew, null::uuid as reminder_id, null::text as source,
          false as kept, d.cost, d.currency
        from open_dates d
        where d.due_date between p_from and p_to
      union all
      select 'reminder', r.remind_on, r.remind_at, d.item_id, d.name, d.category, d.due_date,
          d.auto_renew, r.id, r.source, false, null, null
        from open_dates d
        join public.reminders r on r.occurrence_id = d.occurrence_id and r.status = 'pending'
        where r.remind_on between p_from and p_to
      union all
      select 'expected', x.on_date, null, d.item_id, d.name, d.category, d.due_date,
          d.auto_renew, null, null, false, d.cost, d.currency
        from open_dates d
        -- No repeat is shorter than 7 days, which bounds the number of steps.
        cross join lateral generate_series(1, (last_expected - d.due_date) / 7 + 1) as s(step)
        cross join lateral (select private.repeat_date(d.due_date, d.recurrence_unit,
          d.recurrence_interval * s.step, d.anchor_day) as on_date) x
        where d.recurrence_unit is not null
          and x.on_date between p_from and last_expected and x.on_date > today
      union all
      -- Kept before its date: it is still to be paid, at what it cost then.
      select 'due', k.due_date, null, k.item_id, k.name, k.category, k.due_date, true, null, null,
          true, k.cost, k.currency
        from private.kept_dates(owner, today) k
        where k.due_date between p_from and p_to
      union all
      -- Shown only: a contract end sends nothing and is not an amount due.
      select 'contract_end', i.contract_end, null, i.id, i.name, i.category, o.due_date,
          i.auto_renew, null, null, false, null, null
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        where i.user_id = owner and i.ended_at is null and i.archived_at is null
          and i.contract_end between p_from and p_to
    )
    select coalesce(jsonb_agg(to_jsonb(e) order by e.on_date, e.kind, e.name, e.item_id), '[]')
      from entries e
  );
end;
$$;

create or replace function public.figures()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  today date := private.today(owner);
  horizon date;
begin
  if today is null then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  horizon := (date_trunc('month', today::timestamp) + interval '13 months' - interval '1 day')::date;

  return jsonb_build_object(
    'today', today,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', l.id, 'name', l.name, 'category', l.category, 'due_type', l.due_type,
          'currency', l.currency, 'cost', l.cost,
          'yearly_cost', round(l.cost * private.yearly_factor(l.recurrence_unit, l.recurrence_interval), 4),
          'repeats', l.recurrence_unit is not null, 'auto_renew', l.auto_renew,
          'state', l.state, 'status', l.status, 'due_date', l.due_date,
          'days_left', l.due_date - today,
          'pending_reminders', (select count(*) from public.occurrences o
            join public.reminders r on r.occurrence_id = o.id and r.status = 'pending'
            where o.item_id = l.id and o.outcome is null),
          'cancelled', l.ended_at is not null and exists (select 1 from public.occurrences o
            where o.item_id = l.id and o.outcome = 'cancelled')
        ) order by l.due_date, l.name, l.id), '[]')
      from public.item_list l
      where l.user_id = owner
    ),
    -- The calendar's own dates, so an expected repeat is worked out in one place.
    'dates', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'item_id', e -> 'item_id', 'date', e -> 'on_date', 'expected', e ->> 'kind' = 'expected',
          'kept', e -> 'kept', 'cost', e -> 'cost', 'currency', e -> 'currency')), '[]')
      from jsonb_array_elements(public.calendar_entries(today, horizon)) e
      where e ->> 'kind' not in ('reminder', 'contract_end')
    )
  );
end;
$$;

create or replace function private.kept_up(owner uuid, p_from date, p_to date)
returns table (user_id uuid, item_id uuid, name text, category text, due_type text, currency text,
  due_date date, outcome text, counted boolean, on_time boolean, days_early integer,
  reminder_days_before integer)
language sql stable
set search_path = ''
as $$
  select i.user_id, i.id, i.name, i.category, i.due_type, coalesce(o.currency, i.currency),
    o.due_date, o.outcome,
    o.outcome is null or o.decided_by_user,
    coalesce(o.resolved_on <= o.due_date, false),
    o.due_date - o.resolved_on,
    case when o.resolved_on <= o.due_date then (
      select o.due_date - r.remind_on from public.reminders r
      where r.occurrence_id = o.id and r.status = 'sent' and r.sent_at <= o.resolved_at
      order by r.sent_at desc, r.send_at desc limit 1)
    end
  from public.occurrences o
  join public.items i on i.id = o.item_id
  join public.profiles p on p.user_id = i.user_id
  cross join lateral (select (now() at time zone p.timezone)::date as today) t
  where (owner is null or i.user_id = owner)
    and o.due_date between p_from and p_to
    and (o.due_date < t.today or (o.due_date = t.today and o.outcome is not null))
    and (i.created_at at time zone p.timezone)::date <= o.due_date
    and (o.outcome is not null
      or (i.ended_at is null and i.archived_at is null and not i.auto_renew and i.paused_at is null))
$$;
