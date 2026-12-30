-- Two faults in the reminder times. To go back: drop the two triggers and private.free_moved_reminders(),
-- and run private.schedule from 20270105000000 again. No row is changed when this is applied.

-- A reminder moved "this one only" keeps its rule, so that the rule does not add it again. That holds
-- for one date: with another due date or other notice days the rule must make its reminder again.
create function private.free_moved_reminders()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'occurrences' then
    update public.reminders r set rule_id = null
      where r.occurrence_id = new.id and r.source <> 'rule';
  else
    update public.reminders r set rule_id = null
      from public.occurrences o
      where o.id = r.occurrence_id and o.item_id = new.id and o.outcome is null and r.source <> 'rule';
  end if;
  return new;
end;
$$;
create trigger free_moved_reminders after update of due_date on public.occurrences
  for each row when (old.due_date is distinct from new.due_date)
  execute function private.free_moved_reminders();
create trigger free_moved_reminders after update of notice_days on public.items
  for each row when (old.notice_days is distinct from new.notice_days)
  execute function private.free_moved_reminders();

-- As before, except that a reminder already sent for a date is not made again.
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
          and (m.source <> 'rule' or m.status = 'pending' or (m.status in ('sent', 'skipped')
            and m.remind_on = open_date.due_date - coalesce(the_item.notice_days, 0) - r.days_before)));

  update public.reminders r set status = 'pending'
    where r.occurrence_id = open_date.id and r.source <> 'rule' and r.status = 'stopped'
      and r.send_at > now() and not (the_item.auto_renew and r.remind_on > open_date.due_date);

  -- A self-renewing item moves on the next day, so a later reminder would be too late.
  update public.reminders r set status = 'stopped'
    where r.occurrence_id = open_date.id and r.source <> 'rule' and r.status = 'pending'
      and the_item.auto_renew and r.remind_on > open_date.due_date;
end;
$$;
