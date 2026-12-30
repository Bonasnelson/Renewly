-- Release 2.0, packages A and B: price history, introductory price, recorded payments, and what the
-- user types about a provider. Adds tables and columns and replaces functions. The only rows written
-- for what exists already are one starting price per item with a cost. Going back means restoring
-- the earlier functions and view; the new tables and columns can stay unused.

alter table public.items
  add column intro_ends date check (intro_ends between '1900-01-01' and '2199-12-31'),
  add column price_after numeric(12, 2) check (price_after >= 0 and price_after <> 'NaN'),
  add column provider text check (char_length(provider) between 1 and 80),
  add column cancel_steps text check (char_length(cancel_steps) between 1 and 1000),
  -- Screens make a link of it, so no other scheme gets in.
  add column cancel_url text check (char_length(cancel_url) <= 300
    and cancel_url ~ '^https?://[^[:space:]]+$'),
  add constraint intro_price_complete check ((intro_ends is null) = (price_after is null));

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
  o.due_date - i.notice_days as cancel_by,
  i.intro_ends, i.price_after, i.provider, i.cancel_steps, i.cancel_url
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

-- Price history ---------------------------------------------------------------------------

create table public.price_changes (
  id bigint generated always as identity primary key,
  item_id uuid not null,
  user_id uuid not null,
  -- Empty: the cost was removed.
  cost numeric(12, 2),
  currency text not null,
  changed_on date not null,
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade
);
create index price_changes_of_item on public.price_changes (item_id, id);
alter table public.price_changes enable row level security;
create policy "own price changes" on public.price_changes
  for select to authenticated using ((select auth.uid()) = user_id);
grant select on table public.price_changes to authenticated;

-- Earlier changes were not kept, so the history of an existing item starts today.
insert into public.price_changes (item_id, user_id, cost, currency, changed_on)
  select i.id, i.user_id, i.cost, i.currency, private.today(i.user_id)
  from public.items i where i.cost is not null;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('reminder', 'due_today', 'overdue', 'price_rise'));

-- Every way a cost can change passes here: the form, a renewal, import and a correction. A rise is
-- shown in the notification centre once, because it is written once.
create function private.note_price()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  change bigint;
  rose boolean := false;
begin
  if tg_op = 'UPDATE' then
    if new.cost is not distinct from old.cost and new.currency = old.currency then
      return null;
    end if;
    rose := coalesce(new.currency = old.currency and new.cost > old.cost, false);
  elsif new.cost is null then
    return null;
  end if;

  insert into public.price_changes (item_id, user_id, cost, currency, changed_on)
    values (new.id, new.user_id, new.cost, new.currency, private.today(new.user_id))
    returning id into change;
  if rose then
    insert into public.notifications (user_id, item_id, occurrence_id, kind, key)
      select new.user_id, new.id, o.id, 'price_rise', 'price:' || change::text
      from public.occurrences o where o.item_id = new.id
      order by (o.outcome is null) desc, o.due_date desc
      limit 1;
  end if;
  return null;
end;
$$;
create trigger note_price after insert or update of cost, currency on public.items
  for each row execute function private.note_price();

-- Introductory price ------------------------------------------------------------------------

-- The introductory price holds up to and including its end date.
create function private.price_on(item public.items, on_day date)
returns numeric
language sql immutable
set search_path = ''
as $$
  select case when item.intro_ends is not null and on_day > item.intro_ends
    then item.price_after else item.cost end
$$;

-- As before, except that the date keeps the price in force on that date.
create or replace function private.close_occurrence(occurrence uuid, result text, by_user boolean,
  on_day date)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.occurrences o
    set outcome = result, decided_by_user = by_user, resolved_at = now(), resolved_on = on_day,
      cost = private.price_on(i, o.due_date), currency = i.currency
    from public.items i
    where o.id = occurrence and i.id = o.item_id;
  update public.reminders r set status = 'stopped'
    where r.occurrence_id = occurrence and r.status = 'pending';
end;
$$;

-- A cost typed after the introductory price ended is the newer word on it.
create function private.drop_ended_intro()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.cost is distinct from old.cost and new.intro_ends is not distinct from old.intro_ends
    and old.intro_ends < private.today(new.user_id) then
    new.intro_ends := null;
    new.price_after := null;
  end if;
  return new;
end;
$$;
create trigger drop_ended_intro before update of cost on public.items
  for each row execute function private.drop_ended_intro();

