-- A person's own Delivery Preference can now be account-wide: a row with user_id set and workspace_id null applies in
-- every Workspace the person is in, existing and future (GLOSSARY: Delivery Preference). A row with a workspace_id stays
-- an override for that Workspace only; the team default is still user_id null with a workspace_id. The unique keys
-- are "nulls not distinct", so one account-wide row per person, kind and position is already enforced.
alter table delivery_preferences alter column workspace_id drop not null;
-- The column's default (the demo Workspace, for the seed functions) stays; the core always names the Workspace, or null.

-- A row with neither a Workspace nor a person would be a default for nobody: refuse it.
alter table delivery_preferences add constraint delivery_preferences_scope_check check (workspace_id is not null or user_id is not null);

-- The reader looks a person's account-wide rows up by person and kind.
create index if not exists delivery_preferences_account_wide_idx on delivery_preferences (user_id, kind) where workspace_id is null;

-- Existing data: a person's Workspace rows all stay as they are (they keep working, now as overrides). Where all of a
-- person's rows are the same in every Workspace they have rows in (the common case: they set them once, in one
-- Workspace), the same choice is also saved account-wide, so the other Workspaces follow it instead of the team default.
-- Where they differ, nothing is promoted: the person chose differently on purpose. The demo Workspace is left alone.
with own as (
  select user_id, workspace_id, kind, connector, position
  from delivery_preferences
  where user_id is not null and workspace_id is not null and workspace_id <> 'd3e00000-0000-4000-8000-000000000001'
),
shape as (
  select user_id, workspace_id, string_agg(kind || ':' || connector || ':' || position, ',' order by kind, position) as s
  from own group by user_id, workspace_id
),
same as (
  select user_id, min(workspace_id::text)::uuid as from_workspace
  from shape group by user_id having count(distinct s) = 1
)
insert into delivery_preferences (user_id, workspace_id, kind, connector, position)
select o.user_id, null, o.kind, o.connector, o.position
from own o join same on same.user_id = o.user_id and same.from_workspace = o.workspace_id
on conflict do nothing;
