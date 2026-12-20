-- Marksmen HQ: sign in with an access code instead of an account.
--
-- Each code grants one role (and, for leaders and members, one group). After the code,
-- the person types their name; the server finds or creates a profile for that name
-- under that code, so progress, credit and the audit trail still name a real person.
-- Behind the scenes every person is still a Supabase auth user, so every RLS rule in
-- the earlier migrations applies unchanged. Nobody ever sees an email or password.

create table public.access_codes (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  role public.app_role not null,
  group_id uuid references public.groups (id) on delete cascade,
  code text not null,
  active boolean not null default true,
  rotated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint code_format check (code ~ '^[A-Z0-9]{6,20}$'),
  constraint code_group check (
    (role = 'tech' and group_id is null)
    or (role in ('leader', 'member') and group_id is not null)
    or role = 'admin'
  )
);
create unique index access_codes_code_key on public.access_codes (code);
create unique index access_codes_role_group_key
  on public.access_codes (role, coalesce(group_id, '00000000-0000-0000-0000-000000000000'::uuid));
create trigger touch_access_codes before update on public.access_codes
for each row execute function public.touch_updated_at();

alter table public.profiles add column access_code_id uuid references public.access_codes (id) on delete set null;
create index profiles_access_code_idx on public.profiles (access_code_id);

-- Failed and successful attempts, for rate limiting. Holds a hash of the IP, never the IP.
create table public.code_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  ok boolean not null,
  "at" timestamptz not null default now()
);
create index code_attempts_ip_at on public.code_attempts (ip_hash, "at");

alter table public.access_codes enable row level security;
alter table public.code_attempts enable row level security;
revoke all on public.access_codes, public.code_attempts from anon, authenticated;

-- Admins see every code; the technical admin sees every code except the admin code.
create policy access_codes_select on public.access_codes for select to authenticated
  using (public.is_admin() or (public.is_tech() and role <> 'admin'));
grant select on public.access_codes to authenticated;
-- No direct writes: codes change only through the functions below.

