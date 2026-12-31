-- The hourly limit of a Spreadsheet Source (spec 0147) per person, beside the one per key. Counted over all their keys,
-- ended ones too, so that a new key does not start the person's hour again.
create function count_spreadsheet_call(p_prefix text, p_limit integer, p_person_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_person text;
  v_key_within boolean;
begin
  select s.person_id into v_person from spreadsheet_keys k join spreadsheet_sources s on s.id = k.source_id
  where k.prefix = p_prefix and k.revoked_at is null;
  if v_person is null then return false; end if;
  -- One count at a time for a person, however many keys call at once.
  perform pg_advisory_xact_lock(hashtextextended('spreadsheet-calls:' || v_person, 0));
  update spreadsheet_keys k set
    window_calls = case when k.window_started_at > now() - interval '1 hour' then least(k.window_calls + 1, p_limit + 1) else 1 end,
    window_started_at = case when k.window_started_at > now() - interval '1 hour' then k.window_started_at else now() end
  where k.prefix = p_prefix and k.revoked_at is null
  returning k.window_calls <= p_limit into v_key_within;
  return coalesce(v_key_within, false) and p_person_limit >= (
    select coalesce(sum(k.window_calls), 0) from spreadsheet_keys k join spreadsheet_sources s on s.id = k.source_id
    where s.person_id = v_person and k.window_started_at > now() - interval '1 hour'
  );
end;
$$;
revoke all on function count_spreadsheet_call(text, integer, integer) from public, anon, authenticated;
grant execute on function count_spreadsheet_call(text, integer, integer) to service_role;
drop function count_spreadsheet_key_call(text, integer);
