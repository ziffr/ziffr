-- Two gaps in what a trial's kept counts do (spec 0072; GLOSSARY: Trial Workspace, Trial Limit).

-- A trial_sends row goes with its Delivery, so deleting a Metric (or anything else a Delivery goes with) would give
-- the day's messages back. The send moves to trial_spent first, where it counts as a deleted Workspace's sends do. When
-- the whole Workspace is going, its row is gone already by the time this runs and workspaces_keep_trial_spent has
-- copied the send, so it is not counted twice.
create function keep_trial_send() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.sent_at > now() - interval '24 hours' then
    insert into trial_spent (trial, kind, spent_at)
      select coalesce(w.trial_group, w.id), 'message', old.sent_at from workspaces w where w.id = old.workspace_id;
  end if;
  return old;
end $$;
revoke execute on function keep_trial_send() from public, anon, authenticated;
create trigger trial_sends_keep_spent before delete on trial_sends
  for each row execute function keep_trial_send();

-- A deleted person's id does not stay with what was sent: only the sender is emptied, so the row still counts for its
-- trial, the day of all trials and the address. The per-sender limit loses nothing, as that id never sends again.
update trial_spent s set sender = null where sender is not null and not exists (select 1 from profiles p where p.id = s.sender);
alter table trial_spent add constraint trial_spent_sender_fkey foreign key (sender) references profiles (id) on delete set null;
create index trial_spent_sender on trial_spent (sender) where sender is not null;
