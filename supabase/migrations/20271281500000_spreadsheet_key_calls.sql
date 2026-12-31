-- The hourly limit of a Spreadsheet Source's key (spec 0147): the calls of the running hour, counted on the key.
alter table spreadsheet_keys
  add column window_started_at timestamptz,
  add column window_calls integer not null default 0;

-- Counts one call of a live key and says whether it is still within the limit, in one statement.
create function count_spreadsheet_key_call(p_prefix text, p_limit integer)
returns boolean language sql security definer set search_path = public as $$
  update spreadsheet_keys k set
    window_calls = case when k.window_started_at > now() - interval '1 hour' then least(k.window_calls + 1, p_limit + 1) else 1 end,
    window_started_at = case when k.window_started_at > now() - interval '1 hour' then k.window_started_at else now() end
  where k.prefix = p_prefix and k.revoked_at is null
  returning k.window_calls <= p_limit;
$$;
revoke all on function count_spreadsheet_key_call(text, integer) from public, anon, authenticated;
grant execute on function count_spreadsheet_key_call(text, integer) to service_role;
