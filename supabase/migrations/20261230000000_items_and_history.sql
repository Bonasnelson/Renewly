-- Items: due dates, reminders, history, the rules that guard them and the reminder settings.
-- Signed-in users read the tables; every change goes through a function that takes the user
-- from the session. Error codes a caller can meet:
--   P0002 no such item   RN001 changed elsewhere   RN002 500 active items
--   RN003 2,000 items    RN004 300 changes an hour RN005 more than 10 reminders
--   RN006 not possible in this state               RN007 reminder not ahead
--   RN008 reminder after the due date of a self-renewing item
--   22023, 23502, 23514 input that is not allowed

-- Rules used by the tables ----------------------------------------------------------------

create function private.is_reminder_days(days integer[])
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(array_ndims(days), 1) = 1
    and cardinality(days) <= 10
    and array_position(days, null) is null
    and not exists (select 1 from unnest(days) d where d not between 1 and 3650)
    and cardinality(days) = (select count(distinct d) from unnest(days) d)
$$;

create function private.is_recurrence(unit text, amount integer)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(
    case
      when unit is null then amount is null
      when unit = 'day' then amount between 7 and 365
      when unit = 'week' then amount between 1 and 52
      when unit = 'month' then amount between 1 and 60
      when unit = 'year' then amount between 1 and 20
      else false
    end, false)
$$;

-- Tables ----------------------------------------------------------------------------------

alter table public.profiles
  add column currency text not null default 'CAD' check (currency in ('CAD', 'USD', 'EUR')),
  add column reminder_time time not null default '09:00',
  add column reminder_days_documents integer[] not null default '{180,90,30}'
    check (private.is_reminder_days(reminder_days_documents)),
  add column reminder_days_long integer[] not null default '{30,14,7,1}'
    check (private.is_reminder_days(reminder_days_long)),
  add column reminder_days_short integer[] not null default '{3,1}'
    check (private.is_reminder_days(reminder_days_short));

create table public.items (
  -- Made by the browser, so a repeated request cannot create a second item.
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  category text not null check (category in ('subscriptions', 'insurance', 'warranties',
    'personal_documents', 'vehicle_documents', 'memberships', 'other')),
  due_type text not null check (due_type in ('expiration', 'renewal', 'billing')),
  description text not null default '' check (char_length(description) <= 300),
  notes text not null default '' check (char_length(notes) <= 2000),
  -- Empty means unknown, never 0.
  cost numeric(12, 2) check (cost >= 0 and cost <> 'NaN'),
  currency text not null check (currency in ('CAD', 'USD', 'EUR')),
  recurrence_unit text,
  recurrence_interval integer,
  -- Keeps "the 31st" through shorter months.
  anchor_day smallint not null check (anchor_day between 1 and 31),
  auto_renew boolean not null default false,
  ended_at timestamptz,
  archived_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (private.is_recurrence(recurrence_unit, recurrence_interval)),
  check (not auto_renew or recurrence_unit is not null)
);
create index items_of_user on public.items (user_id);

create table public.occurrences (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  user_id uuid not null,
  due_date date not null check (due_date between '1900-01-01' and '2199-12-31'),
  outcome text check (outcome in ('renewed', 'cancelled', 'no_action')),
  decided_by_user boolean not null default false,
  resolved_at timestamptz,
  -- The user's own day, used to tell whether it was handled on time.
  resolved_on date,
  cost numeric(12, 2),
  currency text,
  unique (id, user_id),
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  check ((outcome is null) = (resolved_at is null))
);
create index occurrences_of_item on public.occurrences (item_id, due_date);
create unique index one_open_occurrence on public.occurrences (item_id) where outcome is null;

create table public.reminder_rules (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  user_id uuid not null,
  days_before integer not null check (days_before between 1 and 3650),
  remind_at time not null,
  unique (id, user_id),
  unique (item_id, days_before, remind_at),
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null,
  user_id uuid not null,
  source text not null check (source in ('rule', 'chosen', 'snooze')),
  rule_id uuid,
  remind_on date not null,
  remind_at time not null,
  send_at timestamptz not null,
  sent_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'sent', 'skipped', 'stopped')),
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete cascade,
  foreign key (rule_id, user_id) references public.reminder_rules (id, user_id)
    on delete set null (rule_id)
);
create index reminders_of_occurrence on public.reminders (occurrence_id);

