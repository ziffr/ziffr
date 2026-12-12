-- Assistant connection (GLOSSARY: Access Key): the database function also refuses a made-up person (Practice or
-- Showcase Visit). The core refuses first (assertNotMadeUp); this is the second wall, in case anything else ever calls
-- the function with the service role. The body is that of 20261220090000_assistant_connections.sql, plus the check.
create or replace function make_assistant_connection(
  p_workspace uuid, p_person text, p_client text, p_name text, p_prefix text, p_secret_hash text, p_scopes text[],
  p_expires_on date, p_code_hash text, p_redirect_uri text, p_code_challenge text, p_resource text)
returns bigint language plpgsql security definer set search_path = public as $$
declare key_id bigint;
begin
  if exists (select 1 from profiles where id = p_person and made_up_in is not null) then
    raise exception 'A made-up person cannot connect an assistant.';
  end if;
  insert into access_keys (workspace_id, created_by, name, prefix, secret_hash, scopes, expires_on, kind, oauth_client_id)
    values (p_workspace, p_person, p_name, p_prefix, p_secret_hash, p_scopes, p_expires_on, 'assistant', p_client)
    returning id into key_id;
  update oauth_clients set used_at = now() where id = p_client and used_at is null;
  insert into oauth_codes (code_hash, client_id, access_key_id, redirect_uri, code_challenge, resource, expires_at)
    values (p_code_hash, p_client, key_id, p_redirect_uri, p_code_challenge, p_resource, now() + interval '10 minutes');
  return key_id;
end $$;
