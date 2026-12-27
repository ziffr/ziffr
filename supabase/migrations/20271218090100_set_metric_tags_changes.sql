-- set_metric_tags also answers which Tags THIS call added and removed (spec 0138, ticket #3695): a bulk Undo then takes
-- back only what the batch did, never what someone else did at the same time. Otherwise unchanged.
create or replace function set_metric_tags(p_ws uuid, p_metric integer, p_by text, p_mode text, p_tags jsonb, p_allow_new boolean, p_max_metric integer, p_max_ws integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t jsonb;
  hit uuid;
  have uuid[];
  named uuid[] := '{}';
  ids uuid[];
  fresh jsonb := '[]'::jsonb;
  freed integer := 0;
begin
  -- Lock order everywhere: the Metric rows first (a Metric's delete holds its row, and its cascade then waits for the
  -- Workspace lock in tags_drop_unused), the Workspace's lock second, so the two never wait for each other.
  perform 1 from metrics where id = p_metric and workspace_id = p_ws for key share;
  perform pg_advisory_xact_lock(hashtext('tags:' || p_ws::text));
  if jsonb_typeof(p_tags) <> 'array' then raise exception 'Tags must be a list.'; end if;
  if p_mode not in ('set', 'add', 'remove') then raise exception 'Unknown mode.'; end if;
  if not exists (select 1 from metrics where id = p_metric and workspace_id = p_ws) then return jsonb_build_object('status', 'metric'); end if;
  select coalesce(array_agg(tag_id), '{}') into have from metric_tags where metric_id = p_metric and workspace_id = p_ws;
  for t in select * from jsonb_array_elements(p_tags) loop
    select id into hit from tags where workspace_id = p_ws and name_index in (select jsonb_array_elements_text(t -> 'indexes')) limit 1;
    if hit is null then
      if p_mode = 'remove' then continue; end if;
      if not p_allow_new then return jsonb_build_object('status', 'new'); end if;
      fresh := fresh || jsonb_build_array(t);
    elsif not hit = any (named) then
      named := array_append(named, hit);
    end if;
  end loop;
  if p_mode = 'remove' then
    ids := array(select x from unnest(have) x where not x = any (named));
  elsif p_mode = 'add' then
    ids := array(select distinct x from unnest(have || named) x);
  else
    ids := named;
  end if;
  if cardinality(ids) + jsonb_array_length(fresh) > p_max_metric then return jsonb_build_object('status', 'metric_limit'); end if;
  -- Tags this Metric has now, that it will not have and that no other Metric has, go with this call: room for new ones.
  select count(*) into freed from unnest(have) l where not l = any (ids)
    and not exists (select 1 from metric_tags o where o.tag_id = l and o.metric_id <> p_metric);
  if (select count(*) from tags where workspace_id = p_ws) - freed + jsonb_array_length(fresh) > p_max_ws then return jsonb_build_object('status', 'workspace_limit'); end if;
  for t in select * from jsonb_array_elements(fresh) loop
    insert into tags (id, workspace_id, name, name_index, created_by) values ((t ->> 'id')::uuid, p_ws, t ->> 'name', t ->> 'index', p_by);
    ids := array_append(ids, (t ->> 'id')::uuid);
  end loop;
  insert into metric_tags (metric_id, tag_id, workspace_id) select p_metric, i, p_ws from unnest(ids) i on conflict do nothing;
  delete from metric_tags where metric_id = p_metric and workspace_id = p_ws and not tag_id = any (ids);
  return jsonb_build_object('status', 'ok', 'ids', to_jsonb(ids),
    'added', to_jsonb(array(select x from unnest(ids) x where not x = any (have))),
    'removed', to_jsonb(array(select x from unnest(have) x where not x = any (ids))));
end $$;
