-- A State Feed replaces its own set under every Submission Rule, not only under "Last" (spec 0110; #2647). record_value refused an overwrite under
-- "add up", "no second value" and "keep both"; it now allows one only while record_feed_set says that the figure being replaced is this Feed's own.
-- Add-only: the one condition of record_value is changed in place (the technique of 20271218095100), record_feed_set is replaced.
do $patch$
declare
  body text;
  was constant text := 'if (p_op = ''overwrite'' and v_rule <> ''overwrite'' and ';
begin
  select pg_get_functiondef('public.record_value(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text)'::regprocedure) into body;
  if position(was in body) = 0 then raise exception 'record_value has not the condition this migration changes.'; end if;
  execute replace(body, was, 'if (p_op = ''overwrite'' and v_rule <> ''overwrite'' and current_setting(''ziffr.feed_set_replace'', true) is distinct from ''on'' and ');
end
$patch$;

create or replace function public.record_feed_set(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text, p_hold jsonb, p_fits boolean, p_set jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint; v_write bigint; v_rule text; v_replace boolean;
begin
  if p_set is null or jsonb_typeof(p_set) <> 'object' or (p_set->>'feed_id') is null then raise exception 'Not a Feed set.'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
  -- A set replaces what this Feed wrote itself under every Submission Rule (spec 0110). record_value allows an overwrite under another rule than "Last"
  -- only with the flag set here, and it is set only where nothing of anyone else is in the figure: under "add up" and "no second value" every live Raw
  -- Record of the period is this Feed's own; under "keep both" the value overwritten is the one this Feed wrote. A person's or another Feed's values are
  -- never superseded by replace_people under these rules.
  select submission_rule into v_rule from metrics where id = p_metric;
  if v_rule is distinct from 'overwrite' and coalesce((p_set->>'replace_people')::boolean, false) then
    raise exception 'A Feed wins over people only under Last.';
  end if;
  v_replace := p_op = 'overwrite' and case
    when v_rule = 'keep_both' then
      (select o.submitter_id from observations o where o.metric_id = p_metric and o.period_start = p_period order by o.created_at desc, o.id desc limit 1) is not distinct from p_submitter
    else
      exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live' and r.feed_id = p_set->>'feed_id')
      and not exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live' and r.feed_id is distinct from p_set->>'feed_id')
  end;
  perform set_config('ziffr.feed_set_replace', case when v_replace then 'on' else '' end, true);
  v_id := public.record_value_checked(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by, p_hold, p_fits, null);
  perform set_config('ziffr.feed_set_replace', '', true);
  select workspace_id into v_ws from metrics where id = p_metric;
  select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
  if v_live is distinct from (p_set->>'expect_live')::int or v_max is distinct from (p_set->>'expect_max')::bigint then
    raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
  end if;
  v_write := (p_set->>'id')::bigint;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  update raw_records set state = 'superseded', left_at_write = v_write
    where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id = p_set->>'feed_id';
  -- Feed wins over other channels (spec 0110): where a person's value or Correction stands in the Feed's place and the Feed's switch is on, core asks
  -- (replace_people) for the people's live rows to be superseded by this same write, so Undo of the write brings them back with the Feed's earlier set.
  -- Only rows written by a person go: those without a Feed whose source is a way a human enters a value (the web form, which is also the self-check and
  -- a filled-in value; a Correction, written with the source 'correction'; a reply by mail, Slack, Telegram, Teams or WhatsApp). What a program sent (source 'api':
  -- an Access Key, MCP, a Connector or an Events-mode Feed) stays, as do other Feeds' sets.
  if coalesce((p_set->>'replace_people')::boolean, false) then
    update raw_records set state = 'superseded', left_at_write = v_write
      where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id is null
        and source in ('web_form', 'mail', 'slack', 'telegram', 'teams', 'whatsapp', 'correction')
        and summary_part is null and (write_id is null or write_id = id);
    -- A rolled-up summary (summary_part) or a baseline (write_id differs from its own id) carries the source of the write that made it, not of the values
    -- inside, which may come from people and programs together. Replacing it could lose a program's values, keeping it would count people's twice, so core
    -- refuses before this (period_edited_by_person); if one appeared meanwhile, the write is retried and refused then.
    if exists (select 1 from raw_records where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id is null
               and (summary_part is not null or (write_id is not null and write_id <> id))) then
      raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
    end if;
  end if;
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, summary_part, write_id, feed_id, set_fingerprint)
    overriding system value
    select (x->>'id')::bigint, v_ws, p_metric, p_period, (x->>'value')::numeric, x->>'value_sealed', 'live', p_source, x->>'part', v_write, p_set->>'feed_id', p_set->>'fingerprint'
      from jsonb_array_elements(coalesce(p_set->'parts', '[]'::jsonb)) x;
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  -- The last set the Feed sent for the period, kept apart from the rows: a Correction, a person's value that supersedes the rows, or the Lock's
  -- clean-up takes the rows away, and the Feed's routine resend of the same set must not then be written again (it would count twice).
  if p_set->>'fingerprint' is null then
    delete from feed_set_marks where feed_id = p_set->>'feed_id' and metric_id = p_metric and period_start = p_period;
  else
    insert into feed_set_marks (feed_id, metric_id, period_start, fingerprint) values (p_set->>'feed_id', p_metric, p_period, p_set->>'fingerprint')
      on conflict (feed_id, metric_id, period_start) do update set fingerprint = excluded.fingerprint, updated_at = now(), edit_noticed = false;
  end if;
  update value_recordings set raw_write_id = v_write where id = (select max(x.id) from value_recordings x where x.metric_id = p_metric and x.period_start = p_period) and id > v_rec;
  return v_id;
end $$;
revoke execute on function public.record_feed_set(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_feed_set(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) to service_role;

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
  -- arrived since, nothing is written and the caller is told the value changed.
  if p_raw ? 'expect_latest' and (p_raw->>'expect_latest')::bigint is distinct from
      (select o.id from observations o where o.metric_id = p_metric and o.period_start = p_period order by o.created_at desc, o.id desc limit 1) then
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
