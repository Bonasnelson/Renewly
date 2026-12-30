-- Release 2.0, package E: up to 20 reminder rules, run by the delivery job, and checklists on an
-- item, ticked off for each due date. Adds tables and functions, and one step to the job. No rule
-- runs text or changes or deletes an item. Going back means restoring the earlier job and export;
-- the new tables can stay unused.

-- Rules -----------------------------------------------------------------------------------------

create table public.automation_rules (
  -- Made by the browser, so that a second press saves one rule.
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Each condition left empty matches every item.
  category text check (category in ('subscriptions', 'insurance', 'warranties',
    'personal_documents', 'vehicle_documents', 'memberships', 'other')),
  due_type text check (due_type in ('expiration', 'renewal', 'billing')),
  cost_over numeric(12, 2) check (cost_over >= 0 and cost_over <> 'NaN'),
  currency text check (currency in ('CAD', 'USD', 'EUR')),
  days_before integer not null check (days_before between 0 and 365),
  repeat_daily boolean not null default false,
  created_at timestamptz not null default now(),
  check ((cost_over is null) = (currency is null)),
  unique (id, user_id)
);
create index rules_of_user on public.automation_rules (user_id);
alter table public.automation_rules enable row level security;
create policy "read own rules" on public.automation_rules
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.automation_rules to authenticated;

-- What each rule did.
create table public.rule_runs (
  id bigint generated always as identity primary key,
  rule_id uuid not null,
  user_id uuid not null,
  item_id uuid not null,
  occurrence_id uuid not null,
  due_date date not null,
  run_on date not null,
  ran_at timestamptz not null default now(),
  -- A second run on the same day does nothing.
  unique (rule_id, occurrence_id, due_date, run_on),
  foreign key (rule_id, user_id) references public.automation_rules (id, user_id) on delete cascade,
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete cascade
);
create index runs_of_user on public.rule_runs (user_id, id desc);
alter table public.rule_runs enable row level security;
create policy "read own rule runs" on public.rule_runs
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.rule_runs to authenticated;

-- From the user's reminder time, on each day a rule matches. A rule that does not repeat speaks once
-- for a due date, up to that date. One that repeats speaks daily until the date is handled, at most
-- 30 days past it. Several rules on one date make one notification a day.
create function private.run_rules()
returns void
language plpgsql
set search_path = ''
as $$
begin
  with matching as (
    select r.id as rule_id, r.user_id, i.id as item_id, o.id as occurrence_id, o.due_date, t.today
    from public.automation_rules r
    join public.profiles p on p.user_id = r.user_id
    cross join lateral (select (now() at time zone p.timezone)::date as today) t
    join public.items i on i.user_id = r.user_id
      and i.ended_at is null and i.archived_at is null and i.paused_at is null
    join public.occurrences o on o.item_id = i.id and o.outcome is null
    where private.send_at(t.today, p.reminder_time, p.timezone) <= now()
      and (r.category is null or i.category = r.category)
      and (r.due_type is null or i.due_type = r.due_type)
      and (r.cost_over is null
        or (i.currency = r.currency and private.price_on(i, o.due_date) > r.cost_over))
      and t.today >= o.due_date - r.days_before
      and t.today <= o.due_date + case when r.repeat_daily then 30 else 0 end
      and (r.repeat_daily or not exists (select 1 from public.rule_runs x
        where x.rule_id = r.id and x.occurrence_id = o.id and x.due_date = o.due_date))
  ), ran as (
    insert into public.rule_runs (rule_id, user_id, item_id, occurrence_id, due_date, run_on)
      select m.rule_id, m.user_id, m.item_id, m.occurrence_id, m.due_date, m.today from matching m
    on conflict do nothing
    returning user_id, item_id, occurrence_id, run_on
  )
  insert into public.notifications (user_id, item_id, occurrence_id, kind, key)
    select distinct ran.user_id, ran.item_id, ran.occurrence_id, 'reminder',
      'rule:' || ran.occurrence_id::text || ':' || ran.run_on::text
    from ran
  on conflict (key) do nothing;

  delete from public.rule_runs x where x.ran_at < now() - interval '12 months';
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

  perform private.run_rules();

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

