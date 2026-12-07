-- Sending Tips (spec 0091; GLOSSARY: Tip). One column and one function; no new table, so nothing new for the demo's
-- lists or for erasing a person (tip_choices and tips_sent rows already go with the person).

-- When the scheduled job last looked whether a Tip is due, so that a run of limited size comes round to everyone.
alter table tip_choices add column looked_at timestamptz not null default 'epoch';
create index on tip_choices (looked_at) where wants;

-- Records a Tip as sent before it is sent, for the one call that may send it. The person's choice row is locked, so two
-- runs take turns; the second then finds more Tips recorded than it counted before choosing and gets nothing. Nothing
-- either unless the yes it chose by still stands.
create function claim_tip(p_person text, p_tip text, p_chosen_at timestamptz, p_sent_before int, p_now timestamptz) returns boolean
language plpgsql set search_path = public as $$
declare choice record;
begin
  select wants, chosen_at into choice from tip_choices where person_id = p_person for update;
  if not found or not choice.wants or choice.chosen_at is distinct from p_chosen_at then return false; end if;
  if (select count(*) from tips_sent where person_id = p_person) <> p_sent_before then return false; end if;
  insert into tips_sent (person_id, tip, sent_at) values (p_person, p_tip, p_now) on conflict (person_id, tip) do nothing;
  return found;
end $$;
revoke execute on function claim_tip(text, text, timestamptz, int, timestamptz) from public, anon, authenticated;
grant execute on function claim_tip(text, text, timestamptz, int, timestamptz) to service_role;
