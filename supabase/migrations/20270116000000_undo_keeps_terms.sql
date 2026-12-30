-- "Correct this" reopens a date. What the renewal, or the job after it, cleared from the item comes
-- back with it: the introductory price, and a cancellation asked but not confirmed.
alter table public.occurrences add column terms_before jsonb;

-- As the date closes, before anything about the item changes. The name sorts before end_trial, which
-- clears the pending cancellation.
create function private.keep_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.outcome is null and new.outcome is not null then
    select case when i.intro_ends is not null or i.cancel_requested_at is not null then
        jsonb_build_object('cost', i.cost, 'intro_ends', i.intro_ends, 'price_after', i.price_after,
          'cancel_requested_at', i.cancel_requested_at) end
      into new.terms_before
      from public.items i where i.id = new.item_id;
  end if;
  return new;
end;
$$;
create trigger close_keeps_terms before update of outcome on public.occurrences
  for each row execute function private.keep_terms();

-- Runs when correct_last_action marks the action corrected, after it has put the item back.
create function private.restore_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  kept jsonb;
begin
  select o.terms_before into kept from public.occurrences o
    where o.id = (new.state_before ->> 'occurrence_id')::uuid;
  if kept is null then
    return null;
  end if;
  -- Only where it was cleared for the user: by a new price typed with the renewal, or by the job
  -- that moved the item to the price after. A price the user has since typed stays.
  update public.items i set cost = (kept ->> 'cost')::numeric,
      intro_ends = (kept ->> 'intro_ends')::date, price_after = (kept ->> 'price_after')::numeric
    where i.id = new.item_id and i.intro_ends is null and kept ->> 'intro_ends' is not null
      and (coalesce((new.state_before ->> 'cost_changed')::boolean, false)
        or i.cost is not distinct from (kept ->> 'price_after')::numeric);
  -- A paused item cannot also be waiting on a cancellation: the pause, chosen since, stays.
  if new.type = 'renewed' then
    update public.items i set cancel_requested_at = (kept ->> 'cancel_requested_at')::timestamptz
      where i.id = new.item_id and i.cancel_requested_at is null and i.paused_at is null;
  end if;
  return null;
end;
$$;
create trigger restore_terms after update of corrected_at on public.item_events
  for each row when (old.corrected_at is null and new.corrected_at is not null)
  execute function private.restore_terms();
