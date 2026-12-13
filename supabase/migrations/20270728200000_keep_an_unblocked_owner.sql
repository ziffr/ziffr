-- Every Workspace keeps an Owner who is not blocked (GLOSSARY: Organisation Block, Workspace Role). The Organisation Block refuses to
-- block the last unblocked Owner under the Organisation's lock ('organisation_block:<org>'); a role change or removal of an Owner
-- took only the Workspace's own lock, so an Owner demoted at the same moment as the other Owner was blocked could leave none. The
-- same trigger now takes the Organisation's lock first (same name, so the two steps run one after the other) and counts only the
-- other Owners who are not blocked there. A Workspace outside any Organisation has nobody blocked, so nothing changes for it.
create or replace function keep_an_owner() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org uuid;
begin
  if old.role <> 'owner' or (tg_op = 'UPDATE' and new.role = 'owner') then
    return coalesce(new, old);
  end if;
  select organisation_id into org from workspaces where id = old.workspace_id;
  if not found then
    return coalesce(new, old);
  end if;
  if org is not null then
    perform pg_advisory_xact_lock(hashtext('organisation_block:' || org::text));
  end if;
  perform pg_advisory_xact_lock(hashtext('owners:' || old.workspace_id::text));
  if not exists (
    select 1 from memberships m
    where m.workspace_id = old.workspace_id and m.role = 'owner' and m.user_id <> old.user_id
      and not person_blocked_in(m.user_id, old.workspace_id)
  ) then
    raise exception 'A workspace keeps at least one Owner.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
