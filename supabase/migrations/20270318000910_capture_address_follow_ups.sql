-- Two follow-ups to 20270318000900 (spec 0077, part 2, ticket #1554; GLOSSARY: Quick add address). Add-only.
-- First, a Quick add address ends with the membership. This replaces the rule of 20270318000900, which kept the
-- address while a Contact of the person stayed, so that it worked again once they were made a member anew. Only a
-- member has an address (capture-address.ts), so a Contact keeps none and its removal has nothing to end. Held mails
-- and noted mails go with the address.

-- No longer a member: the person's address there is deleted, also when a Contact of theirs stays. A new invitation
-- brings none back.
create or replace function end_capture_addresses() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from capture_addresses a where a.workspace_id = old.workspace_id and a.person_id = old.user_id;
  return old;
end $$;
revoke all on function end_capture_addresses() from public, anon, authenticated;
drop trigger contacts_end_capture_addresses on contacts;

-- Second, the inventory of what holds a person (spec 0071) takes these two for addresses by their names. Each is the
-- number of a capture_addresses row: no address and no person. Both rows go with that row when it is deleted.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('capture_mails', 'address_id', 'not_a_person', null),
  ('held_replies', 'capture_address_id', 'not_a_person', null);