-- An introductory price that has ended becomes the cost, on each user's own day. It waits while a
-- date from the introductory period is still open, so that the date keeps its price.
create function private.end_intro_prices()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  moved integer;
begin
  -- Profiles first, as in every other change, so that two writers take turns.
  perform 1 from public.profiles p
    where exists (select 1 from public.items i where i.user_id = p.user_id
      and i.intro_ends < (now() at time zone p.timezone)::date)
    order by p.user_id for update;

  update public.items i
    set cost = i.price_after, intro_ends = null, price_after = null,
      version = i.version + 1, updated_at = now()
    from public.profiles p
    where p.user_id = i.user_id and i.ended_at is null and i.archived_at is null
      and i.intro_ends < (now() at time zone p.timezone)::date
      and not exists (select 1 from public.occurrences o
        where o.item_id = i.id and o.outcome is null and o.due_date <= i.intro_ends);
  get diagnostics moved = row_count;
  return moved;
end;
$$;

-- A job of its own: a rise it finds is shown in the notification centre and sends no push.
select cron.schedule('renewly-intro-prices', '*/15 * * * *', 'select private.end_intro_prices()');

-- The new fields are saved with the item. Unlike the 1.1 ones, each stays as it is unless named.
create or replace function private.set_terms(item uuid, terms jsonb)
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
    free_trial = coalesce((terms ->> 'free_trial')::boolean, false),
    intro_ends = case when terms ? 'intro_ends'
      then (terms ->> 'intro_ends')::date else i.intro_ends end,
    price_after = case when terms ? 'price_after'
      then (terms ->> 'price_after')::numeric else i.price_after end,
    provider = case when terms ? 'provider'
      then nullif(btrim(terms ->> 'provider', E' \t\r\n'), '') else i.provider end,
    cancel_steps = case when terms ? 'cancel_steps'
      then nullif(btrim(terms ->> 'cancel_steps', E' \t\r\n'), '') else i.cancel_steps end,
    cancel_url = case when terms ? 'cancel_url'
      then nullif(btrim(terms ->> 'cancel_url', E' \t\r\n'), '') else i.cancel_url end
  where i.id = item;
end;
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
          i.recurrence_interval, i.anchor_day, i.cost, i.currency, o.id as occurrence_id, o.due_date,
          i.intro_ends, i.price_after
        from public.items i
        join public.occurrences o on o.item_id = i.id and o.outcome is null
        where i.user_id = owner and i.ended_at is null and i.archived_at is null
          and i.paused_at is null
    ), entries as (
      select 'due' as kind, d.due_date as on_date, null::time as at_time, d.item_id, d.name,
          d.category, d.due_date, d.auto_renew, null::uuid as reminder_id, null::text as source,
          false as kept,
          case when d.due_date > d.intro_ends then d.price_after else d.cost end as cost, d.currency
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
          d.auto_renew, null, null, false,
          case when x.on_date > d.intro_ends then d.price_after else d.cost end, d.currency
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

-- Payments ----------------------------------------------------------------------------------

-- What was paid for a due date. It moves no date. Correcting the renewal that opened a date removes
-- that date, and a payment recorded on it goes with it.
create table public.payments (
  -- One payment for a due date, so that a second press records one.
  occurrence_id uuid primary key,
  item_id uuid not null,
  user_id uuid not null,
  amount numeric(12, 2) not null check (amount >= 0 and amount <> 'NaN'),
  currency text not null check (currency in ('CAD', 'USD', 'EUR')),
  paid_on date not null check (paid_on >= '1900-01-01'),
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete cascade,
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade
);
create index payments_of_item on public.payments (item_id);
alter table public.payments enable row level security;
create policy "own payments" on public.payments
  for select to authenticated using ((select auth.uid()) = user_id);
grant select on table public.payments to authenticated;

create function public.record_payment(p_occurrence_id uuid, p_amount numeric, p_paid_on date)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if p_paid_on is null or p_paid_on > private.today(owner) then
    raise exception 'payment date not allowed' using errcode = '22023';
  end if;
  insert into public.payments as p (occurrence_id, item_id, user_id, amount, currency, paid_on)
    select o.id, o.item_id, owner, p_amount, coalesce(o.currency, i.currency), p_paid_on
    from public.occurrences o
    join public.items i on i.id = o.item_id
    where o.id = p_occurrence_id and o.user_id = owner
  on conflict (occurrence_id) do update
    set amount = excluded.amount, currency = excluded.currency, paid_on = excluded.paid_on
    where p.user_id = owner;
  if not found then
    raise exception 'no such date' using errcode = 'P0002';
  end if;
end;
$$;

create function public.remove_payment(p_occurrence_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.payments p where p.occurrence_id = p_occurrence_id and p.user_id = owner;
  if not found then
    raise exception 'no such payment' using errcode = 'P0002';
  end if;
end;
$$;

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
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;

grant execute on function
  public.record_payment(uuid, numeric, date),
  public.remove_payment(uuid)
to authenticated;
