-- Release notices (spec 0081, ticket #1712; GLOSSARY: Notice, Release, Recipient): when an Owner publishes a Release, each
-- Recipient whose access is live gets one email that says so and links to /r. It holds no value, no sign-in link and no confirm
-- link. Service role only: row level security stays on with no policies and nothing is granted to anon or authenticated.
-- Nothing here is free text, so nothing new is sealed.

-- One row per Release and Recipient (the exact address, as its hash): the unique key is what makes a retry or a second publish
-- unable to send twice. `state` is what the Owner sees: 'sent', 'held' (a limit was reached, the address asked not to be
-- mailed, or no stop link could be signed; all answered alike) or 'failed' (the mail did not go and may be tried again).
-- It goes with its Release, and an erased Recipient's rows go with their Recipient rows (the trigger below, so both erasure
-- paths, erase_person and the Owner's, cover it: the exact_hash is an unkeyed hash of the address and must not outlive it).
create table release_notices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  release_id uuid not null references releases(id) on delete cascade,
  exact_hash text not null check (char_length(exact_hash) = 64),
  state text not null check (state in ('sent', 'held', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (release_id, exact_hash)
);
create index release_notices_workspace on release_notices (workspace_id);
alter table release_notices enable row level security;
revoke all on table release_notices from public, anon, authenticated;
select attach_demo_guard('release_notices');

-- When the invitation mail of a Recipient was really sent (not held by a limit or a stop). Notices go only to Recipients whose
-- invitation was sent: signing in once for another Owner must not make a never-sent invitation of this one live for notices.
-- A timestamp, not a person column.
alter table release_list_recipients add column invited_mail_at timestamptz;

-- Deleting a Recipient row deletes the notices of that address on that list's Releases. Not security definer: its callers
-- (erase_person, the service role) already bypass row level security, and the demo guard only matches the demo Workspace.
-- It deletes release_notices only, which has no trigger back to Recipients, so it cannot loop.
create or replace function release_notices_follow_recipient() returns trigger language plpgsql set search_path = public as $$
begin
  delete from release_notices n using releases r where n.release_id = r.id and r.list_id = old.list_id and n.exact_hash = old.exact_hash;
  return old;
end $$;
revoke execute on function release_notices_follow_recipient() from public, anon, authenticated;
create trigger release_notices_follow_recipient after delete on release_list_recipients for each row execute function release_notices_follow_recipient();

-- The ledger of notices, one row per mail claimed: the notices' own budget is counted here, not in the Workspace's Sending
-- Limit. Append-only as far as the Owner goes. Erasing a Recipient's data never deletes a row, and `workspace_id` has no
-- foreign key on purpose, so deleting a Workspace does not reset the budget either. It holds no readable address, only the
-- hash of the mailbox. Rows older than two days are dropped by the claim itself: only the last 24 hours are ever counted.
create table release_notice_emails (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  owner_id text references profiles(id) on delete set null,
  mailbox_hash text not null check (char_length(mailbox_hash) = 64),
  sent_at timestamptz not null default now()
);
create index on release_notice_emails (owner_id, sent_at);
create index on release_notice_emails (mailbox_hash, sent_at);
alter table release_notice_emails enable row level security;
revoke all on table release_notice_emails from public, anon, authenticated;
select attach_demo_guard('release_notice_emails');

insert into demo_closed_tables (table_name, reason) values
  ('release_notices', 'Notices go to Recipients of a real Owner; the demo has none (spec 0081).'),
  ('release_notice_emails', 'Notices go to Recipients of a real Owner; the demo has none (spec 0081).')
on conflict (table_name) do nothing;
-- Kept after an erasure on purpose (it is the limit), as recipient_invitation_emails.sent_by is.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('release_notice_emails', 'owner_id', 'kept', null);

-- Claims one notice in one transaction under locks on the Owner and the address, so notices sent at once cannot pass the budget.
-- Answers 'gone' (no such Release of this Owner, it was withdrawn, or the address has no active access to its list or was never sent the invitation), 'done'
-- (this Recipient was told of this Release already), 'held' (nothing may go: the address asked not to be mailed, the Owner's
-- daily budget or the address's daily cap is reached; the row says 'held' so the Owner sees it, and a later call tries again)
-- and 'ok' (one mail is claimed in the ledger and the row says 'sent'; the caller marks it 'failed' if the mail does not go).
-- The address's daily cap counts notices from every Owner (one shared allowance). The Owner's budget is p_floor plus p_per_recipient for each distinct address that is live on any of their lists.
create or replace function claim_release_notice(p_release uuid, p_owner text, p_exact_hash text, p_mailbox_hash text, p_stop_key text, p_floor int, p_per_recipient int, p_per_address int)
returns text language plpgsql security definer set search_path = public as $$
declare rel record; live int; budget int;
begin
  if p_owner is null or p_exact_hash is null or p_mailbox_hash is null or p_stop_key is null then return 'gone'; end if;
  select r.id, r.workspace_id, r.list_id, r.withdrawn_at into rel from releases r join release_lists l on l.id = r.list_id where r.id = p_release and l.owner_id = p_owner;
  if not found or rel.withdrawn_at is not null then return 'gone'; end if;
  perform pg_advisory_xact_lock(hashtext('notice-owner:' || p_owner));
  perform pg_advisory_xact_lock(hashtext('notice-address:' || p_stop_key));
  delete from release_notice_emails where sent_at < now() - interval '2 days';
  if not exists (select 1 from release_list_recipients where list_id = rel.list_id and exact_hash = p_exact_hash and status = 'active' and invited_mail_at is not null) then return 'gone'; end if;
  if exists (select 1 from release_notices where release_id = p_release and exact_hash = p_exact_hash and state = 'sent') then return 'done'; end if;
  select count(distinct x.exact_hash) into live from release_list_recipients x join release_lists l on l.id = x.list_id where l.owner_id = p_owner and x.status in ('pending', 'active');
  budget := p_floor + p_per_recipient * live;
  if exists (select 1 from invitation_stops where address_key = p_stop_key)
     or (select count(*) from release_notice_emails where owner_id = p_owner and sent_at > now() - interval '24 hours') >= budget
     or (select count(*) from release_notice_emails where mailbox_hash = p_mailbox_hash and sent_at > now() - interval '24 hours') >= p_per_address then
    insert into release_notices (workspace_id, release_id, exact_hash, state) values (rel.workspace_id, p_release, p_exact_hash, 'held')
      on conflict (release_id, exact_hash) do update set state = 'held', updated_at = now() where release_notices.state <> 'sent';
    return 'held';
  end if;
  insert into release_notice_emails (workspace_id, owner_id, mailbox_hash) values (rel.workspace_id, p_owner, p_mailbox_hash);
  insert into release_notices (workspace_id, release_id, exact_hash, state) values (rel.workspace_id, p_release, p_exact_hash, 'sent')
    on conflict (release_id, exact_hash) do update set state = 'sent', updated_at = now() where release_notices.state <> 'sent';
  return 'ok';
end $$;
revoke execute on function claim_release_notice(uuid, text, text, text, text, int, int, int) from public, anon, authenticated;
grant execute on function claim_release_notice(uuid, text, text, text, text, int, int, int) to service_role;
