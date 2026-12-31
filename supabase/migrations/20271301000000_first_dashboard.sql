-- First Steps end with a first Dashboard (spec 0151), and everyone who joins a Workspace gets a short start.
alter table setup_guides add column first_dashboard_at timestamptz;
-- Whoever had already finished under the earlier rules stays finished.
update setup_guides set first_dashboard_at = providers_chosen_at where providers_chosen_at is not null;

-- Memberships that exist now have had their start; every new one, by whatever way the person joins, has it open.
alter table memberships add column short_start boolean not null default false;
update memberships m set short_start = true
  where exists (select 1 from audit_events a where a.workspace_id = m.workspace_id and a.actor_id = m.user_id and a.kind = 'invitation.accepted');
alter table memberships alter column short_start set default true;