-- ------------------------------------------------------------------ helpers
create or replace function public.normalize_code(p text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function public.random_code(len int default 8) returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O/1/I
  bytes bytea := extensions.gen_random_bytes(len);
  out text := '';
begin
  for i in 0 .. len - 1 loop
    out := out || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return out;
end $$;

/** May the caller manage this code? Service role (no auth.uid()), admins, or tech for non-admin codes. */
create or replace function public.can_manage_code(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is null
      or public.is_admin()
      or (public.is_tech() and (select c.role from public.access_codes c where c.id = p_id) <> 'admin')
$$;

/** Ends the sessions of everyone who entered with this code (best effort; the app also checks). */
create or replace function public.end_code_sessions(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions s
   using public.profiles p
   where p.access_code_id = p_id and s.user_id = p.user_id;
exception when others then
  raise notice 'Could not end sessions for code %: %', p_id, sqlerrm;
end $$;
revoke execute on function public.end_code_sessions(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ management (admin / tech)
/** Sets a new code (random when p_code is empty). Signs out everyone who used the old one. Returns the new code. */
create or replace function public.set_access_code(p_id uuid, p_code text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare new_code text := public.normalize_code(p_code);
begin
  if not public.can_manage_code(p_id) then
    raise exception 'Only leadership can change this code' using errcode = '42501';
  end if;
  if new_code = '' then
    loop
      new_code := public.random_code(8);
      exit when not exists (select 1 from public.access_codes where code = new_code);
    end loop;
  elsif char_length(new_code) < 6 or char_length(new_code) > 20 then
    raise exception 'A code needs 6 to 20 letters or numbers' using errcode = '22023';
  elsif exists (select 1 from public.access_codes where code = new_code and id <> p_id) then
    raise exception 'That code is already used for another role' using errcode = '23505';
  end if;
  update public.access_codes set code = new_code, rotated_at = now() where id = p_id;
  if not found then raise exception 'Code not found' using errcode = 'P0002'; end if;
  perform public.end_code_sessions(p_id);
  return new_code;
end $$;

create or replace function public.set_access_code_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_code(p_id) then
    raise exception 'Only leadership can change this code' using errcode = '42501';
  end if;
  update public.access_codes set active = p_active, rotated_at = case when p_active then rotated_at else now() end
   where id = p_id;
  if not found then raise exception 'Code not found' using errcode = 'P0002'; end if;
  if not p_active then perform public.end_code_sessions(p_id); end if;
end $$;

/**
 * Creates any missing codes: Admin, Technical Admin, and a Leader + Member code for every
 * active group (the leadership group gets the Admin code instead). Random codes.
 * Returns the number created.
 */
create or replace function public.ensure_access_codes()
returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; g record; lead uuid;
begin
  if not (auth.uid() is null or public.is_admin() or public.is_tech()) then
    raise exception 'Only leadership can create codes' using errcode = '42501';
  end if;
  select id into lead from public.groups where is_leadership and active order by sort_order limit 1;
  if not exists (select 1 from public.access_codes where role = 'admin') then
    insert into public.access_codes (label, role, group_id, code) values ('Admin', 'admin', lead, public.random_code(8));
    n := n + 1;
  end if;
  if not exists (select 1 from public.access_codes where role = 'tech') then
    insert into public.access_codes (label, role, code) values ('Technical Admin', 'tech', public.random_code(8));
    n := n + 1;
  end if;
  for g in select * from public.groups where active and not is_leadership order by sort_order loop
    if not exists (select 1 from public.access_codes where role = 'leader' and group_id = g.id) then
      insert into public.access_codes (label, role, group_id, code) values (g.short_name || ' Leader', 'leader', g.id, public.random_code(8));
      n := n + 1;
    end if;
    if not exists (select 1 from public.access_codes where role = 'member' and group_id = g.id) then
      insert into public.access_codes (label, role, group_id, code) values (g.short_name || ' Member', 'member', g.id, public.random_code(8));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------------ sign-in (server only)
/**
 * Checks a code, with rate limiting: at most 10 failed tries per device address in 15 minutes,
 * and 300 failed tries ministry-wide in 15 minutes. Returns the matching code or nothing.
 */
create or replace function public.redeem_access_code(p_code text, p_ip_hash text)
returns table (id uuid, label text, role public.app_role, group_id uuid)
language plpgsql security definer set search_path = '' as $$
declare c public.access_codes; hit boolean;
begin
  delete from public.code_attempts where "at" < now() - interval '1 day';
  if (select count(*) from public.code_attempts a where a.ip_hash = p_ip_hash and not a.ok and a."at" > now() - interval '15 minutes') >= 10
     or (select count(*) from public.code_attempts a where not a.ok and a."at" > now() - interval '15 minutes') >= 300 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select * into c from public.access_codes ac where ac.code = public.normalize_code(p_code) and ac.active;
  hit := found; -- capture before the insert below resets FOUND
  insert into public.code_attempts (ip_hash, ok) values (p_ip_hash, hit);
  if hit then
    return query select c.id, c.label, c.role, c.group_id;
  end if;
end $$;

/**
 * Finds or creates the person who entered `p_name` with code `p_code`, and returns their
 * auth user id and login email. Names match case-insensitively. New people get the code's
 * role and group.
 */
create or replace function public.code_identity(p_code uuid, p_name text)
returns table (user_id uuid, email text, created boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c public.access_codes;
  nm text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  p public.profiles;
  uid uuid;
  mail text;
begin
  select * into c from public.access_codes where id = p_code and active;
  if not found then raise exception 'Code not found' using errcode = 'P0002'; end if;
  if char_length(nm) < 2 or char_length(nm) > 60 then
    raise exception 'Enter your name (2 to 60 characters)' using errcode = '22023';
  end if;

  select * into p from public.profiles pr
   where pr.access_code_id = c.id and lower(pr.full_name) = lower(nm) and pr.user_id is not null
   order by pr.created_at limit 1;
  if found then
    if not p.active then raise exception 'inactive' using errcode = 'P0001'; end if;
    return query select p.user_id, (select u.email from auth.users u where u.id = p.user_id)::text, false;
    return;
  end if;

  -- New person: an auth user they never see (no password they know, no real email).
  uid := gen_random_uuid();
  mail := 'person-' || replace(uid::text, '-', '') || '@code.marksmen.local';
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
    extensions.crypt(encode(extensions.gen_random_bytes(32), 'hex'), extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', nm), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
    'email', now(), now(), now());
  -- handle_new_user() has created the profile; give it the code's role and group.
  update public.profiles pr set full_name = nm, role = c.role, access_code_id = c.id, email = null where pr.user_id = uid;
  if c.group_id is not null then
    insert into public.group_memberships (profile_id, group_id, is_leader)
    select pr.id, c.group_id, c.role in ('leader', 'admin') from public.profiles pr where pr.user_id = uid
    on conflict do nothing;
  end if;
  return query select uid, mail, true;
end $$;

/** For the signed-in person: is the code they entered with still valid for this session? */
create or replace function public.my_code_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.access_code_id is null then true
      else exists (
        select 1 from public.access_codes c join auth.users u on u.id = p.user_id
        where c.id = p.access_code_id and c.active and coalesce(u.last_sign_in_at, 'epoch') >= c.rotated_at
      )
    end
    from public.profiles p where p.user_id = auth.uid()
  ), false)
$$;

revoke execute on function public.redeem_access_code(text, text), public.code_identity(uuid, text)
  from public, anon, authenticated;
grant execute on function public.redeem_access_code(text, text), public.code_identity(uuid, text) to service_role;
revoke execute on function public.set_access_code(uuid, text), public.set_access_code_active(uuid, boolean),
  public.ensure_access_codes(), public.my_code_ok() from public, anon;
grant execute on function public.set_access_code(uuid, text), public.set_access_code_active(uuid, boolean),
  public.ensure_access_codes(), public.my_code_ok() to authenticated, service_role;

-- Members must not be able to move themselves to another code.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if; -- service role / migrations
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot change' using errcode = '42501';
  end if;
  if new.access_code_id is distinct from old.access_code_id and not public.is_admin() then
    raise exception 'Only leadership can change which code a person uses' using errcode = '42501';
  end if;
  if (new.role, new.active, new.is_sample) is distinct from (old.role, old.active, old.is_sample) then
    if public.is_admin() then
      if old.user_id = auth.uid() and new.role <> 'admin' then
        raise exception 'Admins cannot remove their own admin role' using errcode = '42501';
      end if;
    elsif public.is_tech() then
      if old.user_id = auth.uid() or old.role = 'admin' or new.role = 'admin' then
        raise exception 'Technical admins cannot grant/revoke admin or change their own role' using errcode = '42501';
      end if;
    else
      raise exception 'Only administrators can change roles' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger audit_access_codes after insert or update or delete on public.access_codes
for each row execute function public.audit_row();
