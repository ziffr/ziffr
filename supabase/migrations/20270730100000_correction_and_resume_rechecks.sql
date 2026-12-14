-- Two race follow-ups of the security reviews (#2785). (1) correct_value_checked also requires that the period's latest value,
-- where it is the figure, is still stored as core read it: correcting it keeps its id. (2) resume_workspace_import checks again,
-- in its locked step, that the job is no held Organisation import row or part of one and that its Workspace is still being
-- imported. Add-only: only function bodies change; the signatures and grants stay.

create or replace function public.correct_value_checked(
  p_workspace uuid, p_metric int, p_period date, p_mode text, p_id bigint, p_value numeric, p_value_sealed text,
  p_original numeric, p_original_sealed text, p_expect_sealed text, p_expect_plain text, p_clear_entered_by boolean, p_submitter text, p_raw jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_n bigint; v_was text;
begin
  if p_mode not in ('replace', 'beside') or p_raw is null then raise exception 'Not a Correction write.'; end if;
  if not exists (select 1 from metrics m where m.id = p_metric and m.workspace_id = p_workspace) then raise exception 'Not a Metric of this Workspace.'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  -- A Correction of an earlier value records the latest one as the period's figure (core reads it first): if a newer value
  -- arrived since, or the latest one was itself corrected (it keeps its id), nothing is written and the caller is told the
  -- value changed.
  if p_raw ? 'expect_latest' and not exists (
      select 1 from (select o.id, o.value, o.value_sealed from observations o
          where o.metric_id = p_metric and o.period_start = p_period order by o.created_at desc, o.id desc limit 1) l
        where l.id = (p_raw->>'expect_latest')::bigint
          and (not p_raw ? 'expect_latest_sealed' or l.value_sealed = p_raw->>'expect_latest_sealed')
          and (not p_raw ? 'expect_latest_plain' or (l.value_sealed is null and l.value = (p_raw->>'expect_latest_plain')::numeric))) then
    return 0;
  end if;
  if p_mode = 'replace' then
    update observations set value = p_value, value_sealed = p_value_sealed, original_value = p_original, original_value_sealed = p_original_sealed,
        entered_by = case when p_clear_entered_by then null else entered_by end
      where id = p_id and workspace_id = p_workspace and metric_id = p_metric and period_start = p_period
        and ((p_expect_sealed is not null and value_sealed = p_expect_sealed) or (p_expect_sealed is null and value = p_expect_plain::numeric));
    get diagnostics v_n = row_count;
    if v_n <> 1 then return 0; end if;
  else
    insert into observations (id, workspace_id, metric_id, period_start, value, value_sealed, submitter_id, source)
      values (p_id, p_workspace, p_metric, p_period, p_value, p_value_sealed, p_submitter, 'web_form');
    v_n := p_id;
  end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  update raw_records set state = 'voided', left_at_write = (p_raw->>'id')::bigint where metric_id = p_metric and period_start = p_period and state = 'live';
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, write_id)
    overriding system value
    values ((p_raw->>'id')::bigint, p_workspace, p_metric, p_period, (p_raw->>'value')::numeric, p_raw->>'value_sealed', 'live', 'correction', (p_raw->>'id')::bigint);
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return v_n;
end $$;
revoke execute on function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb) to service_role;

create or replace function resume_workspace_import(p_job uuid, p_person text, p_run uuid, p_max int, p_temp text) returns text language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('workspace_imports'));
  if (select count(*) from workspace_imports where status in ('checking', 'importing')) >= p_max then
    return 'busy';
  end if;
  -- The Workspace's row is held (shared) until the claim commits, so it cannot be opened for use or deleted in between.
  perform 1 from workspaces w join workspace_imports i on i.workspace_id = w.id
    where i.id = p_job and i.created_by = p_person and w.importing_at is not null
    for share of w;
  if not found then
    return 'gone';
  end if;
  update workspace_imports set status = 'importing', run_id = p_run, step = 'Checking the file', temp_path = p_temp, problem = null, finished_at = null, updated_at = now()
    where id = p_job and created_by = p_person and status = 'stopped' and not held_group and import_group is null;
  return case when found then 'ok' else 'gone' end;
end $$;
revoke all on function resume_workspace_import(uuid, text, uuid, int, text) from public, anon, authenticated;
grant execute on function resume_workspace_import(uuid, text, uuid, int, text) to service_role;
