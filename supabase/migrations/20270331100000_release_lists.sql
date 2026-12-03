-- Release Lists (spec 0081, ticket #1709; GLOSSARY: Release List, Release, Recipient): lists of Metrics that an Owner tells
-- named Recipients about, and the Releases the Owner publishes. Service role only: row level security stays on with no
-- policies and nothing is granted to anon or authenticated; who may do what is decided in the core (ee/release-lists).
-- A Release is a copy of a number as the Owner published it, so a value that changes later reaches nobody until the Owner
-- publishes again. A Workspace's demo never has any of these rows; each table carries the demo guard anyway.
create table release_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  -- The Owner the list belongs to: an Owner sees only their own lists.
  owner_id text not null references profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);
create index release_lists_owner on release_lists (workspace_id, owner_id);

-- A Metric in a list, in a fixed order (`position` counts up from 1 and is never reused). One Metric may be in several lists.
create table release_list_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  position integer not null check (position >= 1),
  added_by text references profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  unique (list_id, metric_id),
  unique (list_id, position)
);
create index release_list_items_metric on release_list_items (metric_id);

-- Who a list tells, by email address. This ticket only reads them (to name who would gain access when a Metric is added);
-- inviting, revoking and the Recipient's own view come with the publisher domain and the Recipient reader.
create table release_list_recipients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 320),
  status text not null check (status in ('pending', 'active', 'revoked', 'erased')),
  created_at timestamptz not null default now()
);
create index release_list_recipients_list on release_list_recipients (list_id);

-- One published version of one number in one list. Never edited: the trigger below refuses every change but withdrawing it
-- (once), the Metric going away (metric_id becomes null) and a person's erasure (published_by or withdrawn_by become null).
create table releases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  metric_id integer references metrics(id) on delete set null,
  -- 1, 2, 3 ... per Metric and list.
  version integer not null check (version >= 1),
  -- What was published: the Metric as it was named then, and the value of its latest period.
  metric_name text not null,
  unit text not null default '',
  format text not null,
  decimals integer not null default 0,
  period_start date not null,
  value numeric not null,
  reason text not null check (char_length(reason) between 1 and 500),
  published_by text references profiles(id) on delete set null,
  published_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by text references profiles(id) on delete set null,
  withdrawn_reason text check (withdrawn_reason is null or char_length(withdrawn_reason) between 1 and 500),
  unique (list_id, metric_id, version),
  check ((withdrawn_at is null) = (withdrawn_reason is null))
);
create index releases_list on releases (list_id, metric_id, version);

create function releases_never_edited() returns trigger language plpgsql set search_path = public as $$
begin
  if (new.id, new.workspace_id, new.list_id, new.version, new.metric_name, new.unit, new.format, new.decimals, new.period_start, new.value, new.reason, new.published_at)
     is distinct from (old.id, old.workspace_id, old.list_id, old.version, old.metric_name, old.unit, old.format, old.decimals, old.period_start, old.value, old.reason, old.published_at)
     or (new.metric_id is distinct from old.metric_id and new.metric_id is not null)
     or (new.published_by is distinct from old.published_by and new.published_by is not null) then
    raise exception 'A Release cannot be edited.' using errcode = 'P0001';
  end if;
  -- Withdrawing happens once; what it says stays. Only the person behind it may be erased.
  if old.withdrawn_at is not null and ((new.withdrawn_at, new.withdrawn_reason) is distinct from (old.withdrawn_at, old.withdrawn_reason)
     or (new.withdrawn_by is distinct from old.withdrawn_by and new.withdrawn_by is not null)) then
    raise exception 'A Release cannot be edited.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger releases_never_edited before update on releases for each row execute function releases_never_edited();

alter table release_lists enable row level security;
alter table release_list_items enable row level security;
alter table release_list_recipients enable row level security;
alter table releases enable row level security;
revoke all on table release_lists, release_list_items, release_list_recipients, releases from public, anon, authenticated;
select attach_demo_guard('release_lists');
select attach_demo_guard('release_list_items');
select attach_demo_guard('release_list_recipients');
select attach_demo_guard('releases');

-- Erasing a person (spec 0071): the Owner's lists go with them (and the Releases of those lists); who added a Metric, who
-- published and who withdrew are emptied, the Release itself stays.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('release_lists', 'owner_id', 'erased', 'row'),
  ('release_list_items', 'added_by', 'erased', 'value'),
  ('releases', 'published_by', 'erased', 'value'),
  ('releases', 'withdrawn_by', 'erased', 'value');
