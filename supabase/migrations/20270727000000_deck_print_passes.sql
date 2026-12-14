-- Print Passes (ticket #2732, GLOSSARY: Print Pass, ADR 0022): what lets the PDF service open one print page as one person,
-- once, for under a minute. Only the hash of the pass is kept. It is bound to the person, the Workspace and the deck, and
-- it grants nothing else: what the page shows is read again as that person when it is opened.
create table deck_print_passes (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  deck_id bigint not null references decks(id) on delete cascade,
  -- Asked for by an Access Key: the page is then read as for that key (nothing another Workspace offers for itself).
  via_key boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '55 seconds',
  check (expires_at <= created_at + interval '60 seconds'),
  foreign key (workspace_id, person_id) references memberships (workspace_id, user_id) on delete cascade
);
create index deck_print_passes_expiry_idx on deck_print_passes (expires_at);
alter table deck_print_passes enable row level security;
revoke all on table deck_print_passes from public, anon, authenticated;

-- Takes a pass: at most one caller ever gets its row, by the database's own clock. A pass asked for with another deck is
-- left as it is.
create function take_deck_print_pass(p_hash text, p_deck bigint)
returns table (workspace_id uuid, person_id text, via_key boolean) language sql set search_path = public as $$
  delete from deck_print_passes p where p.token_hash = p_hash and p.deck_id = p_deck and p.expires_at > now()
  returning p.workspace_id, p.person_id, p.via_key
$$;
revoke execute on function take_deck_print_pass(text, bigint) from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('deck_print_passes', 'The demo makes no PDF files on the server.')
on conflict (table_name) do nothing;
select attach_demo_guard('deck_print_passes');

-- Erasing a person (spec 0104): their passes go.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('deck_print_passes', 'person_id', 'erased', 'row');
