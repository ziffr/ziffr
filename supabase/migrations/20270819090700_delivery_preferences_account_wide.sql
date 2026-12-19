-- A person's own Delivery Preference can now be account-wide: a row with user_id set and workspace_id null applies in
-- every Workspace the person is in, existing and future (GLOSSARY: Delivery Preference). A row with a workspace_id stays
-- an override for that Workspace only; the team default is still user_id null with a workspace_id. The unique keys
-- are "nulls not distinct", so one account-wide row per person, kind and position is already enforced.
alter table delivery_preferences alter column workspace_id drop not null;
-- The column's default (the demo Workspace, for the seed functions) stays; the core always names the Workspace, or null.

-- A row with neither a Workspace nor a person would be a default for nobody: refuse it.
alter table delivery_preferences drop constraint if exists delivery_preferences_scope_check;
alter table delivery_preferences add constraint delivery_preferences_scope_check check (workspace_id is not null or user_id is not null);

-- The reader looks a person's account-wide rows up by person and kind.
create index if not exists delivery_preferences_account_wide_idx on delivery_preferences (user_id, kind) where workspace_id is null;

-- Existing data: a person's Workspace rows all stay as they are (they keep working, now as overrides). Where a person has
-- IDENTICAL rows in EVERY Workspace they are an active member of (the common case: they set them once, in one
-- Workspace, and are in only that one), the same choice is also saved account-wide, so later Workspaces follow it.
-- Where they differ, or a Workspace they are in has no rows of theirs, nothing is promoted. Left out of the count and
-- never promoted from: the demo, Practice and Showcase Workspaces, closed or ending Workspaces, made-up profiles, and
-- Workspaces the person has left (no membership).
with live as (
  select m.user_id, m.workspace_id
  from memberships m
  join workspaces w on w.id = m.workspace_id and w.closed_by_admin_at is null and w.deleting_at is null
  join profiles p on p.id = m.user_id and p.made_up_in is null
  where m.workspace_id <> 'd3e00000-0000-4000-8000-000000000001'
    and not is_practice_workspace(m.workspace_id) and not is_showcase_workspace(m.workspace_id)
),
own as (
  select d.user_id, d.workspace_id, d.kind, d.connector, d.position
  from delivery_preferences d join live l on l.user_id = d.user_id and l.workspace_id = d.workspace_id
  where d.user_id is not null
),
shape as (
  select user_id, workspace_id, string_agg(kind || ':' || connector || ':' || position, ',' order by kind, position) as s
  from own group by user_id, workspace_id
),
same as (
  select sh.user_id, min(sh.workspace_id::text)::uuid as from_workspace
  from shape sh
  group by sh.user_id
  having count(distinct sh.s) = 1
     and count(*) = (select count(*) from live l where l.user_id = sh.user_id)
)
insert into delivery_preferences (user_id, workspace_id, kind, connector, position)
select o.user_id, null, o.kind, o.connector, o.position
from own o join same on same.user_id = o.user_id and same.from_workspace = o.workspace_id
on conflict do nothing;
