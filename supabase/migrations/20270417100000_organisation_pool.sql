-- The Metric pool of an Organisation (spec 0086 step 3, ticket #1962; GLOSSARY: Organisation, Workspace Limit, Metric).
-- Ziffr Cloud sets one number per Organisation: the Metrics all its Workspaces may hold together. EVERY Workspace of the
-- Organisation draws from it until it is out: no allocation, no per-Workspace cap. What counts is what counts for the
-- Workspace Limit: every Metric that is not archived, Derived Metrics included. The demo, Practice Workspaces and Trial
-- Workspaces (their own Trial Limits) neither count toward a pool nor are refused by it.
--
-- A Workspace of an Organisation WITH a pool follows the pool: workspace_limit_of gives it no limit of its own (so the
-- per-Workspace trigger, its grace and over_limit_since stay out of the way). A Workspace of an Organisation without a pool, and every
-- self-hosted Installation (nobody sets a pool there), keeps the Workspace Limit exactly as before.
--
-- The counter organisation_pools.used is changed in the same transaction as the Metric it counts. A new Metric (or one
-- brought back, or moved in) first takes the pool's row FOR UPDATE, after the Workspace's own row (the same order every
-- other change takes, so no two can wait for each other), reads used and is refused with ZF447 when none is left, else counts
-- itself at once, so a bulk insert counts its own earlier rows. Two Workspaces creating the last Metric at once: the second waits for
-- the first's commit and then sees used = size. Giving back (delete, archive, move out) happens in an AFTER trigger.
--
-- The table is service role only (RLS on, nothing granted to anon or authenticated).

create table organisation_pools (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  -- The most Metrics all the Organisation's Workspaces may hold together. 0 lets none be made.
  metrics int not null check (metrics between 0 and 1000000),
  -- How many it holds now (the counter described above). A test compares it with the real count.
  used int not null default 0 check (used >= 0),
  set_at timestamptz not null default now()
);
alter table organisation_pools enable row level security;
revoke all on table organisation_pools from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('organisation_pools', 'The Metric pool of an Organisation, set only by Ziffr Cloud; no Workspace has a say and the demo Workspace is never in one (spec 0086).')
on conflict (table_name) do nothing;

-- Only an Organisation that may hold a plan may hold a pool: not the implicit one, not one holding the demo.
create function organisation_pool_allowed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from organisations o where o.id = new.organisation_id and o.implicit)
    or exists (select 1 from workspaces w where w.organisation_id = new.organisation_id and w.id = 'd3e00000-0000-4000-8000-000000000001'::uuid) then
    raise exception 'This Organisation cannot hold a pool' using errcode = 'ZF448';
  end if;
  return new;
end $$;
create trigger organisation_pool_allowed before insert on organisation_pools
  for each row execute function organisation_pool_allowed();

-- The Organisation whose pool a Workspace draws from, or null: it has no pool, or the Workspace is the demo, a Practice
-- Workspace or a Trial Workspace. Volatile on purpose: it must see a pool committed while the statement waited for a lock.
create function metric_pool_org(p_workspace uuid) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v uuid;
begin
  select w.organisation_id into v from workspaces w join organisation_pools p on p.organisation_id = w.organisation_id
  where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null;
  return v;
end $$;

-- What an Organisation's pool holds in fact: the Metrics that count, as workspace_metric_count counts them.
create function organisation_pool_count(p_org uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v int;
begin
  select count(*)::int into v from metrics m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.archived_at is null and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null;
  return v;
end $$;

-- A Workspace in a pool has no limit of its own: the pool is its limit.
create or replace function workspace_limit_of(p_workspace uuid) returns table (metrics integer, label text)
language plpgsql stable security definer set search_path = public as $$
begin
  if metric_pool_org(p_workspace) is not null then return; end if;
  if exists (select 1 from workspace_limits l where l.workspace_id = p_workspace) then
    return query select l.metrics, l.label from workspace_limits l where l.workspace_id = p_workspace;
  elsif p_workspace <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and not exists (select 1 from workspaces w where w.id = p_workspace and (w.trial_ends_at is not null or w.practice_for is not null)) then
    return query select d.metrics, d.label from installation_limit_default d;
  end if;
end $$;

-- Before a Metric is made, brought back or moved in: refused when the pool is out, else counted at once.
-- Named after metrics_within_limit, which fires first and locks the Workspace's row: Workspace row, then pool row, always.
create function metrics_within_pool() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_new uuid;
  v_old uuid;
  v_metrics int;
  v_used int;
begin
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null)
    and new.workspace_id is not distinct from old.workspace_id then return new; end if;
  if new.archived_at is not null then return new; end if;
  v_new := metric_pool_org(new.workspace_id);
  if v_new is null then return new; end if;
  -- Moved between two Workspaces of one pool: it counted already and still does.
  if tg_op = 'UPDATE' and old.archived_at is null then
    v_old := metric_pool_org(old.workspace_id);
    if v_old = v_new then return new; end if;
  end if;
  -- Lock order everywhere: Workspace row (metrics_within_limit), then the Organisation row, then the pool row. FOR SHARE on the
  -- Organisation waits for organisation_pool_set, which holds it FOR UPDATE while it counts. A move of a Metric between two
  -- Workspaces of one pool against a create in the old Workspace can in rare cases deadlock: Postgres aborts one, nothing
  -- is written and nothing is counted wrongly, so it fails safely and a retry succeeds.
  perform 1 from organisations where id = v_new for share;
  select metrics, used into v_metrics, v_used from organisation_pools where organisation_id = v_new for update;
  if v_used + 1 > v_metrics then
    raise exception using errcode = 'ZF447', message = 'organisation_pool', detail = v_used::text || '/' || v_metrics::text;
  end if;
  update organisation_pools set used = used + 1 where organisation_id = v_new;
  return new;
