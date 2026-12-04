-- Approvals: one message per approver per run, answered by reply (spec 0080 ticket 16, #1684; GLOSSARY: Approval, Delivery).
-- A run sends an Approver one message listing the values that wait for them. It is a Delivery of its own kind, `approvals`,
-- and this table keeps what it listed: for each numbered line, the Approval task and the value (observation) the line was
-- written about. A reply decides only those lines, and a line whose value changed since is left alone.
alter table deliveries drop constraint deliveries_kind_check;
alter table deliveries add constraint deliveries_kind_check
  check (kind in ('question','task','reminder','reply','correction','decision','closed','done','prompt','notice','digest','alert','heads_up','checklist','filled_in','test','approvals'));

-- Only ids: the words are in the Delivery, sealed with the Workspace Key. Read and written only through the core (service role).
create table delivery_approvals (
  delivery_id bigint not null references deliveries(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  position int not null check (position between 1 and 100),
  action_id int not null references actions(id) on delete cascade,
  observation_id bigint not null references observations(id) on delete cascade,
  primary key (delivery_id, position)
);
create index delivery_approvals_workspace on delivery_approvals (workspace_id);
alter table delivery_approvals enable row level security;
revoke all on table delivery_approvals from public, anon, authenticated;
select attach_demo_guard('public.delivery_approvals');
insert into demo_closed_tables (table_name, reason) values
  ('delivery_approvals', 'The demo sends no message, so it lists no Approvals in one (spec 0080).')
on conflict (table_name) do nothing;
