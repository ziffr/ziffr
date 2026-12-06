-- View Link and Invitation secrets are stored hashed (ticket #2088; GLOSSARY: View Link, Invitation), as Calendar Links
-- already are: a copy of the database no longer holds an address that opens a link. Existing links keep working,
-- because the address a visitor holds hashes to the value stored here. The plain column is emptied; it stays (empty)
-- for one release so a server still running the old code during a rolling deploy can insert, and a trigger turns any
-- secret it inserts into its hash at once.
alter table view_links add column token_hash text;
alter table invitations add column token_hash text;

-- The plain column must allow empty before it is emptied.
alter table view_links alter column token drop not null;
alter table invitations alter column token drop not null;

do $$
begin
  -- Rows of the demo are touched too (their links); the demo guard needs to know this is not a visitor.
  perform set_config('ziffr.demo_seed', 'on', true);
  update view_links set token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex'), token = null where token is not null;
  update invitations set token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex'), token = null where token is not null;
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;

alter table view_links alter column token_hash set not null;
alter table invitations alter column token_hash set not null;
create unique index view_links_token_hash_key on view_links (token_hash);
create unique index invitations_token_hash_key on invitations (token_hash);

-- An insert that still carries the plain secret (an older server mid-deploy) is stored as its hash only.
create function link_token_to_hash() returns trigger language plpgsql as $$
begin
  if new.token is not null then
    new.token_hash := encode(sha256(convert_to(new.token, 'UTF8')), 'hex');
    new.token := null;
  end if;
  return new;
end $$;
create trigger view_links_token_hash before insert on view_links for each row execute function link_token_to_hash();
create trigger invitations_token_hash before insert on invitations for each row execute function link_token_to_hash();
