-- Promotion (GLOSSARY: Promotion; spec 0136): the write also refuses to delete, or to move to another period, a Metric
-- that holds anything kept by period (values, Condensed Values, targets, projections, Forecasts), and leaves a Tag that
-- a Metric carries by now.
create function public.promotion_metric_holds(p_metric int) returns boolean language sql stable security invoker set search_path = public as $$
  select exists (select 1 from observations where metric_id = p_metric) or exists (select 1 from series_values where metric_id = p_metric)
    or exists (select 1 from forecasts where metric_id = p_metric) or exists (select 1 from condensed_values where metric_id = p_metric)
$$;
revoke execute on function public.promotion_metric_holds(int) from public, anon, authenticated;
grant execute on function public.promotion_metric_holds(int) to service_role;

create or replace function public.promotion_write(p_workspace uuid, p_ops jsonb, p_record jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  o jsonb; t text; v_cols text; v_where text; v_keys text[]; v_row jsonb; v_old jsonb; v_new jsonb; v_key jsonb;
  journal jsonb := '[]'::jsonb; skipped text[] := '{}'; v_id uuid; undoing boolean := p_record ? 'undo';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text, 3659));
  if undoing then
    perform 1 from promotions where id = (p_record->>'undo')::uuid and target_workspace_id = p_workspace and undone_at is null for update;
    if not found then raise exception 'That Promotion is already undone.' using errcode = 'ZF409'; end if;
  end if;
  -- First every expectation, so that a part is written whole or not at all.
  for o in select * from jsonb_array_elements(p_ops) loop
    t := o->>'table';
    if t not in ('metrics','tags','metric_tags','total_parts','hierarchies','hierarchy_items','hierarchy_numbers','hierarchy_memberships','workflows') then
      raise exception 'Table not allowed: %', t;
    end if;
    continue when o->>'op' = 'insert';
    -- A change or a deletion says what the row must still hold, or it is not written.
    if coalesce(o->'expect', '{}'::jsonb) = '{}'::jsonb then
      raise exception 'A change without an expectation: %', t;
    end if;
    select string_agg(format('r.%I::text = %L', k, o->'key'->>k), ' and ') into v_where from jsonb_object_keys(o->'key') k;
    execute format('select to_jsonb(r) from public.%I r where r.workspace_id = $1 and %s for update', t, v_where) into v_row using p_workspace;
    if v_row is null or (select jsonb_object_agg(k, v_row->k) from jsonb_object_keys(o->'expect') k) is distinct from o->'expect' then
      if not undoing then raise exception 'This Workspace changed since the preview.' using errcode = 'ZF409'; end if;
      skipped := skipped || (o->>'part');
    end if;
  end loop;
  for o in select * from jsonb_array_elements(p_ops) loop
    continue when (o->>'part') = any (skipped) or o->>'op' = 'check';
    t := o->>'table';
    v_keys := case t when 'metric_tags' then array['metric_id','tag_id'] when 'total_parts' then array['total_id','part_id'] else array['id'] end;
    v_old := null; v_new := null;
    if o->>'op' = 'insert' then
      v_row := (o->'values') || jsonb_build_object('workspace_id', p_workspace);
      select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v_row) k;
      execute format('insert into public.%I as r (%s) %s select %s from jsonb_populate_record(null::public.%I, $1) returning to_jsonb(r)',
        t, v_cols, 'overriding system value', v_cols, t) into v_row using v_row;
      select jsonb_object_agg(k, v_row->k) into v_new from jsonb_object_keys((o->'values') || '{"workspace_id":0}'::jsonb) k;
      select jsonb_object_agg(k, v_row->k) into v_key from unnest(v_keys) k;
    else
      select string_agg(format('r.%I::text = %L', k, o->'key'->>k), ' and ') into v_where from jsonb_object_keys(o->'key') k;
      v_key := o->'key';
      execute format('select to_jsonb(r) from public.%I r where r.workspace_id = $1 and %s for update', t, v_where) into v_row using p_workspace;
      if v_row is null then
        continue when undoing;
        raise exception 'This Workspace changed since the preview.' using errcode = 'ZF409';
      end if;
      if o->>'op' = 'delete' then
        -- Values are never deleted with a row, and an approval never goes unnoticed: checked here, under the rows' locks,
        -- as something may have arrived since the deletion was planned. Trying again then keeps what is in use.
        if t in ('metrics','hierarchies','hierarchy_items','hierarchy_numbers') then
          perform 1 from metrics c where c.workspace_id = p_workspace and (
            (t = 'metrics' and c.id::text = o->'key'->>'id') or (t = 'hierarchy_items' and c.hierarchy_item_id::text = o->'key'->>'id')
            or (t = 'hierarchy_numbers' and c.hierarchy_number_id::text = o->'key'->>'id')
            or (t = 'hierarchies' and c.hierarchy_item_id in (select i.id from hierarchy_items i where i.hierarchy_id::text = o->'key'->>'id'))) for update;
          if exists (select 1 from metrics c where c.workspace_id = p_workspace and (
            (t = 'metrics' and c.id::text = o->'key'->>'id') or (t = 'hierarchy_items' and c.hierarchy_item_id::text = o->'key'->>'id')
            or (t = 'hierarchy_numbers' and c.hierarchy_number_id::text = o->'key'->>'id')
            or (t = 'hierarchies' and c.hierarchy_item_id in (select i.id from hierarchy_items i where i.hierarchy_id::text = o->'key'->>'id')))
            and promotion_metric_holds(c.id))
          then raise exception 'A value arrived meanwhile. Try again.' using errcode = 'ZF409'; end if;
        end if;
        if t = 'workflows' and exists (select 1 from metrics c where c.workspace_id = p_workspace and c.workflow_id::text = o->'key'->>'id') then
          raise exception 'A Metric uses the Workflow now. Try again.' using errcode = 'ZF409';
        end if;
        -- A Tag that a Metric carries by now stays: deleting it would take it off that Metric.
        if t = 'tags' and exists (select 1 from metric_tags mt where mt.workspace_id = p_workspace and mt.tag_id::text = o->'key'->>'id') then
          skipped := skipped || (o->>'part');
          continue;
        end if;
        execute format('delete from public.%I r where r.workspace_id = $1 and %s', t, v_where) using p_workspace;
        v_old := v_row;
      else
        -- What is kept by period would sit in the wrong periods.
        if t = 'metrics' and (o->'values') ? 'period' and (o->'values'->>'period') is distinct from (v_row->>'period')
          and promotion_metric_holds((v_row->>'id')::int) then
          raise exception 'A value arrived meanwhile. Try again.' using errcode = 'ZF409';
        end if;
        select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys((o->'values') - 'workspace_id') k;
        select jsonb_object_agg(k, v_row->k) into v_old from jsonb_object_keys((o->'values') - 'workspace_id') k;
        execute format('update public.%I r set (%s) = row(%s) from jsonb_populate_record(null::public.%I, $2) n where r.workspace_id = $1 and %s returning to_jsonb(r)',
          t, v_cols, (select string_agg('n.' || quote_ident(k), ', ') from jsonb_object_keys((o->'values') - 'workspace_id') k), t, v_where)
          into v_row using p_workspace, o->'values';
        select jsonb_object_agg(k, v_row->k) into v_new from jsonb_object_keys((o->'values') - 'workspace_id') k;
      end if;
    end if;
    journal := journal || jsonb_build_object('part', o->>'part', 'table', t, 'op', o->>'op', 'key', v_key, 'before', v_old, 'after', v_new);
  end loop;
  if undoing then
    v_id := (p_record->>'undo')::uuid;
    update promotions set undone_at = now(), undone_by = p_record->>'by' where id = v_id;
  else
    insert into promotions (source_workspace_id, target_workspace_id, by_person, parts, journal)
    values ((p_record->>'source')::uuid, p_workspace, p_record->>'by', p_record->'parts', journal) returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'skipped', to_jsonb(skipped));
end $$;
