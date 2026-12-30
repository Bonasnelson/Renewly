-- Release 2.0, package G: files attached to items (docs/specs/2026-12-30-attachments.md).
-- Adds a private bucket, two tables, their functions, three storage rules and two daily jobs; no
-- existing row changes. Going back: remove the files through the Storage API, unschedule the two
-- jobs, drop the three storage rules, the functions and the two tables (the trigger goes with its
-- table), restore export_data and
-- call_sender from the migrations before, then delete the bucket.
-- The daily sweep removes every file that has no row: never restore stored files into a project
-- before its rows are back.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 4194304, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table public.documents (
  -- The file is stored as <user id>/<id>: the typed name is only a label.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  type text not null check (type in ('application/pdf', 'image/jpeg', 'image/png')),
  size integer not null check (size between 1 and 4194304),
  created_at timestamptz not null default now(),
  stored_at timestamptz
);
create index documents_of_user on public.documents (user_id);
create index documents_of_item on public.documents (item_id);
alter table public.documents enable row level security;
create policy "read own documents" on public.documents
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.documents to authenticated;

-- No reference to the file: the history outlives it.
create table public.document_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid not null,
  name text not null,
  action text not null check (action in ('added', 'downloaded', 'deleted')),
  at timestamptz not null default now()
);
create index document_events_of_user on public.document_events (user_id, id desc);
alter table public.document_events enable row level security;
create policy "read own document events" on public.document_events
  for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.document_events to authenticated;

-- Stored files. In the first rule "name" alone would mean the document's name.
create policy "upload own reserved document" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and exists (
    select 1 from public.documents d
    where d.user_id = (select auth.uid()) and d.stored_at is null
      and objects.name = d.user_id::text || '/' || d.id::text));
create policy "read own documents" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own documents" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- What the files take, by their real size.
create function private.stored_bytes()
returns bigint
language sql stable
set search_path = ''
as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint
  from storage.objects o where o.bucket_id = 'documents'
$$;

create function public.storage_full()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.stored_bytes() >= 734003200
$$;

-- "caller", not "owner", where storage.objects is read: that table has an "owner" column.
create function public.reserve_document(p_item_id uuid, p_name text, p_type text, p_size integer)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := private.begin_change();
  made uuid;
  waiting bigint;
begin
  if not exists (select 1 from public.items i where i.id = p_item_id and i.user_id = caller) then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  if p_name is null or btrim(p_name) = '' or char_length(p_name) > 120
    or p_type is null or p_type not in ('application/pdf', 'image/jpeg', 'image/png')
    or p_size is null or p_size not between 1 and 4194304 then
    raise exception 'not a file that can be attached' using errcode = '22023';
  end if;
  -- A file that lost its row takes a place until the sweep: deleting rows, or their item, would
  -- otherwise let one account fill the storage.
  if (select count(*) from public.documents d where d.user_id = caller)
    + (select count(*) from storage.objects o
      where o.bucket_id = 'documents' and o.name like caller::text || '/%'
        and not exists (select 1 from public.documents d
          where o.name = d.user_id::text || '/' || d.id::text)) >= 10 then
    raise exception 'already 10 files' using errcode = 'RN015';
  end if;
  -- Places reserved and not yet filled count too.
  select coalesce(sum(d.size), 0) into waiting from public.documents d
  where not exists (select 1 from storage.objects o
    where o.bucket_id = 'documents' and o.name = d.user_id::text || '/' || d.id::text)
    and d.stored_at is null;
  if private.stored_bytes() + waiting + p_size > 734003200 then
    raise exception 'storage is full' using errcode = 'RN016';
  end if;
  insert into public.documents (user_id, item_id, name, type, size)
  values (caller, p_item_id, p_name, p_type, p_size)
  returning id into made;
  return made;
end;
$$;

