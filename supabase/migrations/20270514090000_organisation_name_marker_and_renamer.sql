-- Organisation names (tickets #2130 and #2123; GLOSSARY: Organisation, Organisation Admin).
--   named_after            whose name the default name "<person>'s Organisation" was made from; null once anybody renames it.
--                          Erasure and leaving read this marker, not the text, so a person who changed their display name
--                          since is still found, and an Admin who chose such a name on purpose is left alone.
--   renamed_by, renamed_at the last rename by an Organisation Admin: read only by the core, for the Organisation's Admins.
-- organisations stays service role only (nothing is granted to anon or authenticated).
-- named_after has no foreign key on purpose: removing a profile cascades to organisation_admins, whose trigger must still
-- find the marker, which an "on delete set null" could have emptied first.
alter table organisations
  add column named_after text,
  add column renamed_by text references profiles(id) on delete set null,
  add column renamed_at timestamptz;

insert into person_references (table_name, column_name, treatment, erasing) values
  -- Emptied by organisation_forget_admin_name when the person's organisation_admins row goes.
  ('organisations', 'named_after', 'erased', 'statement'),
  ('organisations', 'renamed_by', 'erased', 'value')
  on conflict do nothing;

-- Any change of the name, by whatever path (the app, docker/migrate.mjs, an operator), ends its being a default, unless the
-- same statement says whose default the new name is.
create function organisation_name_marker_cleared() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.name is distinct from old.name and new.named_after is not distinct from old.named_after then
    new.named_after := null;
  end if;
  return new;
end $$;
revoke execute on function organisation_name_marker_cleared() from public, anon, authenticated;
create trigger organisation_name_marker_cleared before update of name on organisations
  for each row execute function organisation_name_marker_cleared();

-- The same rule as defaultOrganisationName in packages/core/src/organisations.ts: the same whitespace is trimmed as by
-- JavaScript's trim() (from the name and from the email's local part) before the same control and format characters
-- (Unicode Cc and Cf, the ones above U+FFFF included) are refused. organisation-default-name.test.ts reads both classes here.
create or replace function organisation_default_name(p_name text, p_email text) returns text
language sql immutable as $$
  with trimmed as (
    select
      regexp_replace(coalesce(p_name, ''), '^[\u0009-\u000d    -     　﻿]+|[\u0009-\u000d    -     　﻿]+$', '', 'g') as n,
      regexp_replace(split_part(p_email, '@', 1), '^[\u0009-\u000d    -     　﻿]+|[\u0009-\u000d    -     　﻿]+$', '', 'g') as local
  )
  select case
    when n = '' then 'Your Organisation'
    when n ~ '[\u0001-\u001f\u007f-\u009f­؀-؅؜۝܏࢐-࢑࣢᠎​-‏‪-‮⁠-⁤⁦-⁯﻿￹-￻\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0001\U000e0020-\U000e007f]' then 'Your Organisation'
    when lower(n) = 'new person' then 'Your Organisation'
    when p_email is not null and lower(n) = lower(local) then 'Your Organisation'
    else left(n, 60) || '''s Organisation'
  end
  from trimmed $$;

-- The marker is set with the default name, and only for the person who becomes the Admin, so removing their row finds it.
create or replace function organisation_first_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare org uuid; made text;
begin
  if new.role = 'owner' and installation_hosted() then
    update organisations o set created_for_workspace_id = null
      where o.created_for_workspace_id = new.workspace_id and not o.implicit
      returning o.id into org;
    if org is not null and not exists (select 1 from organisation_admins a where a.organisation_id = org) then
      insert into organisation_admins (organisation_id, person_id) values (org, new.user_id) on conflict do nothing;
      made := coalesce((select organisation_default_name(p.name, p.email) from profiles p where p.id = new.user_id), 'Your Organisation');
      update organisations set name = made, named_after = case when made <> 'Your Organisation' then new.user_id end where id = org;
    end if;
  end if;
  return new;
end $$;

-- Erasure removes the person's organisation_admins rows, and so does leaving: an Organisation still carrying the default name
-- made from theirs becomes "Your Organisation".
create or replace function organisation_forget_admin_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update organisations set name = 'Your Organisation', named_after = null
    where id = old.organisation_id and named_after = old.person_id and not implicit;
  return old;
end $$;

-- Backfill: an Organisation whose name still equals the default made from one of its Admins' current name (the earliest, if
-- several share it). The implicit Organisation is never marked.
update organisations o set named_after = (
  select a.person_id from organisation_admins a join profiles p on p.id = a.person_id
  where a.organisation_id = o.id and btrim(p.name) <> ''
    and o.name in (left(btrim(p.name), 60) || '''s Organisation', organisation_default_name(p.name, p.email))
  order by a.created_at, a.person_id limit 1
) where not o.implicit and o.name <> 'Your Organisation';
