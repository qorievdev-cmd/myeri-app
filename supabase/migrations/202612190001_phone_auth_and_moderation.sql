-- Run in Supabase SQL Editor before installing the new APK.
-- Email is used for sign-in. Existing listings stay in place; legacy users can
-- claim their profile by proving the old password once after confirming email.

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  phone text unique,
  role text not null default 'client' check (role in ('client', 'master', 'admin')),
  full_name text,
  avatar_url text,
  push_token text,
  created_at timestamptz not null default now()
);
alter table public.user_profiles add column if not exists email text;
alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from anon, public;
grant select on public.user_profiles to authenticated;
grant update (full_name, avatar_url, push_token, role) on public.user_profiles to authenticated;

create or replace function public.phone_matches_current_user(candidate_phone text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    (length(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g')) >= 9
      and right(regexp_replace(coalesce(candidate_phone, ''), '\D', '', 'g'), 9)
        = right(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), 9))
    or exists (
      select 1 from public.user_profiles p
      where p.id = auth.uid()
        and length(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g')) >= 9
        and right(regexp_replace(coalesce(candidate_phone, ''), '\D', '', 'g'), 9)
          = right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9)
    )
  )
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_profiles p
    where p.id = auth.uid() and p.role = 'admin')
$$;
revoke all on function public.phone_matches_current_user(text) from public;
revoke all on function public.is_admin() from public;
grant execute on function public.phone_matches_current_user(text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare requested_role text;
begin
  requested_role := coalesce(new.raw_user_meta_data ->> 'role', 'client');
  if requested_role not in ('client', 'master') then requested_role := 'client'; end if;
  insert into public.user_profiles (id, email, phone, role)
  values (new.id, new.email, new.phone, requested_role)
  on conflict (id) do update set
    email = excluded.email,
    phone = coalesce(excluded.phone, public.user_profiles.phone);
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute function public.create_profile_for_auth_user();
create or replace function public.sync_auth_user_email()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.user_profiles set email = new.email where id = new.id;
  return new;
end;
$$;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
for each row when (old.email is distinct from new.email)
execute function public.sync_auth_user_email();
insert into public.user_profiles (id, email, phone, role)
select u.id, u.email, u.phone,
  case when u.raw_user_meta_data ->> 'role' = 'master' then 'master' else 'client' end
from auth.users u on conflict (id) do nothing;

create or replace function public.protect_profile_role()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and current_user not in ('postgres', 'service_role')
     and not public.is_admin() then
    raise exception 'Only an administrator can change account roles';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_user_profile_role on public.user_profiles;
create trigger protect_user_profile_role before update of role on public.user_profiles
for each row execute function public.protect_profile_role();
drop policy if exists user_profiles_read_self_or_admin on public.user_profiles;
drop policy if exists user_profiles_update_self_or_admin on public.user_profiles;
create policy user_profiles_read_self_or_admin on public.user_profiles
for select to authenticated using (id = auth.uid() or public.is_admin());
create policy user_profiles_update_self_or_admin on public.user_profiles
for update to authenticated using (id = auth.uid() or public.is_admin())
with check (id = auth.uid() or public.is_admin());

-- Hide the old plaintext-password table from the mobile app.
-- The claim RPC checks the previous password inside Postgres and clears it after transfer.
alter table public.masters add column if not exists owner_user_id uuid references auth.users(id) on delete set null;
alter table public.messages add column if not exists sender_user_id uuid references auth.users(id) on delete set null;
alter table public.users enable row level security;
revoke all on public.users from anon, authenticated, public;
do $$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'users'
  loop execute format('drop policy %I on public.users', p.policyname); end loop;
end;
$$;

create table if not exists public.legacy_claim_attempts (
  phone_key text primary key check (length(phone_key) = 9),
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.legacy_claim_attempts enable row level security;
revoke all on public.legacy_claim_attempts from anon, authenticated, public;

create or replace function public.claim_legacy_profile_by_password(candidate_phone text, legacy_password text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare old_user record; attempt record; v_phone_key text;
begin
  if auth.uid() is null then raise exception 'Sign in with your confirmed email first'; end if;
  if not exists (
    select 1 from auth.users a
    where a.id = auth.uid() and a.email_confirmed_at is not null
  ) then raise exception 'Confirm your email before connecting an old account'; end if;
  if length(coalesce(legacy_password, '')) < 1 then raise exception 'Enter the previous password'; end if;
  v_phone_key := right(regexp_replace(coalesce(candidate_phone, ''), '\D', '', 'g'), 9);
  if length(v_phone_key) <> 9 then raise exception 'Enter the old 9-digit Tajik phone number'; end if;
  insert into public.legacy_claim_attempts (phone_key)
  values (v_phone_key) on conflict (phone_key) do nothing;
  select a.failed_attempts, a.locked_until into attempt
  from public.legacy_claim_attempts a where a.phone_key = v_phone_key for update;
  if attempt.locked_until is not null and attempt.locked_until > now() then return false; end if;
  select u.phone, u.password, u.role, u.full_name, u.avatar_url, u.push_token
    into old_user from public.users u
    where right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 9) = v_phone_key
      and u.password = legacy_password
    limit 1;
  if not found then
    update public.legacy_claim_attempts set
      failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where legacy_claim_attempts.phone_key = v_phone_key;
    return false;
  end if;
  update public.user_profiles p set
    phone = old_user.phone,
    role = case when p.role = 'admin' then 'admin'
      when old_user.role in ('client', 'master') then old_user.role else p.role end,
    full_name = coalesce(nullif(old_user.full_name, ''), p.full_name),
    avatar_url = coalesce(nullif(old_user.avatar_url, ''), p.avatar_url),
    push_token = coalesce(nullif(old_user.push_token, ''), p.push_token)
  where p.id = auth.uid();
  if not found then return false; end if;

  update public.masters m set owner_user_id = auth.uid()
  where right(regexp_replace(coalesce(m.author_phone, ''), '\D', '', 'g'), 9) = v_phone_key;
  update public.messages msg set sender_user_id = auth.uid()
  where right(regexp_replace(coalesce(msg.sender_phone, ''), '\D', '', 'g'), 9) = v_phone_key;

  -- The verified email account now uses Supabase Auth; erase the old plaintext password.
  update public.users u set password = ''
  where right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 9) = v_phone_key;
  delete from public.legacy_claim_attempts where legacy_claim_attempts.phone_key = v_phone_key;
  return true;
end;
$$;
revoke all on function public.claim_legacy_profile_by_password(text, text) from public, anon;
grant execute on function public.claim_legacy_profile_by_password(text, text) to authenticated;

-- Current listings stay visible; newly created or edited listings require review.
alter table public.masters add column if not exists moderation_status text not null default 'approved';
alter table public.masters add column if not exists moderation_note text;
alter table public.masters add column if not exists moderated_at timestamptz;
alter table public.masters add column if not exists moderated_by uuid references auth.users(id);
alter table public.masters add column if not exists owner_user_id uuid references auth.users(id) on delete set null;
alter table public.masters alter column moderation_status set default 'approved';
do $$
begin
  if not exists (select 1 from pg_constraint
    where conrelid = 'public.masters'::regclass
      and conname = 'masters_moderation_status_check') then
    alter table public.masters add constraint masters_moderation_status_check
      check (moderation_status in ('pending', 'approved', 'rejected'));
  end if;
end;
$$;
alter table public.masters alter column moderation_status set not null;

create or replace function public.protect_master_moderation()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin() then return new; end if;
  new.moderation_status := 'pending';
  new.moderation_note := null;
  new.moderated_at := null;
  new.moderated_by := null;
  return new;
end;
$$;
drop trigger if exists force_master_moderation on public.masters;
create trigger force_master_moderation before insert or update on public.masters
for each row execute function public.protect_master_moderation();

alter table public.masters enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'masters'
  loop execute format('drop policy %I on public.masters', p.policyname); end loop;
end;
$$;
grant select on public.masters to anon, authenticated;
grant insert, update, delete on public.masters to authenticated;
create policy masters_read_approved_or_owned on public.masters
for select to anon, authenticated
using (moderation_status = 'approved'
  or owner_user_id = auth.uid()
  or public.phone_matches_current_user(author_phone) or public.is_admin());
create policy masters_create_owned on public.masters
for insert to authenticated with check (public.is_admin() or (
  owner_user_id = auth.uid()
  and exists (select 1 from public.user_profiles p
    where p.id = auth.uid() and p.role = 'master')));
create policy masters_update_owned_or_admin on public.masters
for update to authenticated using (public.is_admin() or owner_user_id = auth.uid()
  or public.phone_matches_current_user(author_phone))
with check (public.is_admin() or owner_user_id = auth.uid()
  or public.phone_matches_current_user(author_phone));
create policy masters_delete_owned_or_admin on public.masters
for delete to authenticated using (public.is_admin() or owner_user_id = auth.uid()
  or public.phone_matches_current_user(author_phone));

-- Chat content is limited to the sender, listing owner, and administrator.
alter table public.messages enable row level security;
alter table public.messages add column if not exists sender_user_id uuid references auth.users(id) on delete set null;
do $$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'messages'
  loop execute format('drop policy %I on public.messages', p.policyname); end loop;
end;
$$;
grant select, insert, update, delete on public.messages to authenticated;
create policy messages_read_participants on public.messages
for select to authenticated using (public.is_admin()
  or sender_user_id = auth.uid()
  or public.phone_matches_current_user(sender_phone)
  or exists (select 1 from public.masters m
    where m.id::text = messages.master_id::text
      and (m.owner_user_id = auth.uid() or public.phone_matches_current_user(m.author_phone))));
create policy messages_send_as_verified_user on public.messages
for insert to authenticated with check (
  sender_user_id = auth.uid()
  and sender_role = (select p.role from public.user_profiles p where p.id = auth.uid())
);
create policy messages_update_own_or_admin on public.messages
for update to authenticated using (public.is_admin() or sender_user_id = auth.uid()
  or public.phone_matches_current_user(sender_phone))
with check (public.is_admin() or sender_user_id = auth.uid()
  or public.phone_matches_current_user(sender_phone));
create policy messages_delete_own_or_admin on public.messages
for delete to authenticated using (public.is_admin() or sender_user_id = auth.uid()
  or public.phone_matches_current_user(sender_phone));

-- The photos bucket is public for reading listing photos; writes go into the
-- authenticated user's folder so another account cannot overwrite or delete them.
do $$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') ilike '%photos%'
        or coalesce(with_check, '') ilike '%photos%')
  loop execute format('drop policy %I on storage.objects', p.policyname); end loop;
end;
$$;
create policy photos_public_read on storage.objects
for select to anon, authenticated using (bucket_id = 'photos');
create policy photos_insert_own_folder on storage.objects
for insert to authenticated with check (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy photos_update_own_folder on storage.objects
for update to authenticated using (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
) with check (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy photos_delete_own_folder on storage.objects
for delete to authenticated using (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
);

-- After the owner confirms their email and creates their account, grant admin role in SQL Editor:
-- update public.user_profiles set role = 'admin'
-- where lower(email) = lower('OWNER_EMAIL');

