-- Import Links (spec 0081, ticket #1713; GLOSSARY: Import Link, Release List, Recipient): a secret address a Recipient puts into a
-- spreadsheet (Google Sheets IMPORTDATA, Excel Get Data from the web) to read the numbers of one list as a plain CSV. Only the
-- SHA-256 of the secret is kept. The link holds no access of its own: what it shows is worked out from its Recipient's rows at
-- every read, so revoking, erasing or the cutoff of a Recipient takes effect at once. Service role only (row level security on,
-- nothing granted); who may do what is decided in ee/release-lists.
create table release_import_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  -- One row of the address for this list: erasing the address deletes the row and with it the link.
  recipient_id uuid not null references release_list_recipients(id) on delete cascade,
  exact_hash text not null check (char_length(exact_hash) = 64),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- 'fixed': the numbers as they were released up to `pinned_at`; 'latest': the newest release of each number.
  mode text not null check (mode in ('fixed', 'latest')),
  pinned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_read_at timestamptz,
  -- Which program read it last, by a coarse label only (never the raw User-Agent): 'sheets', 'excel' or 'other'.
  last_reader text check (last_reader in ('sheets', 'excel', 'other')),
  -- The reads of the current hour, for the hourly limit.
  window_started_at timestamptz,
  window_reads int not null default 0
);
create index release_import_links_recipient on release_import_links (recipient_id);
create index release_import_links_list on release_import_links (list_id);
alter table release_import_links enable row level security;
revoke all on table release_import_links from public, anon, authenticated;
select attach_demo_guard('release_import_links');

insert into person_references (table_name, column_name, treatment, erasing) values
  ('release_import_links', 'recipient_id', 'erased', 'statement');
insert into demo_closed_tables (table_name, reason) values
  ('release_import_links', 'A Recipient reads the lists of a real Owner; the demo has none (spec 0081).')
on conflict (table_name) do nothing;

-- One read of an Import Link, counted in one statement so two reads at once cannot both pass the limit. Returns the link with
-- whether this read is within the limit, or nothing for an unknown or revoked link.
create or replace function read_release_import_link(p_hash text, p_limit int, p_reader text) returns table (id uuid, workspace_id uuid, list_id uuid, exact_hash text, mode text, pinned_at timestamptz, allowed boolean)
language sql security definer set search_path = public as $$
  update release_import_links l set
    window_reads = case when l.window_started_at > now() - interval '1 hour' then l.window_reads + 1 else 1 end,
    window_started_at = case when l.window_started_at > now() - interval '1 hour' then l.window_started_at else now() end,
    last_read_at = now(),
    last_reader = p_reader
  where l.token_hash = p_hash and l.revoked_at is null
  returning l.id, l.workspace_id, l.list_id, l.exact_hash, l.mode, l.pinned_at, l.window_reads <= p_limit;
$$;
revoke all on function read_release_import_link(text, int, text) from public, anon, authenticated;
grant execute on function read_release_import_link(text, int, text) to service_role;
