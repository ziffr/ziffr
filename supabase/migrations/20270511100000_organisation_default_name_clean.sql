-- Review findings 1 and 2 of #2122 (ticket #2123). The default Organisation name made from a person's name (see
-- 20270510100000_organisation_default_name.sql) now (1) falls back to "Your Organisation" when the name holds a control or
-- format character (Unicode Cc, Cf: bidi overrides, zero-width marks), which sign-in providers do not filter and which would
-- show misleading text in the switcher, and (2) is not made from a name that is only the local part of the person's email address
-- (what sign-in stores when the provider gives no display name) or the placeholder "New person". When a person is erased (or leaves as its Admin), an
-- Organisation they administered that still carries the name made from theirs is renamed "Your Organisation". The same rule is in
-- packages/core/src/organisations.ts (defaultOrganisationName).
create or replace function organisation_default_name(p_name text, p_email text) returns text
language sql immutable as $$
  select case
    when btrim(coalesce(p_name, '')) = '' then 'Your Organisation'
    when p_name ~ '[\u0001-\u001f\u007f-\u009f\u00ad\u0600-\u0605\u061c\u06dd\u070f\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]' then 'Your Organisation'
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

-- Erasure (spec 0071) removes the person's organisation_admins rows (erase_person_rows) before it blanks the profile, so the
-- moment to act is the removal of that row, while the profile still has the name. Only the Organisation the removed Admin
-- administered, and only while it still carries the name made from theirs, becomes "Your Organisation": another person with the
-- same name, or an Organisation an Admin renamed, is left alone. An Admin who leaves has their name taken out the same way.
create or replace function organisation_forget_admin_name() returns trigger
language plpgsql security definer set search_path = public as $$
declare p profiles%rowtype;
begin
  select * into p from profiles where id = old.person_id;
  if found and btrim(coalesce(p.name, '')) <> '' then
    update organisations set name = 'Your Organisation'
      where id = old.organisation_id and not implicit
        and name in (left(btrim(p.name), 60) || '''s Organisation', organisation_default_name(p.name, p.email));
  end if;
  return old;
end $$;
revoke execute on function organisation_forget_admin_name() from public, anon, authenticated;

create trigger organisation_admins_forget_name before delete on organisation_admins
  for each row execute function organisation_forget_admin_name();
