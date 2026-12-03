-- "No Action links for this person" (spec 0085, ticket #1845 part 2; GLOSSARY: Action link). After someone says "This wasn't
-- me" about a used link, no further link is made for them in that Workspace until they, or an Owner, allow links again.
-- A column on the membership, not a table: it is one fact about one person in one Workspace, it goes with the membership
-- (a removed person or a deleted Workspace takes it along), and no new table needs classifying for the demo or erasure.
alter table memberships add column action_links_off_at timestamptz;

-- No link may be made for a person while the flag is set, whatever the code that inserts does. "This wasn't me" sets the
-- flag and then ends the open links; a link being made at the same moment could otherwise read the flag just before it
-- is set and insert just after the links were ended, and stay live. The share lock on the membership row makes the two
-- take turns: an insert that holds it makes the update wait (and its later revoke sees the new link), an update that
-- holds it makes the insert read the new flag and refuse.
create function action_links_refuse_when_off() returns trigger language plpgsql as $$
declare off_at timestamptz;
begin
  select action_links_off_at into off_at from memberships where workspace_id = new.workspace_id and user_id = new.person_id for share;
  if off_at is not null then
    raise exception 'Action links are off for this person' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger action_links_refuse_when_off before insert on action_links for each row execute function action_links_refuse_when_off();
