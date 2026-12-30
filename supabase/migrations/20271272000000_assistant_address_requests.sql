-- Counts requests to /mcp (spec 0023, GLOSSARY: MCP Server) in windows of a minute: per Assistant Connection, before
-- anything else is looked up for them, or per Access Key once it is verified. One row per connection or key; no
-- address, no words of the request. A row not used for a day is deleted.
create table assistant_request_counts (
  subject text primary key,
  window_started timestamptz not null default now(),
  requests int not null default 1
);
alter table assistant_request_counts enable row level security;
revoke all on table assistant_request_counts from public, anon, authenticated;

-- Counts one request made with a live access token (`p_token_hash`) or with an Access Key the caller has verified
-- (`p_key_id`), and answers 0 when it is within `p_limit` a minute, else the seconds until the window ends. A refused
-- request does not extend the window. An unknown or expired token counts nothing and answers 0: the door refuses it.
-- One statement does the counting, so requests at once are all counted.
create or replace function claim_assistant_request(p_limit int, p_token_hash text default null, p_key_id bigint default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  who text;
  started timestamptz;
  made int;
begin
  if p_key_id is not null then
    who := 'key:' || p_key_id;
  else
    select coalesce(t.connection_id::text, k.connection_id::text, 'key:' || t.access_key_id) into who
      from assistant_tokens t left join access_keys k on k.id = t.access_key_id
      where t.token_hash = p_token_hash and t.kind = 'access' and t.expires_at > now();
  end if;
  if who is null then return 0; end if;
  insert into assistant_request_counts as c (subject) values (who)
    on conflict (subject) do update set
      window_started = case when c.window_started <= now() - interval '1 minute' then now() else c.window_started end,
      requests = case when c.window_started <= now() - interval '1 minute' then 1 else least(c.requests, p_limit) + 1 end
    returning c.window_started, c.requests into started, made;
  -- Swept only as a window starts; rows another request holds are left for later, so two sweeps never wait on each other.
  if made = 1 then
    delete from assistant_request_counts where subject in (
      select subject from assistant_request_counts where window_started < now() - interval '1 day' for update skip locked);
  end if;
  if made <= p_limit then return 0; end if;
  return greatest(1, ceil(extract(epoch from started + interval '1 minute' - now())))::int;
end;
$$;
revoke execute on function claim_assistant_request(int, text, bigint) from public, anon, authenticated;
grant execute on function claim_assistant_request(int, text, bigint) to service_role;