create function public.save_rule(p_id uuid, p_days_before integer, p_repeat_daily boolean,
  p_category text default null, p_due_type text default null, p_cost_over numeric default null,
  p_currency text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if not exists (select 1 from public.automation_rules r where r.id = p_id and r.user_id = owner)
    and (select count(*) from public.automation_rules r where r.user_id = owner) >= 20 then
    raise exception 'more than 20 rules' using errcode = 'RN013';
  end if;
  insert into public.automation_rules as r
    (id, user_id, category, due_type, cost_over, currency, days_before, repeat_daily)
  values (p_id, owner, p_category, p_due_type, p_cost_over, p_currency, p_days_before,
    coalesce(p_repeat_daily, false))
  on conflict (id) do update set category = excluded.category, due_type = excluded.due_type,
    cost_over = excluded.cost_over, currency = excluded.currency,
    days_before = excluded.days_before, repeat_daily = excluded.repeat_daily
    where r.user_id = owner;
  -- The id belongs to somebody else.
  if not found then
    raise exception 'no such rule' using errcode = 'P0002';
  end if;
end;
$$;

create function public.delete_rule(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.automation_rules r where r.id = p_id and r.user_id = owner;
  if not found then
    raise exception 'no such rule' using errcode = 'P0002';
  end if;
end;
$$;

-- Checklists ------------------------------------------------------------------------------------

create table public.checklist_steps (
  id uuid primary key,
  item_id uuid not null,
  user_id uuid not null,
  name text not null check (char_length(name) between 1 and 120),
  -- The steps are listed in the order they were added.
  position bigint generated always as identity,
  unique (id, user_id),
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade
);
create index steps_of_item on public.checklist_steps (item_id, position);
alter table public.checklist_steps enable row level security;
create policy "read own steps" on public.checklist_steps
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.checklist_steps to authenticated;

create table public.checklist_ticks (
  step_id uuid not null,
  occurrence_id uuid not null,
  user_id uuid not null,
  ticked_at timestamptz not null default now(),
  primary key (step_id, occurrence_id),
  foreign key (step_id, user_id) references public.checklist_steps (id, user_id) on delete cascade,
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete cascade
);
create index ticks_of_occurrence on public.checklist_ticks (occurrence_id);
alter table public.checklist_ticks enable row level security;
create policy "read own ticks" on public.checklist_ticks
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.checklist_ticks to authenticated;

create function public.save_step(p_id uuid, p_item_id uuid, p_name text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if not exists (select 1 from public.items i where i.id = p_item_id and i.user_id = owner) then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.checklist_steps s where s.id = p_id and s.user_id = owner)
    and (select count(*) from public.checklist_steps s where s.item_id = p_item_id) >= 20 then
    raise exception 'more than 20 steps' using errcode = 'RN014';
  end if;
  insert into public.checklist_steps as s (id, item_id, user_id, name)
  values (p_id, p_item_id, owner, btrim(p_name, E' \t\r\n'))
  on conflict (id) do update set name = excluded.name
    where s.user_id = owner and s.item_id = p_item_id;
  if not found then
    raise exception 'no such step' using errcode = 'P0002';
  end if;
end;
$$;

create function public.delete_step(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.checklist_steps s where s.id = p_id and s.user_id = owner;
  if not found then
    raise exception 'no such step' using errcode = 'P0002';
  end if;
end;
$$;

-- Ticks or unticks a step for one due date of its item.
create function public.tick_step(p_step_id uuid, p_occurrence_id uuid, p_done boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if p_done is null or not exists (select 1 from public.checklist_steps s
      join public.occurrences o on o.item_id = s.item_id
      where s.id = p_step_id and s.user_id = owner and o.id = p_occurrence_id) then
    raise exception 'no such step' using errcode = 'P0002';
  end if;
  if p_done then
    insert into public.checklist_ticks (step_id, occurrence_id, user_id)
      values (p_step_id, p_occurrence_id, owner)
      on conflict do nothing;
  else
    delete from public.checklist_ticks t
      where t.step_id = p_step_id and t.occurrence_id = p_occurrence_id;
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
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;

grant execute on function
  public.save_rule(uuid, integer, boolean, text, text, numeric, text),
  public.delete_rule(uuid),
  public.save_step(uuid, uuid, text),
  public.delete_step(uuid),
  public.tick_step(uuid, uuid, boolean)
to authenticated;
