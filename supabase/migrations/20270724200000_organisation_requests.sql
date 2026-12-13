-- Organisation Requests (spec 0114, ticket 2): what an Organisation Admin files for a Workspace's Owners and Admins to answer. One table
-- for the add kind and, later (ticket 4), the removal kind, so the inbox is shared. A request names only addresses, a role and
-- Workspaces, never content. The addresses are kept only while the request waits: a decision clears them (the Organisation Log keeps
-- counts). Written only by the core (organisation-requests.ts); nothing here is reachable from a browser.
create table organisation_requests (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  kind text not null check (kind in ('add', 'removal')),
  -- Person ids, not names and no foreign key (as organisation_log): erasing a person never needs this row.
  requested_by text not null,
  -- The add kind: the role asked for (never Owner) and the addresses; the removal kind (ticket 4) names a person instead.
  role text check (role in ('guest', 'member', 'admin')),
  emails text[] not null default '{}' check (cardinality(emails) <= 20),
  -- How many addresses were asked for: the Admin sees this number for ever, the addresses only while the request waits.
  address_count integer not null default 0,
  subject_person_id text,
  remove_now boolean not null default false,
  created_at timestamptz not null default now(),
  check (kind <> 'add' or role is not null)
);
create index on organisation_requests (organisation_id, id desc);
create index on organisation_requests (requested_by);
alter table organisation_requests enable row level security;
revoke all on table organisation_requests from public, anon, authenticated;

-- One row per Workspace the request is for, with its own state: waiting, approved, declined or withdrawn.
create table organisation_request_workspaces (
  id bigint generated always as identity primary key,
  request_id bigint not null references organisation_requests(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'declined', 'withdrawn')),
  decided_by text,
  decided_at timestamptz,
  -- Set once when the Owners and Admins were reminded after 14 days.
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, workspace_id)
);
create index on organisation_request_workspaces (workspace_id, state);
create index on organisation_request_workspaces (state, created_at) where state = 'waiting';
alter table organisation_request_workspaces enable row level security;
revoke all on table organisation_request_workspaces from public, anon, authenticated;

-- Erasing a person (spec 0104): the ids stay as opaque text.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_requests', 'requested_by', 'kept', null),
  ('organisation_requests', 'subject_person_id', 'kept', null),
  -- Addresses of people who may not be in Ziffr yet, held only while the request waits and dropped when it is answered or withdrawn.
  ('organisation_requests', 'emails', 'not_a_person', null),
  ('organisation_request_workspaces', 'decided_by', 'kept', null);

insert into demo_closed_tables (table_name, reason) values
  ('organisation_requests', 'Organisation Requests belong to the Organisation, never to the demo.'),
  ('organisation_request_workspaces', 'Organisation Requests belong to the Organisation, never to the demo.')
on conflict (table_name) do nothing;

select attach_demo_guard('organisation_request_workspaces');
