-- Review findings 1 and 2 of #2122 (ticket #2123). The default Organisation name made from a person's name (see
-- 20270510100000_organisation_default_name.sql) now (1) falls back to "Your Organisation" when the name holds a control or
-- format character (Unicode Cc, Cf: bidi overrides, zero-width marks), which sign-in providers do not filter and which would
-- show misleading text in the switcher, and (2) is not made from a name that is only the local part of the person's email address
-- (what sign-in stores when the provider gives no display name) or the placeholder "New person". When a person is erased, an
-- Organisation still carrying the name made from theirs is renamed "Your Organisation". The same rule is in
-- packages/core/src/organisations.ts (defaultOrganisationName).
create or replace function organisation_default_name(p_name text, p_email text) returns text
language sql immutable as $$
  select case
    when btrim(coalesce(p_name, '')) = '' then 'Your Organisation'
    when p_name ~ '[\u0001-\u001f\u007f-\u009f­؀-؅؜۝܏᠎​-‏‪-‮⁠-⁯﻿￹-￻]' then 'Your Organisation'
    when lower(btrim(p_name)) = 'new person' then 'Your Organisation'
    when p_email is not null and lower(btrim(p_name)) = lower(split_part(p_email, '@', 1)) then 'Your Organisation'
    else left(btrim(p_name), 60) || '''s Organisation'
  end $$;

create or replace function organisation_first_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare org uuid;
begin
  if new.role = 'owner' and installation_hosted() then
    update organisations o set created_for_workspace_id = null,
      name = coalesce((select organisation_default_name(p.name, p.email) from profiles p where p.id = new.user_id), 'Your Organisation')
      where o.created_for_workspace_id = new.workspace_id and not o.implicit
      returning o.id into org;
    if org is not null and not exists (select 1 from organisation_admins a where a.organisation_id = org) then
      insert into organisation_admins (organisation_id, person_id) values (org, new.user_id) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;

-- Erasure (spec 0071) blanks the profile in one update that sets erased_at; the person's name must not stay in an Organisation name.
create or replace function organisation_forget_erased_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.erased_at is null and new.erased_at is not null and btrim(coalesce(old.name, '')) <> '' then
    update organisations set name = 'Your Organisation'
      where not implicit and name in (left(btrim(old.name), 60) || '''s Organisation', organisation_default_name(old.name, old.email));
  end if;
  return new;
end $$;
revoke execute on function organisation_forget_erased_name() from public, anon, authenticated;

create trigger profiles_forget_erased_organisation_name after update of erased_at on profiles
  for each row execute function organisation_forget_erased_name();
