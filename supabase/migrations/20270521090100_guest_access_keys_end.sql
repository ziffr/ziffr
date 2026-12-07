-- A Guest has no Access Keys and no connected assistant (GLOSSARY: Access Key). Ends the ones Guests still hold, the way
-- revoking one does (packages/core, access-keys.ts): the key is revoked, its tokens and codes are forgotten, a
-- connection's default Workspace empties, and a connection with no live key left ends. Feed Keys act for their Feed and stay.
do $$
declare k record;
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  for k in
    update access_keys a set revoked_at = now() from memberships m
      where m.workspace_id = a.workspace_id and m.user_id = a.created_by and m.role = 'guest' and a.feed_id is null and a.revoked_at is null
      returning a.id, a.workspace_id, a.connection_id
  loop
    delete from assistant_tokens where access_key_id = k.id;
    delete from oauth_codes where access_key_id = k.id;
    if k.connection_id is not null then
      update assistant_connections set default_workspace_id = null where id = k.connection_id and default_workspace_id = k.workspace_id;
      if not exists (select 1 from access_keys where connection_id = k.connection_id and revoked_at is null) then
        perform end_assistant_connection(k.connection_id);
      end if;
    end if;
  end loop;
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;
