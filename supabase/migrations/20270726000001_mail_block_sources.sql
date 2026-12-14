-- Whose mail caused a Mail Block (ticket #2945, security review). Anyone can type any address as a Contact, so a block
-- is shown only to the Workspace whose own mail bounced or was reported. mail_sent_marks holds Amazon SES's id of a
-- sent mail and its Workspace (no address, no person), for 30 days; a report names that id.
create table mail_sent_marks (
  provider_id text primary key check (char_length(provider_id) between 20 and 100),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index mail_sent_marks_workspace on mail_sent_marks (workspace_id);
create index mail_sent_marks_sent on mail_sent_marks (sent_at);

-- Goes with the block when it is lifted, and with the Workspace when it is deleted.
create table mail_block_sources (
  address_hash text not null references mail_blocks (address_hash) on delete cascade,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  primary key (address_hash, workspace_id)
);
create index mail_block_sources_workspace on mail_block_sources (workspace_id);

alter table mail_sent_marks enable row level security;
alter table mail_block_sources enable row level security;
revoke all on table mail_sent_marks, mail_block_sources from public, anon, authenticated;

-- A hash, as in mail_blocks: it stays when the person is erased, and shows nothing once their address is gone.
insert into person_references (table_name, column_name, treatment, erasing) values ('mail_block_sources', 'address_hash', 'kept', null);