create table public.item_events (
  id bigint generated always as identity primary key,
  item_id uuid not null,
  user_id uuid not null,
  type text not null check (type in ('created', 'edited', 'date_changed', 'cost_changed', 'renewed',
    'cancelled', 'no_action', 'auto_renewed', 'corrected', 'archived', 'restored')),
  -- What an outcome replaced, so that it can be corrected.
  state_before jsonb,
  details jsonb not null default '{}',
  corrected_at timestamptz,
  at timestamptz not null default now(),
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade
);
create index events_of_item on public.item_events (item_id, id);

-- Counted apart from the history, which goes away with a deleted item.
create table private.changes (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index changes_of_user on private.changes (user_id, at);

alter table public.items enable row level security;
alter table public.occurrences enable row level security;
alter table public.reminder_rules enable row level security;
alter table public.reminders enable row level security;
alter table public.item_events enable row level security;

grant select on table public.items, public.occurrences, public.reminder_rules, public.reminders,
  public.item_events to authenticated;

create policy "own items" on public.items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own occurrences" on public.occurrences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own reminder rules" on public.reminder_rules
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own reminders" on public.reminders
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own item events" on public.item_events
  for select to authenticated using ((select auth.uid()) = user_id);

-- For the list: each item with its current due date and, from the user's own today, its status.
-- security_invoker makes the row rules of the tables apply to whoever reads.
create view public.item_list with (security_invoker = true) as
select
  i.id, i.user_id, i.name, i.category, i.due_type, i.description, i.notes, i.cost, i.currency,
  i.recurrence_unit, i.recurrence_interval, i.anchor_day, i.auto_renew, i.ended_at, i.archived_at,
  i.version, i.created_at, o.due_date,
  case
    when i.archived_at is not null then 'archived'
    when i.ended_at is not null then 'ended'
    else 'active'
  end as state,
  case
    when i.archived_at is not null or i.ended_at is not null then null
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
  end as status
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

grant select on table public.item_list to authenticated;

-- Dates -----------------------------------------------------------------------------------

create function private.on_anchor(on_day date, anchor integer)
returns boolean
language sql immutable
set search_path = ''
as $$
  select extract(day from on_day)::integer = least(
    anchor,
    extract(day from date_trunc('month', on_day::timestamp) + interval '1 month' - interval '1 day')::integer)
$$;

-- The one place repeat dates are calculated: "steps" units after "from_date".
create function private.repeat_date(from_date date, unit text, steps integer, anchor integer)
returns date
language plpgsql immutable
set search_path = ''
as $$
declare
  first_day date;
begin
  if unit = 'day' then
    return from_date + steps;
  elsif unit = 'week' then
    return from_date + steps * 7;
  end if;
  first_day := (date_trunc('month', from_date::timestamp)
    + make_interval(months => case when unit = 'year' then steps * 12 else steps end))::date;
  return first_day - 1 + least(
    anchor, extract(day from first_day + interval '1 month' - interval '1 day')::integer);
end;
$$;

-- The first date of the series after "due" that is also after "today".
create function private.next_date(due date, unit text, amount integer, anchor integer, today date)
returns date
language plpgsql immutable
set search_path = ''
as $$
declare
  step integer := 0;
  result date;
begin
  if unit is null then
    return null;
  end if;
  -- A missing value here would keep the loop from ever ending.
  if due is null or today is null or amount is null or amount < 1
    or unit not in ('day', 'week', 'month', 'year') then
    raise exception 'unknown repeat' using errcode = '22023';
  end if;
  loop
    step := step + 1;
    result := private.repeat_date(due, unit, amount * step, anchor);
    exit when result > due and result > today;
  end loop;
  return result;
end;
$$;

create function private.send_at(remind_on date, remind_at time, tz text)
returns timestamptz
language sql stable
set search_path = ''
as $$
  select (remind_on + remind_at) at time zone tz
$$;

create function private.today(owner uuid)
returns date
language sql stable
set search_path = ''
as $$
  select (now() at time zone p.timezone)::date from public.profiles p where p.user_id = owner
$$;

-- Shared steps of the functions -----------------------------------------------------------

-- Returns the signed-in user. The lock makes one user's changes wait for each other,
-- so the limits and the version check cannot be raced.
create function private.begin_change()
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
begin
  perform 1 from public.profiles p where p.user_id = owner for update;
  if not found then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  delete from private.changes c where c.user_id = owner and c.at < now() - interval '1 hour';
  if (select count(*) from private.changes c where c.user_id = owner) >= 300 then
    raise exception 'too many changes' using errcode = 'RN004';
  end if;
  insert into private.changes (user_id) values (owner);
  return owner;
end;
$$;

-- Another user's item looks the same as a missing one.
create function private.lock_item(owner uuid, item uuid, seen_version integer)
returns public.items
language plpgsql
set search_path = ''
as $$
declare
  found_item public.items;
begin
  select * into found_item from public.items i where i.id = item and i.user_id = owner for update;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  if found_item.version is distinct from seen_version then
    raise exception 'changed elsewhere' using errcode = 'RN001';
  end if;
  return found_item;
end;
$$;

create function private.require_active(item public.items)
returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if item.ended_at is not null or item.archived_at is not null then
    raise exception 'not possible in this state' using errcode = 'RN006';
  end if;
end;
$$;

create function private.require_room(owner uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if (select count(*) from public.items i
      where i.user_id = owner and i.ended_at is null and i.archived_at is null) >= 500 then
    raise exception '500 active items' using errcode = 'RN002';
  end if;
end;
$$;

create function private.bump(item uuid)
returns integer
language sql
set search_path = ''
as $$
  update public.items i set version = i.version + 1, updated_at = now()
  where i.id = item
  returning i.version
$$;

create function private.log_event(item uuid, owner uuid, kind text, details jsonb, state_before jsonb default null)
returns void
language sql
set search_path = ''
as $$
  insert into public.item_events (item_id, user_id, type, details, state_before)
  values (item, owner, kind, details, state_before)
$$;

-- Replaces the rules and chosen dates with the given list:
-- [{"days_before": 30, "time": "09:00"}, {"date": "2027-02-10"}]. Snoozes are left alone.
create function private.set_reminders(item uuid, list jsonb)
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
  reminder uuid;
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

  delete from public.reminder_rules r where r.item_id = item;

  for entry in select e from jsonb_array_elements(list) e loop
    if jsonb_typeof(entry) <> 'object' or (entry ? 'days_before') = (entry ? 'date') then
      raise exception 'a reminder is days before or a date' using errcode = '22023';
    end if;
    at_time := coalesce((entry ->> 'time')::time, usual_time);

    if entry ? 'days_before' then
      insert into public.reminder_rules (item_id, user_id, days_before, remind_at)
      values (item, the_item.user_id, (entry ->> 'days_before')::integer, at_time)
      on conflict do nothing;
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

  delete from public.reminders r
    where r.occurrence_id = open_date.id and r.source = 'chosen'
      and r.status in ('pending', 'stopped') and r.id <> all (kept);
end;
$$;

-- Brings the pending reminders of the open date in line with the item, after any change.
create function private.schedule(item uuid)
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
    where r.occurrence_id = open_date.id and r.source = 'rule' and r.status in ('pending', 'stopped');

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
      and private.send_at(open_date.due_date - r.days_before, r.remind_at, zone) > now();

  update public.reminders r set status = 'pending'
    where r.occurrence_id = open_date.id and r.source <> 'rule' and r.status = 'stopped'
      and r.send_at > now() and not (the_item.auto_renew and r.remind_on > open_date.due_date);

  -- A self-renewing item moves on the next day, so a later reminder would be too late.
  update public.reminders r set status = 'stopped'
    where r.occurrence_id = open_date.id and r.source <> 'rule' and r.status = 'pending'
      and the_item.auto_renew and r.remind_on > open_date.due_date;
end;
$$;

create function private.close_occurrence(occurrence uuid, result text, by_user boolean, on_day date)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.occurrences o
    set outcome = result, decided_by_user = by_user, resolved_at = now(), resolved_on = on_day,
      cost = i.cost, currency = i.currency
    from public.items i
    where o.id = occurrence and i.id = o.item_id;
  update public.reminders r set status = 'stopped'
    where r.occurrence_id = occurrence and r.status = 'pending';
end;
$$;

-- Moves the open date and records it. Choosing another date is what changes the anchor day.
create function private.move_due_date(item public.items, new_date date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  open_date public.occurrences;
begin
  select * into open_date from public.occurrences o where o.item_id = item.id and o.outcome is null;
  if open_date.id is null then
    raise exception 'no open date' using errcode = 'RN006';
  end if;
  update public.occurrences o set due_date = new_date where o.id = open_date.id;
  update public.items i set anchor_day = extract(day from new_date) where i.id = item.id;
  perform private.log_event(item.id, item.user_id, 'date_changed',
    jsonb_build_object('from', open_date.due_date, 'to', new_date));
end;
$$;

-- Functions for signed-in users -----------------------------------------------------------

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
  p_anchor_day integer default null
)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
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
  perform private.set_reminders(p_id, coalesce(p_reminders, '[]'));
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'created', jsonb_build_object('due_date', p_due_date));
  return 1;
end;
$$;

-- Saves the whole form. p_reminders left empty (null) keeps the reminders as they are.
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
  p_reminders jsonb default null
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

-- Renewed, paid, replaced and "keep it". The date is the one the user confirmed.
create function public.renew_item(p_id uuid, p_version integer, p_next_due_date date, p_new_cost numeric default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
  closed public.occurrences;
  opened uuid;
begin
  perform private.require_active(item);
  select * into closed from public.occurrences o where o.item_id = p_id and o.outcome is null;
  if p_next_due_date is null or p_next_due_date <= closed.due_date then
    raise exception 'the next date must be later' using errcode = '22023';
  end if;

  perform private.close_occurrence(closed.id, 'renewed', true, private.today(owner));
  insert into public.occurrences (item_id, user_id, due_date)
    values (p_id, owner, p_next_due_date) returning id into opened;
  update public.items i set
    cost = coalesce(p_new_cost, i.cost),
    anchor_day = case
      when private.on_anchor(p_next_due_date, i.anchor_day) then i.anchor_day
      else extract(day from p_next_due_date)
    end
    where i.id = p_id;
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'renewed',
    jsonb_build_object('due_date', closed.due_date, 'next_due_date', p_next_due_date),
    jsonb_build_object('occurrence_id', closed.id, 'opened_id', opened, 'anchor_day', item.anchor_day,
      'cost_changed', p_new_cost is not null, 'cost', item.cost));
  return private.bump(p_id);
end;
$$;

create function public.cancel_item(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
  closed public.occurrences;
begin
  perform private.require_active(item);
  select * into closed from public.occurrences o where o.item_id = p_id and o.outcome is null;
  perform private.close_occurrence(closed.id, 'cancelled', true, private.today(owner));
  update public.items i set ended_at = now() where i.id = p_id;
  perform private.log_event(p_id, owner, 'cancelled', jsonb_build_object('due_date', closed.due_date),
    jsonb_build_object('occurrence_id', closed.id, 'anchor_day', item.anchor_day));
  return private.bump(p_id);
end;
$$;

-- No action needed: a repeating item goes to its next date, any other one ends.
create function public.skip_item(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
  closed public.occurrences;
  next_due date;
  opened uuid;
begin
  perform private.require_active(item);
  select * into closed from public.occurrences o where o.item_id = p_id and o.outcome is null;
  next_due := private.next_date(closed.due_date, item.recurrence_unit, item.recurrence_interval,
    item.anchor_day, private.today(owner));
  perform private.close_occurrence(closed.id, 'no_action', true, private.today(owner));
  if next_due is null then
    update public.items i set ended_at = now() where i.id = p_id;
  else
    insert into public.occurrences (item_id, user_id, due_date)
      values (p_id, owner, next_due) returning id into opened;
    perform private.schedule(p_id);
  end if;
  perform private.log_event(p_id, owner, 'no_action',
    jsonb_build_object('due_date', closed.due_date, 'next_due_date', next_due),
    jsonb_build_object('occurrence_id', closed.id, 'opened_id', opened, 'anchor_day', item.anchor_day));
  return private.bump(p_id);
end;
$$;

create function public.change_due_date(p_id uuid, p_version integer, p_due_date date)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  perform private.require_active(item);
  if p_due_date is null then
    raise exception 'due date not allowed' using errcode = '22023';
  end if;
  perform private.move_due_date(item, p_due_date);
  perform private.schedule(p_id);
  return private.bump(p_id);
end;
$$;

-- Undo and "Correct this": reopens the date closed by the latest outcome the user recorded.
create function public.correct_last_action(p_id uuid, p_version integer)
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
      and e.type in ('renewed', 'cancelled', 'no_action', 'auto_renewed')
    order by e.id desc limit 1;
  if last_action.id is null or last_action.type = 'auto_renewed' or item.archived_at is not null then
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

create function public.archive_item(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  if item.archived_at is not null then
    raise exception 'already archived' using errcode = 'RN006';
  end if;
  update public.items i set archived_at = now() where i.id = p_id;
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'archived', '{}');
  return private.bump(p_id);
end;
$$;

create function public.restore_item(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
  today date := private.today(owner);
begin
  if item.archived_at is null then
    raise exception 'not archived' using errcode = 'RN006';
  end if;
  if item.ended_at is null then
    perform private.require_room(owner);
  end if;
  update public.items i set archived_at = null where i.id = p_id;
  -- A self-renewing item comes back on its next date still ahead.
  if item.auto_renew then
    update public.occurrences o
      set due_date = private.next_date(o.due_date, item.recurrence_unit, item.recurrence_interval,
        item.anchor_day, today)
      where o.item_id = p_id and o.outcome is null and o.due_date < today;
  end if;
  perform private.schedule(p_id);
  perform private.log_event(p_id, owner, 'restored', '{}');
  return private.bump(p_id);
end;
$$;

create function public.delete_item(p_id uuid, p_version integer)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  item public.items := private.lock_item(owner, p_id, p_version);
begin
  delete from public.items i where i.id = item.id;
end;
$$;

-- The next date to show for confirmation, for a saved item or one still on the form.
create function public.suggest_next_date(
  p_due_date date,
  p_recurrence_unit text,
  p_recurrence_interval integer,
  p_anchor_day integer default null
)
returns date
language plpgsql stable security definer
set search_path = ''
as $$
declare
  today date := private.today((select auth.uid()));
begin
  if today is null then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  if p_due_date is null or p_due_date not between '1900-01-01' and '2199-12-31'
    or not private.is_recurrence(p_recurrence_unit, p_recurrence_interval)
    or p_anchor_day not between 1 and 31 then
    raise exception 'input not allowed' using errcode = '22023';
  end if;
  return private.next_date(p_due_date, p_recurrence_unit, p_recurrence_interval,
    coalesce(p_anchor_day, extract(day from p_due_date)::integer), today);
end;
$$;

-- Self-renewing items whose day after the due date has come, at the user's reminder time, move on.
-- Called before items are read until the reminder job does it. Returns how many moved.
create function public.renew_due_items()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  zone text;
  usual_time time;
  item public.items;
  open_date public.occurrences;
  next_due date;
  moved integer := 0;
begin
  select p.timezone, p.reminder_time into zone, usual_time
    from public.profiles p where p.user_id = owner for update;
  if not found then
    raise exception 'no profile' using errcode = 'P0002';
  end if;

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
    perform private.bump(item.id);
    moved := moved + 1;
  end loop;
  return moved;
end;
$$;

grant execute on function
  public.add_item(uuid, text, text, text, date, text, text, numeric, text, text, integer, boolean, jsonb, integer),
  public.edit_item(uuid, integer, text, text, text, date, text, text, numeric, text, text, integer, boolean, jsonb),
  public.renew_item(uuid, integer, date, numeric),
  public.cancel_item(uuid, integer),
  public.skip_item(uuid, integer),
  public.change_due_date(uuid, integer, date),
  public.correct_last_action(uuid, integer),
  public.archive_item(uuid, integer),
  public.restore_item(uuid, integer),
  public.delete_item(uuid, integer),
  public.suggest_next_date(date, text, integer, integer),
  public.renew_due_items()
to authenticated;

-- Profile: the reminder settings join the save ---------------------------------------------

-- Same name with defaults added, so the three-value call of the current site still works.
drop function public.save_profile(text, text, text);

create function public.save_profile(
  language text,
  timezone text,
  theme text,
  currency text default null,
  reminder_time time default null,
  reminder_days_documents integer[] default null,
  reminder_days_long integer[] default null,
  reminder_days_short integer[] default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_timezone(save_profile.timezone) then
    raise exception 'unknown timezone' using errcode = '22023';
  end if;

  update public.profiles p
  set language = save_profile.language,
      timezone = save_profile.timezone,
      theme = save_profile.theme,
      currency = coalesce(save_profile.currency, p.currency),
      reminder_time = coalesce(save_profile.reminder_time, p.reminder_time),
      reminder_days_documents = coalesce(save_profile.reminder_days_documents, p.reminder_days_documents),
      reminder_days_long = coalesce(save_profile.reminder_days_long, p.reminder_days_long),
      reminder_days_short = coalesce(save_profile.reminder_days_short, p.reminder_days_short),
      saved_at = now()
  where p.user_id = (select auth.uid());

  if not found then
    raise exception 'no profile' using errcode = 'P0002';
  end if;

  -- Reminders keep their local hour in the new timezone.
  update public.reminders r
  set send_at = private.send_at(r.remind_on, r.remind_at, save_profile.timezone)
  where r.user_id = (select auth.uid()) and r.status in ('pending', 'stopped');
end;
$$;
grant execute on function
  public.save_profile(text, text, text, text, time, integer[], integer[], integer[])
to authenticated;
