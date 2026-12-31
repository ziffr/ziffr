-- The hourly upload limit of a person (spec 0147), in every Workspace together, is counted on the person: summed over
-- their keys, as in 20271281600000, deleting a Spreadsheet Source took its calls with it and started the hour again.
alter table profiles
  add column spreadsheet_window_started_at timestamptz,
  add column spreadsheet_window_calls integer not null default 0;

create or replace function count_spreadsheet_call(p_prefix text, p_limit integer, p_person_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_person text;
  v_key_within boolean;
  v_person_within boolean;
begin
  select s.person_id into v_person from spreadsheet_keys k join spreadsheet_sources s on s.id = k.source_id
  where k.prefix = p_prefix and k.revoked_at is null;
  if v_person is null then return false; end if;
  update spreadsheet_keys k set
    window_calls = case when k.window_started_at > now() - interval '1 hour' then least(k.window_calls + 1, p_limit + 1) else 1 end,
    window_started_at = case when k.window_started_at > now() - interval '1 hour' then k.window_started_at else now() end
  where k.prefix = p_prefix and k.revoked_at is null
  returning k.window_calls <= p_limit into v_key_within;
  -- The row lock of the update makes this one count at a time for a person.
  update profiles p set
    spreadsheet_window_calls = case when p.spreadsheet_window_started_at > now() - interval '1 hour' then least(p.spreadsheet_window_calls + 1, p_person_limit + 1) else 1 end,
    spreadsheet_window_started_at = case when p.spreadsheet_window_started_at > now() - interval '1 hour' then p.spreadsheet_window_started_at else now() end
  where p.id = v_person
  returning p.spreadsheet_window_calls <= p_person_limit into v_person_within;
  return coalesce(v_key_within, false) and coalesce(v_person_within, false);
end;
$$;
revoke all on function count_spreadsheet_call(text, integer, integer) from public, anon, authenticated;
grant execute on function count_spreadsheet_call(text, integer, integer) to service_role;
