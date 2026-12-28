-- The Feed Key a Feed Proposal's claim made (GLOSSARY: Feed Proposal, spec 0142): if the answer is lost, the person revokes
-- that key and may then ask for a new code.
alter table feed_proposals add column feed_key_id bigint references access_keys(id) on delete set null;