create function public.document_stored(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := private.begin_change();
  label text;
begin
  -- The size is the file's own: a caller of the storage address could reserve less than they send.
  update public.documents d
  set stored_at = now(), size = coalesce((o.metadata ->> 'size')::integer, d.size)
  from storage.objects o
  where d.id = p_id and d.user_id = caller and d.stored_at is null
    and o.bucket_id = 'documents' and o.name = d.user_id::text || '/' || d.id::text
  returning d.name into label;
  if not found then
    raise exception 'no such file' using errcode = 'P0002';
  end if;
  insert into public.document_events (user_id, document_id, name, action)
  values (caller, p_id, label, 'added');
end;
$$;

create function public.delete_document(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
begin
  delete from public.documents d where d.id = p_id and d.user_id = owner;
  if not found then
    raise exception 'no such file' using errcode = 'P0002';
  end if;
end;
$$;

-- The one place that writes 'deleted', as rows also go with their item. When the account goes, its
-- user row is already gone as the cascade runs, and nothing is written.
create function private.log_document_deleted()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.stored_at is not null and exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into public.document_events (user_id, document_id, name, action)
    values (old.user_id, old.id, old.name, 'deleted');
  end if;
  return old;
end;
$$;
create trigger documents_log_deleted after delete on public.documents
  for each row execute function private.log_document_deleted();

create function public.note_document_download(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  owner uuid := private.begin_change();
  label text;
begin
  select d.name into label from public.documents d
  where d.id = p_id and d.user_id = owner and d.stored_at is not null;
  if not found then
    raise exception 'no such file' using errcode = 'P0002';
  end if;
  insert into public.document_events (user_id, document_id, name, action)
  values (owner, p_id, label, 'downloaded');
end;
$$;

-- For the daily sweep, which removes what is returned through the Storage API.
create function public.sweep_documents()
returns table (path text)
language plpgsql security definer
set search_path = ''
as $$
begin
  -- An upload never marked stored is given up too: its file then has no row.
  delete from public.documents d
  where d.stored_at is null and d.created_at < now() - interval '1 day';
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'documents' and not exists (select 1 from public.documents d
      where o.name = d.user_id::text || '/' || d.id::text)
    order by o.name limit 500;
end;
$$;

grant execute on function public.reserve_document(uuid, text, text, integer),
  public.document_stored(uuid), public.delete_document(uuid),
  public.note_document_download(uuid) to authenticated;
grant execute on function public.sweep_documents() to service_role;
grant execute on function public.storage_full() to anon, authenticated;

-- The job that wakes send-push, now with what to ask of it.
create function private.call_sender(p_body jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  address text;
  secret text;
begin
  select s.decrypted_secret into address from vault.decrypted_secrets s
    where s.name = 'send_push_url';
  select s.decrypted_secret into secret from vault.decrypted_secrets s
    where s.name = 'send_push_secret';
  if address is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := address,
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-send-push-secret', secret),
    timeout_milliseconds := 5000);
exception when others then
  -- The work stays for the next run; what called this must not be lost with it.
  raise warning 'send-push was not called: %', sqlstate;
end;
$$;

create or replace function private.call_sender()
returns void
language sql
set search_path = ''
as $$
  select private.call_sender('{}'::jsonb)
$$;

select cron.schedule('renewly-sweep-documents', '37 4 * * *',
  $$ select private.call_sender('{"sweep": true}'::jsonb) $$);
select cron.schedule('renewly-forget-document-events', '57 4 * * *',
  $$ delete from public.document_events where at < now() - interval '12 months' $$);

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
    'account_events', (select coalesce(jsonb_agg(to_jsonb(h) - 'user_id' order by h.id), '[]')
      from public.account_events h),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('name', f.name, 'type', f.type,
        'size', f.size, 'item_id', f.item_id, 'created_at', f.created_at) order by f.created_at, f.id), '[]')
      from public.documents f where f.stored_at is not null),
    'document_events', (select coalesce(jsonb_agg(to_jsonb(z) - 'user_id' order by z.id), '[]')
      from public.document_events z),
    'calendar_link_created_at', (select f.created_at from public.feed_links f)
  );
$$;
