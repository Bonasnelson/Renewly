-- Sign-in: profiles, the address list, the sign-up hook and who may do what.

-- Nothing created from here on is open until a right is granted by name.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
-- Not limited to one schema: PostgreSQL ignores a per-schema revoke of this built-in right.
alter default privileges for role postgres revoke execute on functions from public;

create schema private;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  language text not null default 'en' check (language in ('en', 'fr')),
  timezone text not null default 'America/Toronto',
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  -- Empty until the first save, so the app knows to send the browser's language and timezone.
  saved_at timestamptz
);

-- At launch, switch the hook off in the dashboard: an empty list refuses everyone.
create table public.allowed_emails (
  address text primary key check (address = btrim(address))
);
create unique index allowed_emails_any_case on public.allowed_emails (lower(address));

alter table public.profiles enable row level security;
alter table public.allowed_emails enable row level security;

revoke all on table public.profiles, public.allowed_emails from anon, authenticated, service_role;

grant select on table public.profiles to authenticated;
create policy "own profile" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

grant usage on schema public to supabase_auth_admin;
grant select on table public.allowed_emails to supabase_auth_admin;
create policy "auth server reads the list" on public.allowed_emails
  for select to supabase_auth_admin
  using (true);

create function private.is_timezone(name text)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names z where z.name = is_timezone.name)
$$;

-- Before User Created hook. Runs as supabase_auth_admin, so no security definer.
create function public.refuse_unlisted_email(event jsonb)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.allowed_emails a
    where lower(a.address) = lower(event -> 'user' ->> 'email')
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'not_listed'));
end;
$$;
grant execute on function public.refuse_unlisted_email(jsonb) to supabase_auth_admin;

-- The metadata can be written by the user, so each value is checked before use.
create function private.create_profile()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  zone text := new.raw_user_meta_data ->> 'timezone';
begin
  insert into public.profiles (user_id, language, timezone)
  values (
    new.id,
    case when new.raw_user_meta_data ->> 'language' = 'fr' then 'fr' else 'en' end,
    case when private.is_timezone(zone) then zone else 'America/Toronto' end
  );
  return new;
end;
$$;

create trigger create_profile
  after insert on auth.users
  for each row execute function private.create_profile();

-- Accounts made before this migration (the first live sign-in test) get a profile too.
insert into public.profiles (user_id) select id from auth.users;

create function public.save_profile(language text, timezone text, theme text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not private.is_timezone(save_profile.timezone) then
    raise exception 'unknown timezone' using errcode = '22023';
  end if;

  update public.profiles p
  set language = save_profile.language,
      timezone = save_profile.timezone,
      theme = save_profile.theme,
      saved_at = now()
  where p.user_id = (select auth.uid());

  if not found then
    raise exception 'no profile' using errcode = 'P0002';
  end if;
end;
$$;
grant execute on function public.save_profile(text, text, text) to authenticated;
