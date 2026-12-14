-- A value that needs Approval never counts until approved (#2785, #3043). A value of a Metric whose Workflow has an
-- Approve step is held in the same transaction that stores it: the period is marked `unapproved`, which keeps it
-- `rejected` (left out of every number) until the Workflow passes it (published or locked), a person decides it (rejected or
-- sent back), or the Metric no longer has an Approve step. A run that fails leaves the mark, and the next run tries again.
-- Values written as history (Workspace import, demo seeds) and Undo restores do not go through the two writers below.

alter table public.period_states add column unapproved boolean not null default false;
create index period_states_unapproved on public.period_states (metric_id) where unapproved;

create function public.metric_needs_approval(p_metric int) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from metrics m join workflows w on w.id = m.workflow_id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(w.config->'steps') = 'array' then w.config->'steps' else '[]'::jsonb end) s
    where m.id = p_metric and s->>'type' = 'approve')
$$;
revoke all on function public.metric_needs_approval(int) from public, anon, authenticated;

-- The mark, whatever writes the state. Named to run after end_rejected and end_range_hold (triggers run by name).
create function public.end_unapproved() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.unapproved then return new; end if;
  -- The Allowed range letting a period go (approved, or a refused write taken back) is no Approval of the Workflow.
  if tg_op = 'UPDATE' and new.state in ('published', 'locked') then
    if old.state = 'approval' and old.held_for_range then new.state := 'submitted'; end if;
  end if;
  if new.state in ('published', 'locked') then
    new.unapproved := false;
  elsif not public.metric_needs_approval(new.metric_id) then
    new.unapproved := false;
    new.rejected := false;
  elsif new.state = 'submitted' then
    -- A person's "no" (from Approval, with a note) is decided: it stays left out, and no run asks again.
    if tg_op = 'UPDATE' and old.state = 'approval' and new.rejected and new.note is not null then
      new.unapproved := false;
    else
      new.rejected := true;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.end_unapproved() from public, anon, authenticated;
create trigger period_states_unapproved before insert or update on public.period_states for each row execute function public.end_unapproved();

-- Holds the period a value was just stored in. The caller's transaction holds the period's lock. Only a running total
-- (Add up) tells the engine by so_far whether a period is past running, so a hold must not make one look decided: a period
-- with no state, or one that was published or locked, is marked so_far there.
create function public.hold_unapproved(p_metric int, p_period date) returns void language plpgsql security definer set search_path = public as $$
declare v_add boolean;
begin
  if not public.metric_needs_approval(p_metric) then return; end if;
  select coalesce(submission_rule = 'add', false) into v_add from metrics where id = p_metric;
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, unapproved, updated_at)
    values (p_metric, p_period, 'submitted', v_add, false, true, now())
    on conflict (metric_id, period_start) do update set unapproved = true,
      so_far = case when v_add and s.state not in ('submitted', 'approval') then true else s.so_far end,
      state = case when s.state = 'approval' then s.state else 'submitted' end, updated_at = now();
end $$;
revoke all on function public.hold_unapproved(int, date) from public, anon, authenticated;

-- Undo restores the mark with the rest of the period, as it does the "sent back" one (held values, 20270614101700).
alter table public.value_recordings add column previous_unapproved boolean not null default false;
create or replace function public.save_rejected_mark() returns trigger language plpgsql set search_path = public as $$
begin
  select s.rejected, s.unapproved into new.previous_rejected, new.previous_unapproved
    from period_states s where s.metric_id = new.metric_id and s.period_start = new.period_start;
  new.previous_rejected := coalesce(new.previous_rejected, false);
  new.previous_unapproved := coalesce(new.previous_unapproved, false);
  return new;
end $$;
create or replace function public.restore_rejected_mark() returns trigger language plpgsql set search_path = public as $$
begin
  if old.undone_at is null and new.undone_at is not null then
    update period_states set unapproved = new.previous_unapproved, rejected = new.previous_rejected and state = 'submitted'
      where metric_id = new.metric_id and period_start = new.period_start;
  end if;
  return new;
end $$;

-- The two writers of a sent or corrected value: as before (renamed), then held in the same transaction.
alter function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb)
  rename to record_value_ranged;
create function public.record_value_checked(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text default null, p_hold jsonb default null, p_fits boolean default false, p_raw jsonb default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  v_id := public.record_value_ranged(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported,
    p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by, p_hold, p_fits, p_raw);
  perform public.hold_unapproved(p_metric, p_period);
  return v_id;
end $$;
revoke all on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) to service_role;

alter function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb)
  rename to correct_value_written;
create function public.correct_value_checked(
  p_workspace uuid, p_metric int, p_period date, p_mode text, p_id bigint, p_value numeric, p_value_sealed text,
  p_original numeric, p_original_sealed text, p_expect_sealed text, p_expect_plain text, p_clear_entered_by boolean, p_submitter text, p_raw jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_n bigint;
begin
  v_n := public.correct_value_written(p_workspace, p_metric, p_period, p_mode, p_id, p_value, p_value_sealed, p_original, p_original_sealed,
    p_expect_sealed, p_expect_plain, p_clear_entered_by, p_submitter, p_raw);
  if v_n <> 0 then perform public.hold_unapproved(p_metric, p_period); end if;
  return v_n;
end $$;
revoke all on function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb) to service_role;

-- A Workflow taken off a Metric, deleted, or edited to have no Approve step: its held values are looked at again, and the
-- trigger above lets them count.
create function public.release_unapproved() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'metrics' then
    update period_states set unapproved = true where metric_id = new.id and unapproved;
  else
    update period_states set unapproved = true where unapproved and metric_id in (select id from metrics where workflow_id = new.id);
  end if;
  return new;
end $$;
revoke all on function public.release_unapproved() from public, anon, authenticated;
create trigger metrics_release_unapproved after update of workflow_id on public.metrics
  for each row when (old.workflow_id is distinct from new.workflow_id) execute function public.release_unapproved();
create trigger workflows_release_unapproved after update of config on public.workflows
  for each row when (old.config is distinct from new.config) execute function public.release_unapproved();
