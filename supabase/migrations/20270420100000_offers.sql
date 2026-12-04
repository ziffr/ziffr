-- Offers: one Workspace lets one other Workspace of the same Organisation use a Metric (spec 0088 ticket 1, #1990;
-- GLOSSARY: Offer, Offered Metric, Accepts Offers). This migration adds the table and the setting and NOTHING that reads them:
-- no core function, screen or API uses either yet.
--
-- Why the rules are here and not only in the core: an Offer carries a Metric across a Workspace boundary, so the boundary
-- (same Organisation, never the same Workspace, the Metric belongs to the source, never the demo) must hold whichever code
-- writes the row. The table is service role only (RLS on, nothing granted to anon or authenticated): visibility is the
-- product, and the one reader will be a single core read function (ticket 2) that checks the live state on every read.
--
-- Cascades: deleting either Workspace, or the Metric, removes its Offers (an Offer cannot outlive what it points at).
-- A person who made an Offer and is erased leaves the Offer with the Metric: created_by is emptied, as spec 0088 says.
--
-- Refusal codes: ZF490 (an Offer between these Workspaces is not allowed), ZF491 (the Metric is not the source's),
-- ZF492 (an Offer is never moved to another Metric or Workspace).

create table offers (
  id uuid primary key default gen_random_uuid(),
  source_workspace_id uuid not null references workspaces(id) on delete cascade,
  target_workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  -- Off by default: the Offer reaches the target's members only. On: also View Links, Deck shares, Guests, Alerts that
  -- name a Personal Webhook and Personal Webhooks, Access Keys, API and MCP (spec 0088 D1).
  beyond_members boolean not null default false,
  -- Who made it: a person's id, emptied when that person is erased; the Offer stays with the Metric.
  created_by text references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  -- Set when the source withdraws the Offer; the row is kept for the Audit Log and the "No longer available" tile.
  withdrawn_at timestamptz,
  check (source_workspace_id <> target_workspace_id)
);
-- At most one live Offer of a Metric to a target; a withdrawn one may be followed by a new one.
create unique index offers_one_live on offers (metric_id, target_workspace_id) where withdrawn_at is null;
create index on offers (target_workspace_id);
create index on offers (source_workspace_id);
alter table offers enable row level security;
revoke all on table offers from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('offers', 'The demo is never in an Organisation with another Workspace that could be offered to or from: the database refuses an Offer that names it (spec 0088).')
on conflict (table_name) do nothing;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('offers', 'created_by', 'erased', 'value')
on conflict (table_name, column_name) do nothing;

-- The rules an Offer must keep, on every insert.
create function offers_check_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_src_org uuid;
  v_tgt_org uuid;
  v_metric_ws uuid;
begin
  if new.source_workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid
    or new.target_workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid then
    raise exception 'The demo takes no part in an Offer' using errcode = 'ZF490';
  end if;
  select organisation_id into v_src_org from workspaces where id = new.source_workspace_id;
  select organisation_id into v_tgt_org from workspaces where id = new.target_workspace_id;
  if v_src_org is null or v_src_org is distinct from v_tgt_org then
    raise exception 'An Offer stays inside one Organisation' using errcode = 'ZF490';
  end if;
  select workspace_id into v_metric_ws from metrics where id = new.metric_id;
  if v_metric_ws is distinct from new.source_workspace_id then
    raise exception 'The Metric is not the source Workspace''s' using errcode = 'ZF491';
  end if;
  return new;
end $$;
revoke execute on function offers_check_new() from public, anon, authenticated;
create trigger offers_check_new before insert on offers
  for each row execute function offers_check_new();

-- What an Offer names never changes: a different Metric or target is a different Offer. What may change: beyond_members,
-- withdrawn_at, and created_by (emptied by erasing a person).
create function offers_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id
    or new.source_workspace_id is distinct from old.source_workspace_id
    or new.target_workspace_id is distinct from old.target_workspace_id
    or new.metric_id is distinct from old.metric_id
    or new.created_at is distinct from old.created_at then
    raise exception 'An Offer is never moved to another Metric or Workspace' using errcode = 'ZF492';
  end if;
  return new;
end $$;
create trigger offers_fixed before update on offers
  for each row execute function offers_fixed();

-- The target's own switch, off by default everywhere (self-hosted included). Nothing reads it yet; the screen and its
-- Audit Log entry come with ticket 3 (#1992). It is not part of any generic Workspace copy or export: those name columns.
alter table workspaces add column accepts_offers boolean not null default false;
