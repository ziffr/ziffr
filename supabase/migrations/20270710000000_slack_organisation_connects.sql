-- An Organisation Admin connects Slack, each Workspace switches it on for itself (spec 0112, ticket 3; GLOSSARY: Chat
-- Connection, Organisation). Adds only.
--
-- 1. workspaces.slack_used_at: "Use Slack in this Workspace". Off (null) until a Workspace Owner or Admin switches it on.
--    A Workspace that holds its own active Slack installation is on from here, so nothing changes for it.
-- 2. One hosted Organisation per active Slack team: slack_installations.exclusive_team is the team id of an active
--    installation outside the Installation's implicit Organisation (set by the trigger, null otherwise) and is unique. A
--    second Organisation installing a team another holds is refused by the database, so one Organisation can never switch
--    off the other's chat use. The implicit Organisation keeps one Slack team per Workspace as it always has.
-- ziffr.demo_seed is set for this transaction because the demo guard watches these tables; the demo Workspace has no Slack
-- connection, so no demo row changes.
select set_config('ziffr.demo_seed', 'on', true);

-- 1. The Workspace's own switch.
alter table workspaces add column slack_used_at timestamptz;
update workspaces w set slack_used_at = i.installed_at from slack_installations i where i.workspace_id = w.id and i.revoked_at is null;

-- 2. One Organisation per active Slack team. Refuses, saying which, if the data already breaks it.
do $$
declare dup text;
begin
  select string_agg(team_id, ', ') into dup from (
    select i.team_id from slack_installations i join organisations o on o.id = i.organisation_id and not o.implicit
    where i.revoked_at is null group by i.team_id having count(distinct i.organisation_id) > 1
  ) d;
  if dup is not null then
    raise exception 'Cannot make a Slack team belong to one Organisation: the Slack team(s) % are connected to more than one Organisation. Disconnect all but one of them in Ziffr (Connectors, Apps, Slack) and run this again.', dup;
  end if;
end $$;
alter table slack_installations add column exclusive_team text;

create or replace function slack_installation_organisation() returns trigger language plpgsql as $f$
declare org uuid;
begin
  if new.workspace_id is not null then
    select organisation_id into org from workspaces where id = new.workspace_id;
    if new.organisation_id is null then new.organisation_id := org;
    elsif org is distinct from new.organisation_id and (tg_op = 'INSERT' or new.organisation_id is distinct from old.organisation_id or new.workspace_id is distinct from old.workspace_id) then
      raise exception 'A Slack installation belongs to the Organisation of the Workspace it was made from.';
    end if;
  end if;
  -- The Workspace that installs Slack uses it from then on (a Workspace of its Organisation switches it on itself). Only
  -- when the install is made, made again or handed to another Workspace: a token sealed again or any other update never
  -- switches Slack back on against a Workspace Admin's choice.
  if new.workspace_id is not null and new.revoked_at is null then
    if tg_op = 'INSERT' then
      update workspaces set slack_used_at = coalesce(slack_used_at, now()) where id = new.workspace_id;
    elsif old.revoked_at is not null or new.workspace_id is distinct from old.workspace_id then
      update workspaces set slack_used_at = coalesce(slack_used_at, now()) where id = new.workspace_id;
    end if;
  end if;
  if new.revoked_at is null and not exists (select 1 from organisations where id = new.organisation_id and implicit) then
    -- One at a time per Organisation, so two connections made together cannot both pass.
    perform pg_advisory_xact_lock(hashtextextended(new.organisation_id::text, 0));
    if exists (select 1 from slack_installations where organisation_id = new.organisation_id and revoked_at is null and workspace_id is distinct from new.workspace_id
        and (tg_op = 'INSERT' or workspace_id is distinct from old.workspace_id)) then
      raise exception 'This Organisation already has a Slack team connected.' using errcode = '23505';
    end if;
    -- The unique index on exclusive_team makes the same team in another Organisation a unique violation.
    new.exclusive_team := new.team_id;
  else
    new.exclusive_team := null;
  end if;
  return new;
end $f$;

update slack_installations set team_id = team_id where revoked_at is null;
create unique index slack_installations_exclusive_team on slack_installations (exclusive_team) where exclusive_team is not null;
