-- Webhooks held by the day's limit (spec 0148): the Owners are told once that day.
alter table webhook_send_days add column held_told_at timestamptz;

-- True for exactly one caller a day, and only when the Workspace's day is used up: the cap as take_webhook_send_slot
-- counts it, so a Personal Webhook held by its person's own cap tells nobody.
create function claim_webhook_held_notice(p_workspace uuid, p_cap int) returns boolean
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date; cap int; got int;
begin
  cap := p_cap - trial_spent_since(p_workspace, 'webhook', d::timestamp at time zone 'utc');
  insert into webhook_send_days (workspace_id, day, n) values (p_workspace, d, 0) on conflict (workspace_id, day) do nothing;
  update webhook_send_days set held_told_at = now() where workspace_id = p_workspace and day = d and held_told_at is null and n >= cap
  returning n into got;
  return got is not null;
end $$;
revoke execute on function claim_webhook_held_notice(uuid, int) from public, anon, authenticated;
grant execute on function claim_webhook_held_notice(uuid, int) to service_role;
