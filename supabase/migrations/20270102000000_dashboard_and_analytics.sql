-- Dashboard and analytics: every figure and every list behind it starts from these functions.

-- How often a year a repeat falls due: monthly 12, every N years 1/N, days and weeks 365/days.
create function private.yearly_factor(unit text, amount integer)
returns numeric
language sql immutable
set search_path = ''
as $$
  select case unit
    when 'day' then 365.0 / amount
    when 'week' then 365.0 / (7 * amount)
    when 'month' then 12.0 / amount
    when 'year' then 1.0 / amount
  end
$$;

-- The user's items as they stand, and the dates still coming up to the end of the twelfth month
-- after this one. Figures and lists are both built from these rows, so their counts agree.
create function public.figures()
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
          'item_id', e -> 'item_id', 'date', e -> 'on_date', 'expected', e ->> 'kind' = 'expected')), '[]')
      from jsonb_array_elements(public.calendar_entries(today, horizon)) e
      where e ->> 'kind' <> 'reminder'
    )
  );
end;
$$;

-- The share handled on time (PRD 11), one row for each due date between two days that has passed,
-- or is today and handled. A row that is not "counted" renewed by itself with nobody deciding.
-- Left out altogether: a date already past when its item was added, and an open date that is not
-- overdue (ended, archived or self-renewing item). A null owner means every user.
create function private.kept_up(owner uuid, p_from date, p_to date)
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
      or (i.ended_at is null and i.archived_at is null and not i.auto_renew))
$$;

create function public.kept_up(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
begin
  -- Never null further down: a null owner reads every user.
  if private.today(owner) is null then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then
    raise exception 'range not allowed' using errcode = '22023';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(k) - 'user_id' order by k.due_date, k.name, k.item_id), '[]')
    from private.kept_up(owner, p_from, p_to) k
  );
end;
$$;

-- The owner's own measure: the same calculation across users, without any item.
create function public.on_time_share(p_from date, p_to date)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users', count(distinct k.user_id) filter (where k.counted),
    'counted', count(*) filter (where k.counted),
    'on_time', count(*) filter (where k.counted and k.on_time))
  from private.kept_up(null, p_from, p_to) k
$$;

grant execute on function public.figures(), public.kept_up(date, date) to authenticated;
grant execute on function public.on_time_share(date, date) to service_role;
