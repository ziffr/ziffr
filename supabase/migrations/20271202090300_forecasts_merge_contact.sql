-- merge_contact and former_person_ids as before (20270310000100), now also for forecasts (spec 0131, ticket #3507),
-- so that a merged Contact cannot approve a forecast of their own, and download, erasure and Undo find it.
create or replace function merge_contact(ws uuid, contact text, person text) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from contacts where workspace_id = ws and person_id = contact) then
    raise exception 'not a contact of this workspace';
  end if;
  update tokens set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update tokens set stand_in_id = person where workspace_id = ws and stand_in_id = contact;
  update tokens set stands_in_for = person where workspace_id = ws and stands_in_for = contact;
  -- Neither direction may leave a value entered by the person it is for (the check on entered_by).
  update observations set entered_by = null where workspace_id = ws and entered_by = person and submitter_id = contact;
  update observations set entered_by = null where workspace_id = ws and entered_by = contact and submitter_id = person;
  update observations set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update observations set entered_by = person where workspace_id = ws and entered_by = contact;
  update observation_history set entered_by = null where workspace_id = ws and entered_by = person and submitter_id = contact;
  update observation_history set entered_by = null where workspace_id = ws and entered_by = contact and submitter_id = person;
  update observation_history set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update observation_history set entered_by = person where workspace_id = ws and entered_by = contact;
  update prompts set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update prompts set stands_in_for = person where workspace_id = ws and stands_in_for = contact;
  update intake_log set sender_id = person where workspace_id = ws and sender_id = contact;
  update deliveries set recipient_id = person where workspace_id = ws and recipient_id = contact;
  update deliveries set sender_id = person where workspace_id = ws and sender_id = contact;
  update actions set asker_id = person where workspace_id = ws and asker_id = contact;
  update actions set assignee_id = person where workspace_id = ws and assignee_id = contact;
  update thread_messages set author_id = person where workspace_id = ws and author_id = contact;
  update value_notes set author_id = person where workspace_id = ws and author_id = contact;
  update forecasts set entered_by = null where workspace_id = ws and entered_by = person and submitter_id = contact;
  update forecasts set entered_by = null where workspace_id = ws and entered_by = contact and submitter_id = person;
  update forecasts set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update forecasts set entered_by = person where workspace_id = ws and entered_by = contact;
  update forecasts set approved_by = person where workspace_id = ws and approved_by = contact;
  update value_recordings set sender_id = person where workspace_id = ws and sender_id = contact;
  update value_recordings set previous_approval_for = person where workspace_id = ws and previous_approval_for = contact;
  delete from contacts where workspace_id = ws and person_id = contact;
end $$;
revoke all on function merge_contact(uuid, text, text) from public, anon, authenticated;
grant execute on function merge_contact(uuid, text, text) to service_role;

-- Someone who only wrote notes is a former person too, so that their name is hidden where names are.
create or replace function former_person_ids(ws uuid) returns table (person_id text)
language sql
stable
security definer
set search_path = public
as $$
  select distinct p from (
    select submitter_id as p from observations where workspace_id = ws
    union all select entered_by from observations where workspace_id = ws
    union all select submitter_id from observation_history where workspace_id = ws
    union all select entered_by from observation_history where workspace_id = ws
    union all select author_id from thread_messages where workspace_id = ws
    union all select author_id from versions where workspace_id = ws
    union all select asker_id from actions where workspace_id = ws
    union all select assignee_id from actions where workspace_id = ws
    union all select sender_id from intake_log where workspace_id = ws
    union all select submitter_id from tokens where workspace_id = ws
    union all select stand_in_id from tokens where workspace_id = ws
    union all select taken_by from dashboard_snapshots where workspace_id = ws
    union all select shown_by from dashboard_snapshots where workspace_id = ws
    union all select author_id from value_notes where workspace_id = ws
    union all select sender_id from value_recordings where workspace_id = ws
    union all select submitter_id from forecasts where workspace_id = ws
    union all select entered_by from forecasts where workspace_id = ws
    union all select approved_by from forecasts where workspace_id = ws and approved_by <> 'import'
  ) s
  where p is not null
    and not exists (select 1 from memberships m where m.workspace_id = ws and m.user_id = s.p)
    -- A Feed is a person without a membership, not someone who left: its name is no secret and hiding it would blank ordinary words.
    and not exists (select 1 from feeds f where f.person_id = s.p)
$$;
revoke all on function former_person_ids(uuid) from public, anon, authenticated;
grant execute on function former_person_ids(uuid) to service_role;
