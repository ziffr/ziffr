-- Counts an assistant's requests to /mcp, per Assistant Connection (spec 0023, GLOSSARY: MCP Server), in windows of a
-- minute, before anything else is looked up for them. One row per connection (or per key made before connections);
-- no address, no words of the request.
create table assistant_request_counts (
  subject text primary key,
  window_started timestamptz not null default now(),
  requests int not null default 1
);
alter table assistant_request_counts enable row level security;

-- Counts one request made with a live access token and answers 0 when it is within `p_limit` a minute, else the
-- seconds until the window ends. A refused request does not extend the window. An unknown or expired token counts
-- nothing and answers 0: the door refuses it. One statement does the counting, so requests at once are all counted.
create or replace function claim_assistant_request(p_token_hash text, p_limit int)
returns int language plpgsql security definer set search_path = public as $$
declare
  who text;
  started timestamptz;
  made int;
begin
  select coalesce(t.connection_id::text, k.connection_id::text, 'key:' || t.access_key_id) into who
    from assistant_tokens t left join access_keys k on k.id = t.access_key_id
    where t.token_hash = p_token_hash and t.kind = 'access' and t.expires_at > now();
  if who is null then return 0; end if;
  insert into assistant_request_counts as c (subject) values (who)
    on conflict (subject) do update set
      window_started = case when c.window_started <= now() - interval '1 minute' then now() else c.window_started end,
      requests = case when c.window_started <= now() - interval '1 minute' then 1 else least(c.requests, p_limit) + 1 end
    returning c.window_started, c.requests into started, made;
  if made <= p_limit then return 0; end if;
  return greatest(1, ceil(extract(epoch from started + interval '1 minute' - now())))::int;
end;
$$;
revoke execute on function claim_assistant_request(text, int) from public, anon, authenticated;
grant execute on function claim_assistant_request(text, int) to service_role;
