-- merge_contact as before (20271202090300), now also with Stand-in Tokens (ticket #3652): merging a Contact into the
-- person who stands in for them, or whom they stand in for, must not leave anyone standing in for themself.
create or replace function merge_contact(ws uuid, contact text, person text) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from contacts where workspace_id = ws and person_id = contact) then
    raise exception 'not a contact of this workspace';
  end if;
  -- A Stand-in Token between the two would leave the person standing in for themself.
  delete from tokens where workspace_id = ws and ((submitter_id = contact and stands_in_for = person) or (submitter_id = person and stands_in_for = contact));
  -- Where the person holds the same Stand-in Token already, or one for them is held twice, theirs stays.
  delete from tokens c where c.workspace_id = ws and c.stands_in_for is not null and (c.submitter_id = contact or c.stands_in_for = contact)
    and exists (select 1 from tokens k where k.workspace_id = ws and k.metric_id = c.metric_id and k.id <> c.id
      and k.submitter_id = case when c.submitter_id = contact then person else c.submitter_id end
      and k.stands_in_for = case when c.stands_in_for = contact then person else c.stands_in_for end);
  update tokens set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update tokens set stand_in_id = person where workspace_id = ws and stand_in_id = contact;
  update tokens set stands_in_for = person where workspace_id = ws and stands_in_for = contact;
  update tokens set stand_in_id = null where workspace_id = ws and stand_in_id = submitter_id;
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
  update prompts set stands_in_for = null where workspace_id = ws and stands_in_for = submitter_id;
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
