-- The last Organisation Admin is not erased while the Organisation still needs one (spec 0086 decision 12, spec 0071;
-- GLOSSARY: Organisation Admin). "Needs one" is: it has a Workspace that stays without this person. A Practice Workspace
-- does not count (it goes with its person), nor one this person alone owns (it is handed over or deleted first), nor the
-- self-hosted Installation's one implicit Organisation, which has no Admin screens.

create function organisations_left_without_admin(p_person text) returns table (organisation_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select o.id, o.name from organisation_admins a join organisations o on o.id = a.organisation_id
  where a.person_id = p_person and not o.implicit
    and not exists (select 1 from organisation_admins b where b.organisation_id = o.id and b.person_id <> p_person and not person_blocked(b.person_id))
    and exists (select 1 from workspaces w where w.organisation_id = o.id and w.practice_for is null
      and not (
        exists (select 1 from memberships m where m.workspace_id = w.id and m.user_id = p_person and m.role = 'owner')
        and not exists (select 1 from memberships m where m.workspace_id = w.id and m.user_id <> p_person and m.role = 'owner')
      ))
  order by o.name, o.id
$$;
revoke execute on function organisations_left_without_admin(text) from public, anon, authenticated;
grant execute on function organisations_left_without_admin(text) to service_role;

-- erase_person keeps its body under a new name and gets the check in front, so every erasure (erase_new_account too)
-- passes it. A later change to the erasure replaces erase_person_now, never erase_person.
alter function erase_person(text, text, text, text, text[], jsonb) rename to erase_person_now;

create function erase_person(p_person text, p_address text, p_mailbox text, p_sign_in_key text,
  p_server_admins text[], p_found jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  -- The Organisations are locked first, the lock leaving as Admin and adding a Workspace also need: of two last Admins
  -- deleted at once, the second waits and then sees that it is the last.
  perform 1 from organisations o where o.id in (select a.organisation_id from organisation_admins a where a.person_id = p_person)
    order by o.id for update;
  if exists (select 1 from organisations_left_without_admin(p_person)) then
    return jsonb_build_object('outcome', 'last_organisation_admin');
  end if;
  return erase_person_now(p_person, p_address, p_mailbox, p_sign_in_key, p_server_admins, p_found);
end $$;
revoke execute on function erase_person(text, text, text, text, text[], jsonb) from public, anon, authenticated;
grant execute on function erase_person(text, text, text, text, text[], jsonb) to service_role;

-- Replaces the function of 20261225232000: a sole Organisation Admin whose Organisation still has Workspaces stays too.
create or replace function delete_lone_person(p_person text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_auth uuid;
begin
  -- The same Organisation locks, in the same order, as erase_person: two Admins cannot both go at once.
  perform 1 from organisations o where o.id in (select a.organisation_id from organisation_admins a where a.person_id = p_person) order by o.id for update;
  delete from profiles p where p.id = p_person
    and not exists (select 1 from memberships m where m.user_id = p_person)
    and not exists (select 1 from installation_admins a where a.person_id = p_person)
    and not exists (select 1 from organisations_left_without_admin(p_person))
  returning p.auth_user_id into v_auth;
  return v_auth;
end $$;

-- A blocked co-Admin cannot act, so does not count as the other Admin when one steps down.
create or replace function organisation_admin_leave(p_organisation uuid, p_person text) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from organisations where id = p_organisation for update;
  if not exists (select 1 from organisation_admins where organisation_id = p_organisation and person_id = p_person) then return 'not_admin'; end if;
  if not exists (select 1 from organisation_admins a where a.organisation_id = p_organisation and a.person_id <> p_person and not person_blocked(a.person_id)) then return 'last'; end if;
  delete from organisation_admins where organisation_id = p_organisation and person_id = p_person;
  return 'left';
end $$;
revoke all on function organisation_admin_leave(uuid, text) from public, anon, authenticated;
grant execute on function organisation_admin_leave(uuid, text) to service_role;

-- The job records why it did not delete an account.
alter table account_deletions drop constraint account_deletions_refused_check;
alter table account_deletions add constraint account_deletions_refused_check
  check (refused in ('owns_workspace', 'only_admin', 'organisation_admin', 'failed'));
