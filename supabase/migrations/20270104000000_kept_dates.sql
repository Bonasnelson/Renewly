-- A self-renewing item kept before its date: that date stays in the calendar, the feed and the
-- amounts due until it passes, marked "kept" (PRD 86). Only functions change.

-- Self-renewing dates somebody confirmed that have not passed. One that renewed with nobody
-- deciding is already behind, and an ordinary early renewal has been paid.
create function private.kept_dates(owner uuid, today date)
returns table (occurrence_id uuid, item_id uuid, name text, category text, due_date date,
  cost numeric, currency text)
language sql stable
set search_path = ''
as $$
  select o.id, i.id, i.name, i.category, o.due_date, o.cost, o.currency
  from public.items i
  join public.occurrences o on o.item_id = i.id
  where i.user_id = owner and i.auto_renew and i.ended_at is null and i.archived_at is null
    and o.outcome = 'renewed' and o.decided_by_user and o.due_date >= today
$$;

-- As before, with kept dates and a kept flag on every entry.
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
      union all
      select r.id, 'reminder', r.remind_on, i.id, i.name, false
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        join public.reminders r on r.occurrence_id = o.id and r.status = 'pending'
        where i.user_id = f.user_id and i.ended_at is null and i.archived_at is null
      union all
      select k.occurrence_id, 'due', k.due_date, k.item_id, k.name, true
        from private.kept_dates(f.user_id, private.today(f.user_id)) k
    ) e), '[]'::jsonb))
  from public.feed_links f
  join public.profiles p on p.user_id = f.user_id
  where f.secret_hash = sha256(convert_to(p_secret, 'UTF8'))
$$;

-- As before, with kept dates, and on every dated entry the amount and currency it is for.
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
    )
    select coalesce(jsonb_agg(to_jsonb(e) order by e.on_date, e.kind, e.name, e.item_id), '[]')
      from entries e
  );
end;
$$;

-- As before; each coming date now says whether it is kept and what it costs.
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
      where e ->> 'kind' <> 'reminder'
    )
  );
end;
$$;
