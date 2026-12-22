-- Teams and WhatsApp as ways to oneself in a Practice Workspace, and Slack on the install the person already has
-- (spec 0063). A Practice Workspace borrows the chat connection of a real Workspace of its person (home_workspace_id)
-- and links only the person's own account to it, by a code. Nothing here lets a message reach anyone but that account:
-- the sends are allowed only to the destination recorded for the way, as for Telegram and Slack before.
-- No demo rows are touched.

-- 1. The ways: the two new ones, and which real Workspace's connection a way borrows.
alter table practice_ways drop constraint if exists practice_ways_way_check;
alter table practice_ways add constraint practice_ways_way_check check (way in ('email', 'slack', 'telegram', 'teams', 'whatsapp'));
alter table practice_ways add column if not exists home_workspace_id uuid references workspaces(id) on delete set null;

-- Sample messages are counted by the way they go by, so the two new ways may be counted too.
alter table test_message_sends drop constraint if exists test_message_sends_way_check;
alter table test_message_sends add constraint test_message_sends_way_check check (way in ('email', 'slack', 'telegram', 'teams', 'whatsapp'));

-- 2. What a Practice Workspace may hold. The allowances are the ones before, with the Teams and WhatsApp lines added.
create or replace function practice_allows(p_table text, p_row jsonb) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      -- Links and Webhooks the person made themselves.
      when p_table = 'view_links' then p_row->>'created_by' = w.practice_for
      when p_table = 'calendar_links' then p_row->>'person_id' = w.practice_for
      when p_table = 'spreadsheet_links' then p_row->>'person_id' = w.practice_for
      when p_table = 'webhooks' then p_row->>'created_by' = w.practice_for and coalesce(p_row->>'owner_id', w.practice_for) = w.practice_for
      when p_table = 'webhook_sends' then exists (select 1 from webhooks h where h.id = (p_row->>'webhook_id')::uuid and h.workspace_id = w.id and h.created_by = w.practice_for)
      -- A message to the person themself, by a way they switched on. Never to anyone else, whatever the way.
      when p_table = 'deliveries' then p_row->>'recipient_id' = w.practice_for and practice_way_on(w.id, p_row->>'connector')
      -- A send is counted only for a Delivery to the person themself, going to the very destination recorded.
      when p_table = 'email_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'email' and y.address_key = p_row->>'address_key')
      when p_table = 'slack_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'slack' and y.destination = lower(p_row->>'recipient_key')
          and split_part(y.destination, ':', 1) = lower(p_row->>'team_id'))
      when p_table = 'telegram_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'telegram' and y.destination = p_row->>'chat_id')
      when p_table = 'teams_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and p_row->>'recipient_id' = w.practice_for and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'teams' and y.destination = lower(p_row->>'recipient_key')
          and split_part(y.destination, ':', 1) = lower(p_row->>'tenant_id'))
      when p_table = 'whatsapp_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'whatsapp' and y.destination = lower(p_row->>'recipient_mark'))
      when p_table in ('slack_installations', 'slack_install_states') then practice_way_on(w.id, 'slack')
      -- Only their own account, linked with their own code: never one found by an address.
      when p_table = 'slack_links' then practice_way_on(w.id, 'slack') and p_row->>'person_id' = w.practice_for and p_row->>'matched_by' = 'code'
      when p_table = 'slack_link_codes' then practice_way_on(w.id, 'slack') and p_row->>'person_id' = w.practice_for
      when p_table = 'telegram_workspaces' then practice_way_on(w.id, 'telegram')
      when p_table in ('telegram_links', 'telegram_link_codes') then practice_way_on(w.id, 'telegram') and p_row->>'person_id' = w.practice_for
      -- Teams: the organisation of the home Workspace is copied (no secret in it), the person links only their own account by a code.
      when p_table = 'teams_connections' then practice_way_on(w.id, 'teams') and p_row->>'connected_by' = w.practice_for
        and exists (select 1 from practice_ways y join teams_connections c on c.workspace_id = y.home_workspace_id
          where y.workspace_id = w.id and y.way = 'teams' and c.tenant_id = p_row->>'tenant_id')
      when p_table = 'teams_links' then practice_way_on(w.id, 'teams') and p_row->>'person_id' = w.practice_for and p_row->>'matched_by' = 'code'
      when p_table = 'teams_link_codes' then practice_way_on(w.id, 'teams') and p_row->>'person_id' = w.practice_for and p_row->>'kind' = 'member'
      -- WhatsApp: the connection is borrowed, so no row of its own; only the person's own number, linked by a code.
      when p_table in ('whatsapp_links', 'whatsapp_link_codes', 'whatsapp_opt_outs') then practice_way_on(w.id, 'whatsapp') and p_row->>'person_id' = w.practice_for
        and (p_table <> 'whatsapp_link_codes' or p_row->>'kind' = 'member')
      else false
    end
    from workspaces w
    where w.id = (p_row->>'workspace_id')::uuid and w.practice_for is not null
  ), false)
$$;

-- 3. The chat account a way reaches is the first one linked after it was switched on (as for Telegram and Slack).
create or replace function practice_way_bind() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'telegram_links' then
    update practice_ways set destination = new.chat_id::text where workspace_id = new.workspace_id and way = 'telegram' and destination is null;
  elsif tg_table_name = 'teams_links' then
    if new.matched_by = 'code' then
      update practice_ways set destination = lower(new.tenant_id || ':' || new.teams_user_id) where workspace_id = new.workspace_id and way = 'teams' and destination is null;
    end if;
  elsif tg_table_name = 'whatsapp_links' then
    update practice_ways set destination = lower(new.wa_index) where workspace_id = new.workspace_id and way = 'whatsapp' and destination is null;
  else
    update practice_ways set destination = lower(new.team_id || ':' || new.slack_user_id) where workspace_id = new.workspace_id and way = 'slack' and destination is null;
  end if;
  return null;
end $$;
create trigger practice_way_bind after insert or update on teams_links for each row execute function practice_way_bind();
create trigger practice_way_bind after insert or update on whatsapp_links for each row execute function practice_way_bind();
revoke execute on function practice_way_bind() from public, anon, authenticated;
