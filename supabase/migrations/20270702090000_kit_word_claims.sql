-- Other Names from a starter kit (#2590; GLOSSARY: Other Name, Pack): two kits set up at the same moment by different
-- people could both give one word to a new Metric, because each read the Workspace's words before the other Metric
-- existed. A kit takes a word by writing a claim first; the table's key lets only one claim of a word per Workspace
-- succeed, and the one that loses leaves the word out. A claim holds the word only as a blind index (never the text) and
-- is dropped after a few minutes: by then the Metric exists and the ordinary read sees its word.

create table kit_word_claims (
  workspace_id uuid not null references workspaces (id) on delete cascade,
  word_key text not null check (char_length(word_key) <= 200),
  claimed_at timestamptz not null default now(),
  primary key (workspace_id, word_key)
);
create index on kit_word_claims (claimed_at);

alter table kit_word_claims enable row level security;
revoke all on table kit_word_claims from public, anon, authenticated;
-- The demo's guard refuses a visitor's write, as on every table that has a workspace_id.
select attach_demo_guard('public.kit_word_claims'::regclass);

insert into demo_closed_tables (table_name, reason) values
  ('kit_word_claims', 'The demo sets nothing up from a starter kit, and a claim lives for minutes only.')
on conflict (table_name) do nothing;