end $$;
create trigger metrics_within_pool before insert or update of archived_at, workspace_id on metrics
  for each row execute function metrics_within_pool();

-- After a Metric is deleted, archived or moved out of its pool: the slot comes back.
create function metrics_pool_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old uuid;
  v_new uuid;
begin
  if old.archived_at is not null then return null; end if;
  v_old := metric_pool_org(old.workspace_id);
  if v_old is null then return null; end if;
  if tg_op = 'UPDATE' and new.archived_at is null then
    v_new := metric_pool_org(new.workspace_id);
    if v_new = v_old then return null; end if;
  end if;
  update organisation_pools set used = greatest(used - 1, 0) where organisation_id = v_old;
  return null;
end $$;
create trigger metrics_pool_release after delete or update of archived_at, workspace_id on metrics
  for each row execute function metrics_pool_release();

-- A Workspace deleted takes its Metrics out of the pool at once: its Metrics are deleted after its row is gone, too late to find the pool.
create function workspaces_pool_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid := metric_pool_org(old.id);
begin
  if v_org is not null then
    update organisation_pools set used = greatest(used - (select count(*)::int from metrics where workspace_id = old.id and archived_at is null), 0)
    where organisation_id = v_org;
  end if;
  return old;
end $$;
create trigger workspaces_pool_release before delete on workspaces
  for each row execute function workspaces_pool_release();

-- A Workspace that stops or starts being a Trial or Practice Workspace changes what its pool holds: count again.
create function workspaces_pool_recount() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update organisation_pools set used = organisation_pool_count(new.organisation_id) where organisation_id = new.organisation_id;
  return null;
end $$;
create trigger workspaces_pool_recount after update of trial_ends_at, practice_for on workspaces
  for each row when (old.trial_ends_at is distinct from new.trial_ends_at or old.practice_for is distinct from new.practice_for)
  execute function workspaces_pool_recount();

-- Sets or replaces an Organisation's pool. The Organisation's Workspaces are locked first (what a new Metric locks first), so a first
-- count cannot miss a Metric being made; the counter is then the real count. Lowering below usage changes nothing that exists.
create function organisation_pool_set(p_organisation uuid, p_metrics int) returns void
language plpgsql security definer set search_path = public as $$
declare v_first boolean;
begin
  -- Order: Workspaces, then the Organisation row (FOR UPDATE also holds back a Workspace being made: its foreign key
  -- needs the row), then the pool row. Same order as metrics_within_pool.
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  perform 1 from organisations where id = p_organisation for update;
  v_first := not exists (select 1 from organisation_pools where organisation_id = p_organisation);
  insert into organisation_pools (organisation_id, metrics, used, set_at)
    values (p_organisation, p_metrics, organisation_pool_count(p_organisation), now())
  -- Every PUT also repairs drift: used is the real count again.
  on conflict (organisation_id) do update set metrics = excluded.metrics, used = excluded.used, set_at = excluded.set_at;
  -- Workspaces that followed the Workspace Limit until now leave its grace behind.
  if v_first then
    perform workspace_limit_settle(w.id) from workspaces w where w.organisation_id = p_organisation;
  end if;
end $$;

-- The counter against the real count, for a test: 0 when they agree.
create function organisation_pool_drift(p_organisation uuid) returns int
language sql volatile security definer set search_path = public as $$
  select used - organisation_pool_count(organisation_id) from organisation_pools where organisation_id = p_organisation
$$;

revoke execute on function metric_pool_org(uuid), organisation_pool_count(uuid), organisation_pool_set(uuid, int), organisation_pool_drift(uuid) from public, anon, authenticated;
grant execute on function metric_pool_org(uuid), organisation_pool_count(uuid), organisation_pool_set(uuid, int), organisation_pool_drift(uuid) to service_role;
