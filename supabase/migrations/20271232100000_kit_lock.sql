-- The trial and lock of a priced partner solution (spec 0006; GLOSSARY: Trial, Locked, Unlock Code, Starter Kit). A priced
-- kit has a trial; after its last open day, and without a code that holds, nothing of the kit can be changed. The core
-- refuses in words first; these triggers are the guarantee for every route that writes (screens, Feeds, API, MCP,
-- imports, approvals, calculations, chat). Reading and deleting stay possible. Add-only; no demo row is touched.

-- When an Organisation first installed a priced kit: installing it again, or in another Workspace of it, starts no new trial.
create table kit_trials (
  organisation_id uuid not null references organisations(id) on delete cascade,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  trial_last_day date not null,
  primary key (organisation_id, pack_id)
);

-- One row per Workspace of an installed priced kit. Kept when the kit is uninstalled: what it made stays locked.
create table kit_terms (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  name text not null check (char_length(name) between 1 and 200),
  price_text text not null default '' check (char_length(price_text) <= 200),
  price_description text not null default '' check (char_length(price_description) <= 1000),
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and octet_length(links::text) <= 65536),
  trial_last_day date not null,
  -- The last day it is open: the trial's, or the day the entered code holds to ('infinity' for one with no end).
  open_until date not null,
  unlocked boolean not null default false,
  primary key (workspace_id, pack_id)
);

-- What a priced kit made. No foreign key to the thing: one deleted stays named and is never reused (serial ids).
create table kit_objects (
  kind text not null check (kind in ('metric', 'dashboard', 'deck', 'workflow')),
  object_id bigint not null,
  workspace_id uuid not null,
  pack_id text not null,
  lineage_id uuid,
  primary key (kind, object_id),
  foreign key (workspace_id, pack_id) references kit_terms (workspace_id, pack_id) on delete cascade
);
create index kit_objects_workspace on kit_objects (workspace_id, pack_id);
create index kit_objects_lineage on kit_objects (lineage_id);

do $$
declare t text;
begin
  foreach t in array array['kit_trials', 'kit_terms', 'kit_objects'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
  end loop;
end $$;
select attach_demo_guard('kit_terms');
select attach_demo_guard('kit_objects');
insert into demo_closed_tables (table_name, reason) values
  ('kit_terms', 'The demo installs no priced kit.'),
  ('kit_objects', 'The demo installs no priced kit.'),
  ('kit_trials', 'The demo installs no priced kit.')
on conflict (table_name) do nothing;

create function kit_today(p_workspace uuid) returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select time_zone from workspaces where id = p_workspace), 'UTC'))::date
$$;

create function kit_locked(p_kind text, p_id bigint) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from kit_objects o join kit_terms t using (workspace_id, pack_id)
                  where o.kind = p_kind and o.object_id = p_id and t.open_until < kit_today(o.workspace_id))
$$;

create function kit_refuse() returns void language plpgsql set search_path = public as $$
begin
  raise exception 'This belongs to a kit that is locked.' using errcode = 'ZF423';
end $$;

-- Registers one thing as the kit's.
create function kit_object_add(p_kind text, p_id bigint, p_workspace uuid, p_pack text) returns void
language plpgsql security definer set search_path = public as $$
declare lineage uuid;
begin
  execute format('select lineage_id from %I where id = $1 and workspace_id = $2', p_kind || 's') into lineage using p_id, p_workspace;
  if lineage is null then return; end if;
  insert into kit_objects (kind, object_id, workspace_id, pack_id, lineage_id) values (p_kind, p_id, p_workspace, p_pack, lineage)
    on conflict (kind, object_id) do nothing;
end $$;

