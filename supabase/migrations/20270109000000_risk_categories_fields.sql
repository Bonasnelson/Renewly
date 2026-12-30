-- Release 2.0, packages C and D: a risk level the user sets over the calculated one, the user's own
-- categories and extra fields, and the choice of dashboard cards. Adds columns, tables and functions
-- and writes no existing row. Going back means restoring the earlier functions and view; the new
-- tables and columns can stay unused.

alter table public.items
  -- Empty: the level is worked out from the item.
  add column risk_override text check (risk_override in ('low', 'medium', 'high')),
  add column custom_category_id uuid;

alter table public.profiles
  -- Empty: the usual cards in the usual order. The names are the screens' business.
  add column dashboard_cards text[] check (cardinality(dashboard_cards) <= 12
    and array_to_string(dashboard_cards, ',', '?') ~ '^([a-z_]{1,30}(,[a-z_]{1,30})*)?$');

-- Own categories ------------------------------------------------------------------------------

-- A label over the built-in category, which every item keeps.
create table public.user_categories (
  -- Made by the browser, so that a second press saves one category.
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  -- Names of a colour and an icon among those the screens offer.
  colour text not null check (colour ~ '^[a-z0-9-]{1,30}$'),
  icon text not null check (icon ~ '^[a-z0-9-]{1,30}$'),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index user_category_names on public.user_categories (user_id, lower(name));
alter table public.user_categories enable row level security;
create policy "read own categories" on public.user_categories
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.user_categories to authenticated;

-- The owner is part of the key, so an item cannot point at another user's category.
alter table public.items add foreign key (custom_category_id, user_id)
  references public.user_categories (id, user_id) on delete set null (custom_category_id);

-- Extra fields ----------------------------------------------------------------------------------

create table public.field_definitions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  -- Fixed once made: the values already typed were checked against it.
  type text not null check (type in ('text', 'number', 'date', 'boolean')),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index field_names on public.field_definitions (user_id, lower(name));
alter table public.field_definitions enable row level security;
create policy "read own fields" on public.field_definitions
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.field_definitions to authenticated;

create table public.field_values (
  item_id uuid not null,
  field_id uuid not null,
  user_id uuid not null,
  value text not null check (char_length(value) between 1 and 200),
  primary key (item_id, field_id),
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  foreign key (field_id, user_id) references public.field_definitions (id, user_id) on delete cascade
);
create index values_of_field on public.field_values (field_id);
alter table public.field_values enable row level security;
create policy "read own values" on public.field_values
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.field_values to authenticated;

-- An empty value removes it.
create function private.set_fields(item uuid, fields jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  entry record;
  owner uuid;
  kind text;
  typed text;
begin
  select i.user_id into owner from public.items i where i.id = item;
  for entry in select f.key, f.value from jsonb_each_text(fields) f loop
    select d.type into kind from public.field_definitions d
      where d.id = entry.key::uuid and d.user_id = owner;
    if kind is null then
      raise exception 'no such field' using errcode = 'P0002';
    end if;
    typed := nullif(btrim(entry.value, E' \t\r\n'), '');
    if typed is null then
      delete from public.field_values v where v.item_id = item and v.field_id = entry.key::uuid;
      continue;
    end if;
    if (kind = 'number' and typed !~ '^-?[0-9]{1,12}(\.[0-9]{1,4})?$')
      or (kind = 'date' and typed !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      or (kind = 'boolean' and typed not in ('true', 'false')) then
      raise exception 'value does not fit the field' using errcode = '22023';
    end if;
    if kind = 'date' then
      -- Refuses a day that does not exist.
      perform typed::date;
    end if;
    insert into public.field_values (item_id, field_id, user_id, value)
      values (item, entry.key::uuid, owner, typed)
      on conflict (item_id, field_id) do update set value = excluded.value;
  end loop;
end;
$$;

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
  if terms ? 'fields' then
    perform private.set_fields(item, terms -> 'fields');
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
      then nullif(btrim(terms ->> 'cancel_url', E' \t\r\n'), '') else i.cancel_url end,
    risk_override = case when terms ? 'risk' then terms ->> 'risk' else i.risk_override end,
    custom_category_id = case when terms ? 'custom_category_id'
      then (terms ->> 'custom_category_id')::uuid else i.custom_category_id end
  where i.id = item;
end;
$$;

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
  i.intro_ends, i.price_after, i.provider, i.cancel_steps, i.cancel_url,
  i.risk_override, i.custom_category_id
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

create function public.save_category(p_id uuid, p_name text, p_colour text, p_icon text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if not exists (select 1 from public.user_categories c where c.id = p_id and c.user_id = owner)
    and (select count(*) from public.user_categories c where c.user_id = owner) >= 20 then
    raise exception 'more than 20 categories' using errcode = 'RN011';
  end if;
  insert into public.user_categories as c (id, user_id, name, colour, icon)
  values (p_id, owner, btrim(p_name, E' \t\r\n'), p_colour, p_icon)
  on conflict (id) do update set name = excluded.name, colour = excluded.colour,
    icon = excluded.icon
    where c.user_id = owner;
  -- The id belongs to somebody else.
  if not found then
    raise exception 'no such category' using errcode = 'P0002';
  end if;
end;
$$;

-- Its items keep their built-in category.
create function public.delete_category(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.user_categories c where c.id = p_id and c.user_id = owner;
  if not found then
    raise exception 'no such category' using errcode = 'P0002';
  end if;
end;
$$;

create function public.save_field(p_id uuid, p_name text, p_type text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  if not exists (select 1 from public.field_definitions d where d.id = p_id and d.user_id = owner)
    and (select count(*) from public.field_definitions d where d.user_id = owner) >= 10 then
    raise exception 'more than 10 extra fields' using errcode = 'RN012';
  end if;
  insert into public.field_definitions as d (id, user_id, name, type)
  values (p_id, owner, btrim(p_name, E' \t\r\n'), p_type)
  on conflict (id) do update set name = excluded.name
    where d.user_id = owner;
  if not found then
    raise exception 'no such field' using errcode = 'P0002';
  end if;
end;
$$;

-- The values typed in it go with it.
create function public.delete_field(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.field_definitions d where d.id = p_id and d.user_id = owner;
  if not found then
    raise exception 'no such field' using errcode = 'P0002';
  end if;
end;
$$;

create function public.save_dashboard_cards(p_cards text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  update public.profiles p set dashboard_cards = p_cards where p.user_id = owner;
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
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;

grant execute on function
  public.save_category(uuid, text, text, text),
  public.delete_category(uuid),
  public.save_field(uuid, text, text),
  public.delete_field(uuid),
  public.save_dashboard_cards(text[])
to authenticated;
