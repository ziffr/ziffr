-- Feature Access grants carry the Catalogue version they came from (spec 0087 ticket 1A; GLOSSARY: Feature Access, Catalogue).
-- A grant (key, value, until, source, Catalogue version) is what Ziffr Cloud pushed: a Size's value, an account's or an
-- Organisation's override. Those rows already hold key, value and end date, so the smallest change is one nullable
-- catalogue_version on each, not a new table (a new table would also risk a second route into memberships/workspaces, which
-- PostgREST reads as a junction). null means pushed by an older caller that sent no version. Nothing here is demo data.
alter table feature_access_sizes add column catalogue_version integer check (catalogue_version is null or catalogue_version between 1 and 1000000000);
alter table feature_access_accounts add column catalogue_version integer check (catalogue_version is null or catalogue_version between 1 and 1000000000);
alter table feature_access_overrides add column catalogue_version integer check (catalogue_version is null or catalogue_version between 1 and 1000000000);
alter table feature_access_organisations add column catalogue_version integer check (catalogue_version is null or catalogue_version between 1 and 1000000000);
alter table feature_access_organisation_overrides add column catalogue_version integer check (catalogue_version is null or catalogue_version between 1 and 1000000000);

-- A push with a Catalogue version: the existing replace functions run, then the version is stamped, in the same transaction.
-- The earlier functions stay for any caller that has not moved; a push through them leaves the version null.
create function feature_access_set_size_catalogue(p_size text, p_values jsonb, p_catalogue integer) returns void
language plpgsql security invoker set search_path = public as $$
begin
  perform feature_access_set_size(p_size, p_values);
  update feature_access_sizes set catalogue_version = p_catalogue where size = p_size;
end $$;

create function feature_access_set_account_catalogue(p_person text, p_size text, p_overrides jsonb, p_catalogue integer) returns void
language plpgsql security invoker set search_path = public as $$
begin
  perform feature_access_set_account(p_person, p_size, p_overrides);
  update feature_access_accounts set catalogue_version = p_catalogue where person_id = p_person;
  update feature_access_overrides set catalogue_version = p_catalogue where person_id = p_person;
end $$;

create function feature_access_set_organisation_catalogue(p_organisation uuid, p_size text, p_overrides jsonb, p_catalogue integer) returns void
language plpgsql security invoker set search_path = public as $$
begin
  perform feature_access_set_organisation(p_organisation, p_size, p_overrides);
  update feature_access_organisations set catalogue_version = p_catalogue where organisation_id = p_organisation;
  update feature_access_organisation_overrides set catalogue_version = p_catalogue where organisation_id = p_organisation;
end $$;

revoke all on function feature_access_set_size_catalogue(text, jsonb, integer), feature_access_set_account_catalogue(text, text, jsonb, integer), feature_access_set_organisation_catalogue(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function feature_access_set_size_catalogue(text, jsonb, integer), feature_access_set_account_catalogue(text, text, jsonb, integer), feature_access_set_organisation_catalogue(uuid, text, jsonb, integer) to service_role;
