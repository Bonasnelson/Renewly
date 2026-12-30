-- Calendar: the private feed link, the read behind the feed and the read behind the calendar page.
-- Both reads return one value, so that the row limit of the API cannot silently cut them.

create table public.feed_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Only the hash: the secret is shown once and cannot be read back.
  secret_hash bytea not null unique,
  created_at timestamptz not null default now()
);
alter table public.feed_links enable row level security;
create policy "read own feed link" on public.feed_links
  for select to authenticated using (user_id = (select auth.uid()));
grant select (user_id, created_at) on public.feed_links to authenticated;

-- Replaces any link there was: the old one stops at the next request.
create function public.create_feed_link()
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  -- Two random identifiers: 244 random bits, with no extension needed.
  secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.feed_links (user_id, secret_hash)
    values (owner, sha256(convert_to(secret, 'UTF8')))
    on conflict (user_id) do update set secret_hash = excluded.secret_hash, created_at = now();
  return secret;
end;
$$;

create function public.remove_feed_link()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.feed_links f where f.user_id = owner;
end;
$$;

-- For visitors: empty for an unknown secret. Names, dates and item ids only: no costs, no notes,
-- no expected dates. It takes the secret, not the hash, so that a leaked hash opens nothing.
create function public.read_feed(p_secret text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('language', p.language, 'entries', coalesce((
    select jsonb_agg(
        jsonb_build_object('id', e.id, 'kind', e.kind, 'date', e.on_date, 'item_id', e.item_id,
          'name', e.name)
        order by e.on_date, e.id)
    from (
      select o.id, 'due' as kind, o.due_date as on_date, i.id as item_id, i.name
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        where i.user_id = f.user_id and i.ended_at is null and i.archived_at is null
      union all
      select r.id, 'reminder', r.remind_on, i.id, i.name
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        join public.reminders r on r.occurrence_id = o.id and r.status = 'pending'
        where i.user_id = f.user_id and i.ended_at is null and i.archived_at is null
    ) e), '[]'::jsonb))
  from public.feed_links f
  join public.profiles p on p.user_id = f.user_id
  where f.secret_hash = sha256(convert_to(p_secret, 'UTF8'))
$$;

-- What the calendar page shows between two days: open due dates, pending reminders and the
-- expected repeats of the next 24 months.
create function public.calendar_entries(p_from date, p_to date)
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
          i.recurrence_interval, i.anchor_day, o.id as occurrence_id, o.due_date
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        where i.user_id = owner and i.ended_at is null and i.archived_at is null
    ), entries as (
      select 'due' as kind, d.due_date as on_date, null::time as at_time, d.item_id, d.name,
          d.category, d.due_date, d.auto_renew, null::uuid as reminder_id, null::text as source
        from open_dates d
        where d.due_date between p_from and p_to
      union all
      select 'reminder', r.remind_on, r.remind_at, d.item_id, d.name, d.category, d.due_date,
          d.auto_renew, r.id, r.source
        from open_dates d
        join public.reminders r on r.occurrence_id = d.occurrence_id and r.status = 'pending'
        where r.remind_on between p_from and p_to
      union all
      select 'expected', x.on_date, null, d.item_id, d.name, d.category, d.due_date,
          d.auto_renew, null, null
        from open_dates d
        -- No repeat is shorter than 7 days, which bounds the number of steps.
        cross join lateral generate_series(1, (last_expected - d.due_date) / 7 + 1) as s(step)
        cross join lateral (select private.repeat_date(d.due_date, d.recurrence_unit,
          d.recurrence_interval * s.step, d.anchor_day) as on_date) x
        where d.recurrence_unit is not null
          and x.on_date between p_from and last_expected and x.on_date > today
    )
    select coalesce(jsonb_agg(to_jsonb(e) order by e.on_date, e.kind, e.name, e.item_id), '[]')
      from entries e
  );
end;
$$;

grant execute on function
  public.create_feed_link(),
  public.remove_feed_link(),
  public.calendar_entries(date, date)
to authenticated;
grant execute on function public.read_feed(text) to anon, authenticated;
