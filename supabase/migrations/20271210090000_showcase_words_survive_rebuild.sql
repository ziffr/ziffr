-- Access Words survive a reset or rebuild (spec 0098; GLOSSARY: Access Word). A rebuild deletes the made-up people and makes them
-- again with new ids, and the word went with the old id. A word now remembers its person's made-up address: the delete only
-- unlinks it (a word with no person opens nothing), and the Workspace of the same Showcase that is opened with a made-up person of
-- that address takes it back. Removing the Showcase still deletes its words: the
-- core's teardown does, and the database does when the Showcase's record goes ("Delete for good"). Add-only; no demo row is touched.

alter table showcase_access_words add column person_email text check (person_email is null or char_length(person_email) <= 320);
update showcase_access_words w set person_email = p.email from profiles p where p.id = w.person_id;

alter table showcase_access_words alter column person_id drop not null;
alter table showcase_access_words drop constraint showcase_access_words_person_id_fkey;
alter table showcase_access_words add constraint showcase_access_words_person_id_fkey
  foreign key (person_id) references profiles (id) on delete set null;

-- The address is taken from the person the word is made for, never from a caller.
create function showcase_access_word_address() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.person_email := (select p.email from profiles p where p.id = new.person_id);
  return new;
end $$;
create trigger showcase_access_word_address before insert on showcase_access_words
  for each row execute function showcase_access_word_address();

-- When a built Workspace opens for use, its Showcase's unlinked words go back to the made-up person of the same address. Only a
-- made-up person of this very Workspace, and only words of this Workspace's own Showcase.
create function showcase_access_words_relink() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update showcase_access_words w set person_id = p.id
    from profiles p
   where w.showcase_id = new.showcase_id and w.person_id is null
     and p.made_up_in = new.id and p.erased_at is null and lower(p.email) = lower(w.person_email);
  return null;
end $$;
create trigger showcase_access_words_relink after update of importing_at on workspaces
  for each row when (new.importing_at is null and new.showcase_id is not null)
  execute function showcase_access_words_relink();

-- A Showcase's record that goes takes its words with it: a later Showcase of the same id must not take them back.
create function showcase_access_words_gone() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from showcase_access_words where showcase_id = old.showcase_id;
  return null;
end $$;
create trigger showcase_access_words_gone after delete on showcases
  for each row execute function showcase_access_words_gone();

revoke execute on function showcase_access_word_address(), showcase_access_words_relink(), showcase_access_words_gone() from public, anon, authenticated;

-- The made-up address goes with its row, which erasing the person removes by `person_id`.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_access_words', 'person_email', 'erased', 'statement');
