-- Follow-up to spec 0134 (GLOSSARY: Assistant Proposal): an undo is claimed apart from being marked done, a clean-up still owed is
-- remembered, and what waits for an invitation is picked up again when sending it was broken off. Add-only.
alter table assistant_proposals
  -- An undo holds this while it runs; undone_at is written only once it has worked.
  add column undo_started_at timestamptz,
  -- What a stopped or undone one left waiting elsewhere still has to be removed.
  add column drop_owed boolean not null default false,
  -- What waited for an invitation: when it started to leave, and when it was dealt with (sent, refused or dropped).
  add column follow_sending_at timestamptz,
  add column followed_done_at timestamptz;
update assistant_proposals set followed_done_at = followed_at where followed_at is not null;
create index assistant_proposals_drop_owed on assistant_proposals (decided_at) where drop_owed;

-- One undo at a time; a claim older than five minutes belongs to a run that was broken off.
create function assistant_proposal_undo_claim(p_id uuid) returns boolean
language sql security definer set search_path = public as $$
  with claimed as (
    update assistant_proposals set undo_started_at = now()
      where id = p_id and undone_at is null and (undo_started_at is null or undo_started_at < now() - interval '5 minutes')
      returning 1
  )
  select exists (select 1 from claimed)
$$;

-- As before (20271212090000), and a held one that is stopped owes its clean-up until that has worked.
create or replace function assistant_proposal_stop(p_id uuid) returns text
language sql security definer set search_path = public as $$
  update assistant_proposals set
      state = case when state = 'held' then 'stopped' else state end,
      cancel_requested_at = case when state = 'confirmed' then now() else cancel_requested_at end,
      decided_at = case when state = 'held' then now() else decided_at end,
      drop_owed = case when state = 'held' then true else drop_owed end
    where id = p_id and state in ('held', 'confirmed')
    returning state
$$;

-- Accepted invitations whose waiting figures or Task nobody has picked up.
create function assistant_follow_due(p_before timestamptz, p_limit integer)
returns table (invitation_id bigint, workspace_id uuid, created_by text, accepted_by text, accepted_at timestamptz)
language sql security definer set search_path = public as $$
  select i.id, i.workspace_id, i.created_by, i.accepted_by, i.accepted_at
    from assistant_proposals p
    join invitations i on i.id::text = p.made ->> 'invitationId' and i.created_by = p.person_id and i.workspace_id = p.workspace_id
    where p.kind = 'invitation' and p.followed_at is null and p.cancel_requested_at is null and p.undone_at is null
      and p.state in ('confirmed', 'done', 'failed') and i.accepted_by is not null and i.accepted_at < p_before
    order by i.accepted_at limit p_limit
$$;

revoke all on function assistant_proposal_undo_claim(uuid) from public, anon, authenticated;
revoke all on function assistant_follow_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function assistant_proposal_undo_claim(uuid) to service_role;
grant execute on function assistant_follow_due(timestamptz, integer) to service_role;
