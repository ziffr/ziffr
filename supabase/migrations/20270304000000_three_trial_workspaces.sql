-- Three Workspaces in a trial (spec 0072, ticket 8; GLOSSARY: Trial Workspace). It replaces the rule of one trial per
-- person (specs 0021 and 0040): the Owner of a running trial may make two more, and all of them end at the same moment.

-- Which trial a Trial Workspace belongs to: the id of the trial's first Workspace, null on that first one itself and on
-- every Workspace made before this file. It is not a foreign key: the trial stays the same one after its first
-- Workspace is deleted. Written only by create_trial_workspace.
alter table workspaces add column trial_group uuid;

-- Whether a person may make one more Trial Workspace, and as part of which trial. The one place the rule is written:
-- create_trial_workspace asks it under its lock, and the core asks it to tell a person beforehand.
--   answer  'ok', 'taken' (belongs to a Workspace and owns no running trial), 'three' (the trial, or the person as an
--           Owner, already holds three) or 'full' (the Installation's cap)
--   trial   the running trial it would join; null for a person's first
--   ends_at that trial's end, which the new Workspace takes; null for a person's first
--   holds   how many Trial Workspaces already count against the three
-- Two counts, each at most three: the trial's Workspaces (so a second Owner made there adds no room to it, nor does
-- handing one over) and the ones the person owns (so owning Workspaces of two trials adds none either). A trial that has
-- ended counts until it is deleted, so an end moved by an Installation Admin for one Workspace makes no room in it. A
-- Workspace closed because its Size was cancelled was no trial any more and counts nowhere.
create function trial_workspace_place(p_person text, p_max int, out answer text, out trial uuid, out ends_at timestamptz, out holds int)
language plpgsql security definer set search_path = public as $$
begin
  holds := 0;
  if exists (select 1 from memberships m where m.user_id = p_person) then
    -- Their running trial, the one that ends first where there are several: nobody gains time.
    select coalesce(w.trial_group, w.id), w.trial_ends_at into trial, ends_at
      from memberships m join workspaces w on w.id = m.workspace_id
      where m.user_id = p_person and m.role = 'owner' and w.trial_ends_at > now() and w.deleting_at is null
      order by w.trial_ends_at, w.created_at, w.id
      limit 1;
    if trial is null then answer := 'taken'; return; end if;
    select greatest(
        (select count(*) from memberships m join workspaces w on w.id = m.workspace_id
           where m.user_id = p_person and m.role = 'owner' and w.trial_ends_at is not null and w.closed_because is distinct from 'cancelled'),
        (select count(*) from workspaces w
           where coalesce(w.trial_group, w.id) = trial and w.trial_ends_at is not null and w.closed_because is distinct from 'cancelled'))
      into holds;
    if holds >= 3 then answer := 'three'; return; end if;
  end if;
  if (select count(*) from workspaces w where w.trial_ends_at > now()) >= p_max then answer := 'full'; return; end if;
  answer := 'ok';
end;
$$;

revoke execute on function trial_workspace_place(text, int) from public, anon, authenticated;
grant execute on function trial_workspace_place(text, int) to service_role;

-- As before, one locked step, so requests at once can pass neither the Installation's cap nor the three of a trial.
-- p_days counts only for a person's first Trial Workspace.
create or replace function create_trial_workspace(p_person text, p_name text, p_days int, p_max int)
returns text language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  place record;
begin
  -- A missing or wrong number would make a Workspace without an end, which is an ordinary one with invitations.
  if p_days is null or p_max is null or p_days < 1 or p_days > 30 or p_max < 1 then raise exception 'trial settings out of range'; end if;
  perform pg_advisory_xact_lock(hashtext('ziffr-trial-workspaces'));
  select * into place from trial_workspace_place(p_person, p_max);
  if place.answer <> 'ok' then return place.answer; end if;
  insert into workspaces (name, trial_ends_at, trial_group)
    values (p_name, coalesce(place.ends_at, now() + make_interval(days => p_days)), place.trial)
    returning id into ws;
  insert into memberships (workspace_id, user_id, role) values (ws, p_person, 'owner');
  return 'ok:' || ws::text;
end;
$$;

revoke execute on function create_trial_workspace(text, text, int, int) from public, anon, authenticated;
grant execute on function create_trial_workspace(text, text, int, int) to service_role;
