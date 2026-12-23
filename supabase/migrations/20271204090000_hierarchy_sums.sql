-- Stored sums of a Hierarchy (spec 0131; ticket #3502). One row per upper item, number and period, replaced when
-- something below changes: no history. What needs working out is marked here by triggers, so no way of writing a
-- value, a decision or a move can forget it. The job hierarchy-sums works the marks off.

create table hierarchy_sums (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  item_id uuid not null references hierarchy_items (id) on delete cascade,
  number_id uuid not null references hierarchy_numbers (id) on delete cascade,
  period_start date not null,
  value numeric, -- sealed: empty once value_sealed holds it
  value_sealed text,
  count_in integer not null check (count_in > 0), -- how many items at the bottom have a value in
  count_of integer not null check (count_of >= count_in), -- how many there are
  -- The tree it was added up in (hierarchies.tree_version), and whether its parts have changed since: a stale sum is
  -- never shown.
  tree_version bigint not null default 0,
  stale boolean not null default false,
  unique (number_id, item_id, period_start)
);
create index hierarchy_sums_item on hierarchy_sums (item_id);
create index hierarchy_sums_workspace on hierarchy_sums (workspace_id);

create sequence if not exists hierarchy_sum_stamp;

-- "This item's figure for this period changed": work out what stands above it. `moved` is set when the tree itself
-- changed: the item is then worked out too, and no stored figure of the number is shown meanwhile, because it may hold
-- parts its readers can no longer see. A change renews the stamp, so a mark is only removed if nothing happened since.
create table hierarchy_sum_marks (
  workspace_id uuid not null references workspaces (id) on delete cascade,
  number_id uuid not null,
  item_id uuid not null,
  period_start date not null,
  moved boolean not null default false,
  -- A real move took an item from under this one, or put one there. Only then may a sum of condensed values be dropped.
  parts boolean not null default false,
  stamp bigint not null default nextval('hierarchy_sum_stamp'),
  primary key (number_id, item_id, period_start)
);
create index hierarchy_sum_marks_workspace on hierarchy_sum_marks (workspace_id);
create index hierarchy_sum_marks_stamp on hierarchy_sum_marks (stamp);

-- Places under a parent that appeared (+1) or went (-1). A save rewrites every place, so unchanged ones cancel out.
create table hierarchy_sum_moves (
  workspace_id uuid not null references workspaces (id) on delete cascade,
  hierarchy_id uuid not null references hierarchies (id) on delete cascade,
  item_id uuid not null,
  parent_id uuid not null,
  from_month date not null,
  last_month date,
  delta integer not null,
  -- The tree's version at the first change of this row: a sum written from then on may hold the moved state.
  first_stamp bigint not null,
  stamp bigint not null default nextval('hierarchy_sum_stamp'),
  unique nulls not distinct (item_id, parent_id, from_month, last_month)
);
create index hierarchy_sum_moves_workspace on hierarchy_sum_moves (workspace_id);

-- One run at a time per Workspace, or an older reading could be written over a newer one.
-- Raised by every change of a place, so that a sum is never written for a tree that is gone.
alter table hierarchies add column if not exists tree_version bigint not null default 0;

-- `token` names the run that holds the claim: a run whose time ran out and was taken over can neither write nor release.
create table hierarchy_sum_runs (
  workspace_id uuid primary key references workspaces (id) on delete cascade,
  token uuid not null,
  until timestamptz not null
);

-- The new claim's token, or null when another run holds the Workspace.
create function claim_hierarchy_sums(p_workspace uuid, p_seconds integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  insert into hierarchy_sum_runs (workspace_id, token, until) values (p_workspace, gen_random_uuid(), now() + make_interval(secs => p_seconds))
  on conflict (workspace_id) do update set token = excluded.token, until = excluded.until where hierarchy_sum_runs.until < now()
  returning token into t;
  return t;
end;
$$;
revoke all on function claim_hierarchy_sums(uuid, integer) from public, anon, authenticated;
grant execute on function claim_hierarchy_sums(uuid, integer) to service_role;

-- The periods a number has sums for: what a change of the tree can touch.
create function hierarchy_sum_periods(p_number uuid) returns setof date
language sql stable security definer set search_path = public as $$
  select distinct period_start from hierarchy_sums where number_id = p_number order by 1;
$$;
revoke all on function hierarchy_sum_periods(uuid) from public, anon, authenticated;
grant execute on function hierarchy_sum_periods(uuid) to service_role;

-- Every Workspace with something to work out.
create function hierarchy_sum_waiting() returns setof uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from hierarchy_sum_marks union select workspace_id from hierarchy_sum_moves;
$$;
revoke all on function hierarchy_sum_waiting() from public, anon, authenticated;
grant execute on function hierarchy_sum_waiting() to service_role;

-- Values. Only those of cells count; the Workspace check keeps a cascade that removes a Workspace from marking it.
create function mark_sum_values() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into hierarchy_sum_marks (workspace_id, number_id, item_id, period_start)
  select distinct m.workspace_id, m.hierarchy_number_id, m.hierarchy_item_id, r.period_start
  from changed r join metrics m on m.id = r.metric_id
  where m.hierarchy_item_id is not null and exists (select 1 from workspaces w where w.id = m.workspace_id)
  on conflict (number_id, item_id, period_start) do update set stamp = nextval('hierarchy_sum_stamp');
  return null;
end;
$$;
create trigger observations_sum_insert after insert on observations referencing new table as changed
  for each statement execute function mark_sum_values();
create trigger observations_sum_update after update on observations referencing new table as changed
  for each statement execute function mark_sum_values();
create trigger observations_sum_delete after delete on observations referencing old table as changed
  for each statement execute function mark_sum_values();

-- A value waiting for Approval or rejected is in no sum: marked when a period starts or stops being held.
create function mark_sum_decision() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  was boolean := false;
  is_now boolean := false;
  r record;
begin
  if tg_op <> 'INSERT' then was := old.state = 'approval' or old.rejected; r := old; end if;
  if tg_op <> 'DELETE' then is_now := new.state = 'approval' or new.rejected; r := new; end if;
  if was is distinct from is_now then
    insert into hierarchy_sum_marks (workspace_id, number_id, item_id, period_start)
    select m.workspace_id, m.hierarchy_number_id, m.hierarchy_item_id, r.period_start from metrics m
    where m.id = r.metric_id and m.hierarchy_item_id is not null and exists (select 1 from workspaces w where w.id = m.workspace_id)
    on conflict (number_id, item_id, period_start) do update set stamp = nextval('hierarchy_sum_stamp');
  end if;
  return null;
end;
$$;
create trigger period_states_sum after insert or update or delete on period_states
  for each row execute function mark_sum_decision();

-- What stands at and above an item, in the tree of one month.
create function hierarchy_sum_above(p_item uuid, p_month date) returns table (id uuid)
language sql stable security definer set search_path = public as $$
  with recursive up(id) as (
    select p_item
    union
    select m.parent_id from up join hierarchy_memberships m on m.item_id = up.id and m.parent_id is not null
      and m.from_month <= p_month and (m.last_month is null or m.last_month >= p_month)
  )
  select up.id from up;
$$;
revoke all on function hierarchy_sum_above(uuid, date) from public, anon, authenticated;

-- The sums a change under `p_parent` can reach: walked once per number and month that has sums, not once per sum.
create function hierarchy_sum_touched(p_hierarchy uuid, p_parent uuid) returns table (number_id uuid, month date, item_id uuid)
language sql stable security definer set search_path = public as $$
  select d.number_id, d.month, a.id
  from (select distinct s.number_id, date_trunc('month', s.period_start)::date as month from hierarchy_sums s
        where s.number_id in (select n.id from hierarchy_numbers n where n.hierarchy_id = p_hierarchy)) d
  cross join lateral hierarchy_sum_above(p_parent, d.month) a;
$$;
revoke all on function hierarchy_sum_touched(uuid, uuid) from public, anon, authenticated;

create function note_sum_move(p hierarchy_memberships, p_delta integer, p_version bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  net integer;
  first_at bigint;
begin
  if p.parent_id is null or not exists (select 1 from hierarchies h where h.id = p.hierarchy_id) then return; end if;
  insert into hierarchy_sum_moves (workspace_id, hierarchy_id, item_id, parent_id, from_month, last_month, delta, first_stamp)
  values (p.workspace_id, p.hierarchy_id, p.item_id, p.parent_id, p.from_month, p.last_month, p_delta, p_version)
  on conflict (item_id, parent_id, from_month, last_month)
    do update set delta = hierarchy_sum_moves.delta + p_delta, stamp = nextval('hierarchy_sum_stamp')
  returning delta, first_stamp into net, first_at;
  -- A row that nets to zero (moved and moved back) stays, for the job to look again. A sum written since the first of
  -- the cancelled moves may hold the moved state: it goes, also where its values are condensed.
  if net = 0 then
    delete from hierarchy_sums s using hierarchy_sum_touched(p.hierarchy_id, p.parent_id) t
    where s.number_id = t.number_id and s.item_id = t.item_id and date_trunc('month', s.period_start)::date = t.month
      and s.tree_version >= first_at;
  end if;
end;
$$;
revoke all on function note_sum_move(hierarchy_memberships, integer, bigint) from public, anon, authenticated;

create function mark_sum_places() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v bigint;
  r hierarchy_memberships;
begin
  -- An update that leaves the place as it was is no move.
  if tg_op = 'UPDATE' and (old.hierarchy_id, old.item_id, old.parent_id, old.from_month, old.last_month)
    is not distinct from (new.hierarchy_id, new.item_id, new.parent_id, new.from_month, new.last_month) then return null; end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  -- Locks the Hierarchy's row until the change is committed, which the writing of a sum waits for.
  update hierarchies set tree_version = nextval('hierarchy_sum_stamp') where id = r.hierarchy_id returning tree_version into v;
  if v is null then return null; end if;
  if tg_op <> 'INSERT' then perform note_sum_move(old, -1, v); end if;
  if tg_op <> 'DELETE' then perform note_sum_move(new, 1, v); end if;
  return null;
end;
$$;
create trigger hierarchy_memberships_sum after insert or update or delete on hierarchy_memberships
  for each row execute function mark_sum_places();

-- The sums whose parts a change touches are stale from the same moment, until the job has written them again. At the
-- end of the transaction, so that the tree it walks is the finished one.
create function stale_sum_places() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r hierarchy_memberships;
  side integer;
begin
  if tg_op = 'UPDATE' and (old.hierarchy_id, old.item_id, old.parent_id, old.from_month, old.last_month)
    is not distinct from (new.hierarchy_id, new.item_id, new.parent_id, new.from_month, new.last_month) then return null; end if;
  for side in 1..2 loop
    if side = 1 and tg_op <> 'INSERT' then r := old;
    elsif side = 2 and tg_op <> 'DELETE' then r := new;
    else continue; end if;
    if r.parent_id is null then continue; end if;
    update hierarchy_sums s set stale = true from hierarchy_sum_touched(r.hierarchy_id, r.parent_id) t
    where s.number_id = t.number_id and s.item_id = t.item_id and date_trunc('month', s.period_start)::date = t.month
      and t.month >= r.from_month and (r.last_month is null or t.month <= r.last_month);
  end loop;
  return null;
end;
$$;
create constraint trigger hierarchy_memberships_sum_stale after insert or update or delete on hierarchy_memberships
  deferrable initially deferred for each row execute function stale_sum_places();

-- Writes what the job worked out for one number and period, only if the tree is still the one it was worked out in
-- (false otherwise) and the run still holds its claim (null otherwise: a newer run may have written since).
-- `p_keep` are sums of condensed values whose parts are what they were: they cannot be added up again. They keep
-- their version, which says when they were last written.
create function write_hierarchy_sums(p_hierarchy uuid, p_version bigint, p_number uuid, p_period date, p_rows jsonb, p_gone uuid[], p_keep uuid[], p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  now_at bigint;
  ws uuid;
begin
  select tree_version, workspace_id into now_at, ws from hierarchies where id = p_hierarchy for share;
  if now_at is distinct from p_version then return false; end if;
  -- Held until the writing is committed, so no other run can take the claim over meanwhile.
  perform 1 from hierarchy_sum_runs where workspace_id = ws and token = p_token for share;
  if not found then return null; end if;
  insert into hierarchy_sums (workspace_id, item_id, number_id, period_start, value, value_sealed, count_in, count_of, tree_version, stale)
  select x.workspace_id, x.item_id, x.number_id, x.period_start, x.value, x.value_sealed, x.count_in, x.count_of, p_version, false
  from jsonb_to_recordset(p_rows) as x(workspace_id uuid, item_id uuid, number_id uuid, period_start date, value numeric, value_sealed text, count_in int, count_of int)
  on conflict (number_id, item_id, period_start) do update set value = excluded.value, value_sealed = excluded.value_sealed,
    count_in = excluded.count_in, count_of = excluded.count_of, tree_version = excluded.tree_version, stale = false;
  delete from hierarchy_sums where number_id = p_number and period_start = p_period and item_id = any(p_gone);
  update hierarchy_sums set stale = false where number_id = p_number and period_start = p_period and item_id = any(p_keep);
  return true;
end;
$$;
revoke all on function write_hierarchy_sums(uuid, bigint, uuid, date, jsonb, uuid[], uuid[], uuid) from public, anon, authenticated;
grant execute on function write_hierarchy_sums(uuid, bigint, uuid, date, jsonb, uuid[], uuid[], uuid) to service_role;

-- A number that stops being added up, or is removed, loses its sums; one that starts again is worked out from its values.
create function mark_sum_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  was boolean := old.rule = 'added_up' and old.removed_at is null;
  is_now boolean := new.rule = 'added_up' and new.removed_at is null;
begin
  if was and not is_now then
    delete from hierarchy_sums where number_id = new.id;
    delete from hierarchy_sum_marks where number_id = new.id;
  elsif is_now and not was then
    insert into hierarchy_sum_marks (workspace_id, number_id, item_id, period_start)
    select distinct m.workspace_id, new.id, m.hierarchy_item_id, o.period_start
    from metrics m join observations o on o.metric_id = m.id
    where m.hierarchy_number_id = new.id
    on conflict (number_id, item_id, period_start) do update set stamp = nextval('hierarchy_sum_stamp');
  end if;
  return null;
end;
$$;
create trigger hierarchy_numbers_sum after update on hierarchy_numbers
  for each row execute function mark_sum_number();

alter table hierarchy_sums enable row level security;
revoke all on table hierarchy_sums from public, anon, authenticated;
select attach_demo_guard('hierarchy_sums');
alter table hierarchy_sum_marks enable row level security;
revoke all on table hierarchy_sum_marks from public, anon, authenticated;
select attach_demo_guard('hierarchy_sum_marks');
alter table hierarchy_sum_moves enable row level security;
revoke all on table hierarchy_sum_moves from public, anon, authenticated;
select attach_demo_guard('hierarchy_sum_moves');
alter table hierarchy_sum_runs enable row level security;
revoke all on table hierarchy_sum_runs from public, anon, authenticated;
select attach_demo_guard('hierarchy_sum_runs');

insert into demo_closed_tables (table_name, reason) values
  ('hierarchy_sums', 'Hierarchies are not part of the demo.'),
  ('hierarchy_sum_marks', 'Hierarchies are not part of the demo.'),
  ('hierarchy_sum_moves', 'Hierarchies are not part of the demo.'),
  ('hierarchy_sum_runs', 'Hierarchies are not part of the demo.')
on conflict (table_name) do nothing;

-- Values entered before there were stored sums.
insert into hierarchy_sum_marks (workspace_id, number_id, item_id, period_start)
select distinct m.workspace_id, m.hierarchy_number_id, m.hierarchy_item_id, o.period_start
from metrics m join observations o on o.metric_id = m.id
join hierarchy_numbers n on n.id = m.hierarchy_number_id
where n.rule = 'added_up' and n.removed_at is null;

-- The sum's figure is sealed with the Workspace Key.
create or replace function seal_table(p_table text, out key text, out cols text[], out ncols text[], out extra text[], out scope text) language plpgsql immutable as $$
begin
  ncols := array[]::text[];
  extra := array[]::text[];
  case p_table
    when 'thread_messages' then key := 'id'; cols := array['body', 'correction_rows']; ncols := array['correction_value']; scope := 'workspace_id = $1';
    when 'actions' then key := 'id'; cols := array['question', 'breakdown_label']; scope := 'workspace_id = $1';
    when 'contacts' then key := 'person_id'; cols := array['email', 'slack_handle', 'phone']; scope := 'workspace_id = $1';
    when 'profiles' then key := 'id'; cols := array['name'];
      scope := 'role = ''Contact'' and (contact_workspace = $1 or (contact_workspace is null and id in (select c.person_id from contacts c where c.workspace_id = $1))) and not exists (select 1 from contacts o where o.person_id = profiles.id and o.workspace_id <> $1)';
    when 'deliveries' then key := 'id'; cols := array['subject', 'body']; scope := 'workspace_id = $1';
    -- A Prompt's text names the Metric it asks about.
    when 'prompts' then key := 'id'; cols := array['text']; scope := 'workspace_id = $1';
    when 'intake_log' then key := 'id'; cols := array['sender', 'raw', 'detail']; scope := 'workspace_id = $1';
    when 'audit_events' then key := 'id'; cols := array['object_name']; scope := 'workspace_id = $1';
    when 'alerts' then key := 'id'; cols := array['level']; scope := 'workspace_id = $1';
    when 'webhooks' then key := 'id'; cols := array['url', 'secret', 'secret_previous']; scope := 'workspace_id = $1';
    when 'webhook_external_ids' then key := 'id'; cols := array['external_id', 'url']; scope := 'workspace_id = $1';
    when 'dashboards' then key := 'id'; cols := array['intro']; scope := 'workspace_id = $1';
    when 'widgets' then key := 'id'; cols := array['title']; scope := 'workspace_id = $1';
    when 'metrics' then key := 'id'; cols := array['description', 'name', 'calculation_note', 'other_names']; ncols := array['target_min', 'target_max', 'allowed_min', 'allowed_max']; scope := 'workspace_id = $1';
    when 'condensed_values' then key := 'id'; cols := array['payload']; scope := 'workspace_id = $1';
    when 'breakdown_rows' then key := 'id'; cols := array['label']; ncols := array['value']; scope := 'workspace_id = $1';
    -- A history entry's label and value are sealed for the row they were copied from (row_id), older entries for their own id.
    when 'breakdown_history' then key := 'id'; cols := array['label']; ncols := array['value']; extra := array['row_id']; scope := 'workspace_id = $1';
    -- An imported value keeps who sent it, and who entered it for them, as sealed names (spec 0040, ticket 9; spec 0046).
    when 'observations' then key := 'id'; cols := array['submitted_by_name', 'entered_by_name']; ncols := array['value', 'original_value']; scope := 'workspace_id = $1';
    -- A history entry's number is sealed for the observation it was a value of.
    when 'forecasts' then key := 'id'; cols := array['breakdown', 'note', 'submitted_by_name', 'entered_by_name']; ncols := array['value']; scope := 'workspace_id = $1';
    when 'observation_history' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['observation_id']; scope := 'workspace_id = $1';
    when 'series_values' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['metric_id', 'kind', 'period_start']; scope := 'workspace_id = $1';
    -- A period's note, named by its Metric and period through the generated row_key.
    when 'period_states' then key := 'row_key'; cols := array['note']; scope := 'workspace_id = $1';
    -- A Slack connection's bot token, named by its Workspace, while it is sealed with the Workspace Key; one sealed under its Organisation (spec 0112) or revoked is not listed.
    when 'slack_installations' then key := 'workspace_id'; cols := array['bot_token']; scope := 'workspace_id = $1 and revoked_at is null and token_sealed_by = ''workspace''';
    -- A Tag's name (spec 0038), sealed with its blind index beside it.
    when 'tags' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A Repeat line's name in the record of a Set up (spec 0058).
    when 'pack_setup_lines' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A Value Note's words and the number it was said of (spec 0064).
    when 'value_notes' then key := 'id'; cols := array['words']; ncols := array['said_of']; scope := 'workspace_id = $1';
    -- A Pack Draft's document, as exact text, the Pack's name copied from it, its address on GitHub, and what it keeps
    -- of its publishing (spec 0073).
    when 'pack_drafts' then key := 'id'; cols := array['document', 'name', 'github_address', 'publishing', 'publish_status']; scope := 'workspace_id = $1';
    -- The words a Remembered Choice is for (spec 0077), found by their blind index (`words_index`).
    when 'remembered_choices' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- The words of a Kept Message (spec 0077). No blind index: the core compares a person's few rows once opened.
    when 'kept_messages' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- Release Lists (spec 0081): a list's name, a Recipient's address, and a Release's words and value, sealed for their row.
    when 'release_lists' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'release_list_recipients' then key := 'id'; cols := array['email']; scope := 'workspace_id = $1';
    when 'releases' then key := 'id'; cols := array['metric_name', 'reason', 'withdrawn_reason']; ncols := array['value']; scope := 'workspace_id = $1';
    -- A Publisher Domain claim (spec 0081): the domain and the challenge to be put in its DNS, sealed for their row.
    when 'publisher_domains' then key := 'id'; cols := array['domain', 'challenge']; scope := 'workspace_id = $1';
    -- A Workspace's WhatsApp connection (spec 0075): the app secret and the token, named by the Workspace like Slack's bot token.
    when 'whatsapp_connections' then key := 'workspace_id'; cols := array['app_secret', 'token']; scope := 'workspace_id = $1 and secrets_sealed_by = ''workspace''';
    -- Who is who in WhatsApp (spec 0075): a person's WhatsApp id and number, and a waiting confirmation's account and digits.
    when 'whatsapp_links' then key := 'id'; cols := array['wa_id', 'phone']; scope := 'workspace_id = $1';
    when 'whatsapp_link_codes' then key := 'code_hash'; cols := array['wa_id', 'phone', 'digits']; scope := 'workspace_id = $1';
    -- A Raw Record's number (spec 0110): sealed for the observation it was converted from (observation_id), else for its own id.
    when 'raw_records' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['observation_id']; scope := 'workspace_id = $1';
    -- An Own PowerPoint's file name and its bytes (spec 0118), readable by its uploader only.
    when 'own_powerpoints' then key := 'id'; cols := array['name', 'content', 'spots']; scope := 'workspace_id = $1';
    -- Ask Ziffr (spec 0119): a Workspace's Model Key, and the words of each question asked with it (spec 0119, Privacy).
    when 'workspace_model_keys' then key := 'workspace_id'; cols := array['model_key']; scope := 'workspace_id = $1';
    when 'ask_log' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- A Chat Proposal (spec 0123): what it will do and the state it showed, sealed for its row.
    when 'chat_proposals' then key := 'id'; cols := array['args', 'before']; scope := 'workspace_id = $1';
    -- Ask Ziffr's dialog (spec 0128): the words of a remembered turn.
    when 'ask_dialog_turns' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- The Inbox of a Practice Workspace (spec 0129): a message's subject and body as JSON, sealed for its row.
    when 'practice_inbox' then key := 'id'; cols := array['content']; scope := 'workspace_id = $1';
    -- A Hierarchy's name and a Hierarchy Item's name (spec 0131).
    when 'hierarchies' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'hierarchy_items' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'hierarchy_numbers' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A stored sum of a Hierarchy (spec 0131).
    when 'hierarchy_sums' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['item_id', 'number_id', 'period_start']; scope := 'workspace_id = $1';
    -- A Scheduled Export's storage login (spec 0132), named by the export.
    when 'export_destinations' then key := 'export_id'; cols := array['access_key_id', 'secret_key', 'sftp_account', 'sftp_password', 'sftp_key', 'sftp_passphrase']; scope := 'workspace_id = $1';
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;

create or replace function seal_counts(p_workspace uuid, p_current integer)
returns table(table_name text, column_name text, total bigint, plain bigint, old_version bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  tbl text;
  t record;
  c text;
  extra text;
begin
  foreach tbl in array array['thread_messages', 'actions', 'contacts', 'profiles', 'deliveries', 'prompts', 'intake_log', 'audit_events', 'alerts', 'webhooks', 'webhook_external_ids', 'dashboards', 'widgets', 'metrics', 'condensed_values', 'breakdown_rows', 'breakdown_history',
    'observations', 'observation_history', 'forecasts', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns', 'practice_inbox', 'hierarchies', 'hierarchy_items', 'hierarchy_numbers', 'hierarchy_sums', 'export_destinations'] loop
    select * into t from seal_table(tbl);
    foreach c in array t.cols loop
      table_name := tbl; column_name := c;
      extra := case
        when tbl = 'breakdown_rows' then ' or (label_index is null or coalesce(blind_index_version(label_index), 0) < $2)'
        when tbl = 'webhook_external_ids' and c = 'external_id' then ' or coalesce(blind_index_version(external_hash), 0) < $2'
        when tbl = 'tags' then ' or coalesce(blind_index_version(name_index), 0) < $2'
        when tbl = 'whatsapp_links' then ' or coalesce(blind_index_version(wa_index), 0) < $2'
        when tbl = 'remembered_choices' then ' or coalesce(blind_index_version(words_index), 0) < $2'
        when tbl = 'contacts' and c = 'email' then ' or (email is not null and coalesce(blind_index_version(email_index), 0) < $2)'
        when tbl = 'contacts' and c = 'slack_handle' then ' or (slack_handle is not null and coalesce(blind_index_version(slack_index), 0) < $2)'
        else '' end;
      -- The index of a value counts with the value: one where there is an index to check, else the value alone.
      execute format(
        'select count(%1$I), count(%1$I) filter (where not sealed_format(%1$I)), count(%1$I) filter (where sealed_version(%1$I) < $2%4$s) from %2$I where %3$s',
        c, tbl, t.scope, extra
      ) into total, plain, old_version using p_workspace, p_current;
      return next;
    end loop;
    foreach c in array t.ncols loop
      table_name := tbl; column_name := c;
      execute format(
        'select count(%1$I) + count(%2$I), count(%1$I), count(%2$I) filter (where sealed_version(%2$I) < $2) from %3$I where %4$s',
        c, c || '_sealed', tbl, t.scope
      ) into total, plain, old_version using p_workspace, p_current;
      return next;
    end loop;
    if tbl = 'audit_events' then
      table_name := tbl; column_name := 'details';
      select count(*), count(*) filter (where not sealed_details(details)),
             count(*) filter (where sealed_details(details) and sealed_version(details ->> 'sealed') < p_current)
        into total, plain, old_version from audit_events where workspace_id = p_workspace;
      return next;
    end if;
  end loop;
end;
$$;