-- What a priced kit's install in this Workspace has made so far: its Metric Catalog's Metrics and what Set up recorded.
create function kit_objects_gather(p_workspace uuid, p_pack text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select 'metric'::text as kind, m.id::bigint as id from metrics m join catalog_metrics c on c.id = m.from_catalog_id
      join pack_installs i on i.id = c.pack_install_id
     where m.workspace_id = p_workspace and i.workspace_id = p_workspace and i.pack_id = p_pack
    union
    select s.kind, s.object_id from pack_setup_items s join pack_setups p on p.id = s.setup_id
      join pack_installs i on i.id = p.install_id
     where s.workspace_id = p_workspace and i.pack_id = p_pack
  loop
    perform kit_object_add(r.kind, r.id, p_workspace, p_pack);
  end loop;
end $$;

-- Starts the trial (or takes up the Organisation's earlier one) in the Workspaces of an install.
create function kit_terms_start(p_workspaces uuid[], p_pack text, p_name text, p_price text, p_description text, p_links jsonb, p_days int)
returns void language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  org uuid;
  last_day date;
begin
  foreach ws in array p_workspaces loop
    select organisation_id into org from workspaces where id = ws;
    last_day := kit_today(ws) + greatest(0, least(365, p_days)) - 1;
    if org is not null then
      insert into kit_trials (organisation_id, pack_id, trial_last_day) values (org, p_pack, last_day) on conflict do nothing;
      select trial_last_day into last_day from kit_trials where organisation_id = org and pack_id = p_pack;
    end if;
    insert into kit_terms (workspace_id, pack_id, name, price_text, price_description, links, trial_last_day, open_until)
      values (ws, p_pack, p_name, p_price, p_description, p_links, last_day, last_day)
      on conflict (workspace_id, pack_id) do update set name = excluded.name, price_text = excluded.price_text,
        price_description = excluded.price_description, links = excluded.links;
    perform kit_objects_gather(ws, p_pack);
  end loop;
end $$;

-- Later makings: a Metric from the kit's Catalog entry, and a copy (same lineage, as a Promotion makes) of a kit thing.
create function kit_object_made() returns trigger language plpgsql security definer set search_path = public as $$
declare
  kind text := tg_argv[0];
  pack text;
begin
  -- Nested: only a Metric's row has the column.
  if kind = 'metric' then
    if new.from_catalog_id is not null then
      select t.pack_id into pack from catalog_metrics c join pack_installs i on i.id = c.pack_install_id
        join kit_terms t on t.workspace_id = i.workspace_id and t.pack_id = i.pack_id
       where c.id = new.from_catalog_id and i.workspace_id = new.workspace_id;
    end if;
  end if;
  if pack is null and new.lineage_id is not null then
    -- The copy in another Workspace of the same Organisation takes the terms with it.
    insert into kit_terms (workspace_id, pack_id, name, price_text, price_description, links, trial_last_day, open_until)
      select new.workspace_id, t.pack_id, t.name, t.price_text, t.price_description, t.links, t.trial_last_day, t.open_until
        from kit_objects o join kit_terms t using (workspace_id, pack_id)
        join workspaces a on a.id = o.workspace_id join workspaces b on b.id = new.workspace_id and b.organisation_id = a.organisation_id
       where o.lineage_id = new.lineage_id and o.kind = tg_argv[0] limit 1
      on conflict do nothing;
    select o.pack_id into pack from kit_objects o join workspaces a on a.id = o.workspace_id
      join workspaces b on b.id = new.workspace_id and b.organisation_id = a.organisation_id
     where o.lineage_id = new.lineage_id and o.kind = tg_argv[0] limit 1;
  end if;
  if pack is not null then perform kit_object_add(kind, new.id, new.workspace_id, pack); end if;
  return null;
end $$;
create trigger kit_object_made after insert on metrics for each row execute function kit_object_made('metric');
create trigger kit_object_made after insert on dashboards for each row execute function kit_object_made('dashboard');
create trigger kit_object_made after insert on decks for each row execute function kit_object_made('deck');
create trigger kit_object_made after insert on workflows for each row execute function kit_object_made('workflow');

create function kit_setup_item_made() returns trigger language plpgsql security definer set search_path = public as $$
declare pack text;
begin
  select t.pack_id into pack from pack_setups p join pack_installs i on i.id = p.install_id
    join kit_terms t on t.workspace_id = i.workspace_id and t.pack_id = i.pack_id where p.id = new.setup_id;
  if pack is not null then perform kit_object_add(new.kind, new.object_id, new.workspace_id, pack); end if;
  return null;
end $$;
create trigger kit_setup_item_made after insert on pack_setup_items for each row execute function kit_setup_item_made();

-- Rows that hang on a Metric (values, held values, Raw Records, targets and projections, forecasts, Tasks): none is
-- added, changed or removed while it is locked. A removal that comes with the Metric or the Workspace going is allowed.
-- On only inside the two removal functions below, and only until their transaction ends.
create function kit_releasing() returns boolean language sql stable set search_path = public as $$
  select coalesce(current_setting('ziffr.kit_removing', true), '') = 'on'
$$;

create function kit_guard_metric_rows() returns trigger language plpgsql security definer set search_path = public as $$
declare
  metric bigint := case when tg_op = 'DELETE' then old.metric_id else new.metric_id end;
begin
  if metric is null or not kit_locked('metric', metric) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- Removing the kit's Metric stays possible: the core marks it just before it takes the values out.
  if tg_op = 'DELETE' and kit_releasing() then
    return old;
  end if;
  if tg_op = 'DELETE' and (not exists (select 1 from metrics where id = old.metric_id)
      or not exists (select 1 from workspaces w join metrics m on m.workspace_id = w.id where m.id = old.metric_id)) then
    return old;
  end if;
  perform kit_refuse();
  return null;
end $$;
create trigger kit_guard before insert or delete or update of value, value_sealed, period_start, metric_id on observations
  for each row execute function kit_guard_metric_rows();
create trigger kit_guard before insert or delete or update of value, value_sealed, period_start, metric_id, state on raw_records
  for each row execute function kit_guard_metric_rows();
create trigger kit_guard before insert or delete or update of state, note, metric_id on period_states
  for each row execute function kit_guard_metric_rows();
create trigger kit_guard before insert or delete or update on series_values
  for each row execute function kit_guard_metric_rows();
create trigger kit_guard before insert or delete or update of value, value_sealed, period_start, metric_id on forecasts
  for each row execute function kit_guard_metric_rows();

-- The definition of a kit Metric. Hiding (archive), handing over and housekeeping columns are not the definition.
create function kit_guard_self() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not kit_locked(tg_argv[0], new.id) or kit_releasing() then return new; end if;
  -- A lock never blocks a removal: an emptied reference passes when the Workflow or Theme it named is really gone, and
  -- automatic Snapshots may be switched off (a hand-over does that).
  if exists (select 1 from jsonb_each(to_jsonb(new)) e where e.value is distinct from to_jsonb(old) -> e.key and e.key <> 'updated_at'
      and not (e.value = 'null'::jsonb and (e.key = 'snapshot_every' or
        (e.key = 'workflow_id' and not exists (select 1 from workflows where id = (to_jsonb(old) ->> 'workflow_id')::bigint))
        or (e.key = 'theme_id' and not exists (select 1 from themes where id = (to_jsonb(old) ->> 'theme_id')::bigint))))) then
    perform kit_refuse();
  end if;
  return new;
end $$;
create trigger kit_guard before update of name, description, unit, unit_position, format, decimals, period, submission_rule,
  polarity, target_min, target_max, target_min_sealed, target_max_sealed, sources, formula, aggregation,
  in_period_aggregation, workflow_id, allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed, kind, scale,
  calculation_note, ask_note, other_names, attainment_method, accepts_future, total_targets on metrics
  for each row execute function kit_guard_self('metric');
create trigger kit_guard before update of name, theme_id, kind, intro, snapshot_every, snapshot_wait_days, font_set on dashboards
  for each row execute function kit_guard_self('dashboard');
create trigger kit_guard before update of name, document, theme_id, footer, font_set on decks
  for each row execute function kit_guard_self('deck');

-- A Workflow without the people it names. Removing a member rewrites those, locked or not; nothing else may change.
create function kit_workflow_content(config jsonb) returns jsonb language sql immutable set search_path = public as $$
  select case when jsonb_typeof(config -> 'steps') = 'array' then jsonb_set(config, '{steps}', (
    select coalesce(jsonb_agg(s - 'assignee' - 'standIn' - 'standIns' - 'people' - 'approvers' order by n), '[]'::jsonb)
      from jsonb_array_elements(config -> 'steps') with ordinality as t(s, n))) else config end
$$;
create function kit_guard_workflow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if kit_locked('workflow', new.id) and (new.name is distinct from old.name
      or kit_workflow_content(new.config) is distinct from kit_workflow_content(old.config)) then
    perform kit_refuse();
  end if;
  return new;
end $$;
create trigger kit_guard before update of name, config on workflows for each row execute function kit_guard_workflow();

-- Widgets of a kit Dashboard. Removing the Dashboard takes them along.
create function kit_guard_widgets() returns trigger language plpgsql security definer set search_path = public as $$
declare
  board bigint := case when tg_op = 'DELETE' then old.dashboard_id else new.dashboard_id end;
begin
  -- A Metric that is deleted drops out of the Widgets that showed it: removal stays possible.
  if tg_op = 'UPDATE' and new.metric_ids <@ old.metric_ids and cardinality(new.metric_ids) < cardinality(old.metric_ids)
     and new.dashboard_id = old.dashboard_id then
    return new;
  end if;
  if board is not null and kit_locked('dashboard', board) and not (tg_op <> 'INSERT' and kit_releasing())
     and not (tg_op = 'DELETE' and not exists (select 1 from dashboards where id = board)) then
    perform kit_refuse();
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger kit_guard before insert or delete or update of dashboard_id, template, metric_ids, settings, title, x, y, w, h on widgets for each row execute function kit_guard_widgets();

revoke all on function kit_today(uuid), kit_locked(text, bigint), kit_refuse(), kit_object_add(text, bigint, uuid, text),
  kit_objects_gather(uuid, text), kit_terms_start(uuid[], text, text, text, text, jsonb, int), kit_object_made(),
  kit_setup_item_made(), kit_guard_metric_rows(), kit_guard_self(), kit_guard_widgets() from public, anon, authenticated;
grant execute on function kit_locked(text, bigint), kit_terms_start(uuid[], text, text, text, text, jsonb, int) to service_role;

-- A priced Starter Kit never stands installed or updated without its terms: the core puts them into the manifest of
-- every priced version, and they are taken up in the same transaction, once everything the kit brings is made.
create function kit_terms_from_install() returns trigger language plpgsql security definer set search_path = public as $$
declare t jsonb := new.manifest -> 'kit_terms';
begin
  if t is not null then
    perform kit_terms_start(array[new.workspace_id], new.pack_id, t ->> 'name', t ->> 'price_text', t ->> 'price_description', t -> 'links', (t ->> 'days')::int);
  end if;
  return null;
end $$;
create constraint trigger kit_terms_from_install after insert or update of manifest on pack_installs
  deferrable initially deferred for each row execute function kit_terms_from_install();
revoke all on function kit_terms_from_install(), kit_releasing(), kit_workflow_content(jsonb), kit_guard_workflow() from public, anon, authenticated;

-- The only two ways past the lock, both removals and neither able to add a row.
create function kit_delete_rows(p_workspace uuid, p_metric bigint, p_table text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_table not in ('forecasts', 'observations') then raise exception 'unknown table'; end if;
  perform set_config('ziffr.kit_removing', 'on', true);
  execute format('delete from %I where workspace_id = $1 and metric_id = $2', p_table) using p_workspace, p_metric;
  perform set_config('ziffr.kit_removing', '', true);
end $$;

-- Takes Metrics off one Dashboard or Deck: p_widgets is [{id, metric_ids}], null metric_ids removing the Widget.
create function kit_trim(p_workspace uuid, p_widgets jsonb, p_deck bigint, p_document jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare item jsonb;
begin
  perform set_config('ziffr.kit_removing', 'on', true);
  for item in select * from jsonb_array_elements(coalesce(p_widgets, '[]'::jsonb)) loop
    if jsonb_typeof(item -> 'metric_ids') = 'array' then
      update widgets set metric_ids = array(select jsonb_array_elements_text(item -> 'metric_ids')::int)
        where id = (item ->> 'id')::bigint and workspace_id = p_workspace;
    else
      delete from widgets where id = (item ->> 'id')::bigint and workspace_id = p_workspace;
    end if;
  end loop;
  if p_deck is not null then
    update decks set document = p_document where id = p_deck and workspace_id = p_workspace;
  end if;
  perform set_config('ziffr.kit_removing', '', true);
end $$;

-- A copy of a kit thing is a kit thing, under the same terms, though its lineage is its own.
create function kit_object_copy(p_kind text, p_from bigint, p_to bigint) returns void
language plpgsql security definer set search_path = public as $$
declare o kit_objects;
begin
  select * into o from kit_objects where kind = p_kind and object_id = p_from;
  if found then perform kit_object_add(p_kind, p_to, o.workspace_id, o.pack_id); end if;
end $$;
revoke all on function kit_delete_rows(uuid, bigint, text), kit_trim(uuid, jsonb, bigint, jsonb), kit_object_copy(text, bigint, bigint) from public, anon, authenticated;
grant execute on function kit_delete_rows(uuid, bigint, text), kit_trim(uuid, jsonb, bigint, jsonb), kit_object_copy(text, bigint, bigint) to service_role;
