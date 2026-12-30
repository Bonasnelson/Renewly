-- Release 1.1, packages C and D: import many rows, and change up to 100 items at once. Each is one
-- transaction (all or nothing) and one change toward the hourly limit. Only adds functions.

-- Each row is what add_item takes, its p_id made by the caller. A row whose id is already there is
-- left alone, so a second press saves nothing more. Returns how many were saved.
create function public.import_items(p_items jsonb)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  entry jsonb;
  saved integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) not between 1 and 500 then
    raise exception '1 to 500 rows' using errcode = '22023';
  end if;
  for entry in select e from jsonb_array_elements(p_items) e loop
    if jsonb_typeof(entry) <> 'object' or entry ->> 'p_id' is null then
      raise exception 'a row has an id' using errcode = '22023';
    end if;
    if not exists (select 1 from public.items i
        where i.id = (entry ->> 'p_id')::uuid and i.user_id = owner) then
      saved := saved + 1;
    end if;
    perform private.create_item(owner, (entry ->> 'p_id')::uuid, entry ->> 'p_name',
      entry ->> 'p_category', entry ->> 'p_due_type', (entry ->> 'p_due_date')::date,
      entry ->> 'p_description', entry ->> 'p_notes', (entry ->> 'p_cost')::numeric,
      entry ->> 'p_currency', entry ->> 'p_recurrence_unit',
      (entry ->> 'p_recurrence_interval')::integer, (entry ->> 'p_auto_renew')::boolean,
      nullif(entry -> 'p_reminders', 'null'::jsonb), null, nullif(entry -> 'p_terms', 'null'::jsonb));
  end loop;
  return saved;
end;
$$;

-- p_items: [{"id": uuid, "version": n}]. p_action and p_value: 'category' with a category,
-- 'reminders' with a list of {"days_before": n}, 'move_dates' with a number of days, 'archive' or
-- 'delete' with nothing. One item that cannot take the change refuses all of it.
create function public.bulk_change(p_action text, p_items jsonb, p_value jsonb default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  target record;
  item public.items;
  days integer;
  changed integer := 0;
begin
  if p_action is null
    or p_action not in ('category', 'reminders', 'move_dates', 'archive', 'delete') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception '1 to 100 items' using errcode = '22023';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_items) e)
    <> jsonb_array_length(p_items) then
    raise exception 'an item once' using errcode = '22023';
  end if;
  if p_action = 'move_dates' then
    days := (p_value #>> '{}')::integer;
    if days is null or days = 0 or days not between -3650 and 3650 then
      raise exception 'days not allowed' using errcode = '22023';
    end if;
  elsif p_action = 'reminders' and (p_value is null or jsonb_typeof(p_value) <> 'array'
      or jsonb_path_exists(p_value, '$[*].date')) then
    raise exception 'reminders are days before' using errcode = '22023';
  end if;

  for target in
    select (e ->> 'id')::uuid as id, (e ->> 'version')::integer as version
    from jsonb_array_elements(p_items) e order by 1
  loop
    item := private.lock_item(owner, target.id, target.version);
    changed := changed + 1;

    if p_action = 'delete' then
      delete from public.items i where i.id = item.id;
      continue;
    elsif p_action = 'category' then
      update public.items i set category = p_value #>> '{}' where i.id = item.id;
      perform private.log_event(item.id, owner, 'edited', '{}');
    elsif p_action = 'reminders' then
      perform private.set_reminders(item.id, p_value);
      perform private.schedule(item.id);
      perform private.log_event(item.id, owner, 'edited', '{}');
    elsif p_action = 'move_dates' then
      perform private.require_active(item);
      perform private.move_due_date(item, (select o.due_date + days from public.occurrences o
        where o.item_id = item.id and o.outcome is null));
      perform private.schedule(item.id);
    else
      if item.archived_at is not null then
        raise exception 'already archived' using errcode = 'RN006';
      end if;
      update public.items i set archived_at = now() where i.id = item.id;
      perform private.schedule(item.id);
      perform private.log_event(item.id, owner, 'archived', '{}');
    end if;
    perform private.bump(item.id);
  end loop;
  return changed;
end;
$$;

grant execute on function
  public.import_items(jsonb),
  public.bulk_change(text, jsonb, jsonb)
to authenticated;
