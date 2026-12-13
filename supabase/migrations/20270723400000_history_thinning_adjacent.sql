-- History thinning, fix (issue #2887, spec 0110 ticket 6; GLOSSARY: Raw Record, Period Figure, Correction): thin_period_history merged the
-- history rows of folded readings into the oldest one of the whole observation, even when a KEPT row (a Correction's, a person's web-form value's,
-- a stand-in baseline's, an Undo's, a reading that is still loose) sat between them in time. The figure as that row left it then vanished into the merge.
-- THE RULE: only readings ADJACENT in time are merged. Walking the observation's history rows oldest first, a row that is not a folded reading
-- (and not an earlier merged row) is kept and ENDS the run; folded readings after it start a new run, whose oldest row survives and says how many
-- readings it stands for. Rows are never merged across a kept row. Merged rows of earlier runs stay as they are (they only grow by runs they join).
-- Everything else is as in 20270722090000: the figure is never touched, an Undo recording that points at a removed row is cut loose first,
-- idempotent, runs inside apply_fold under the period's advisory lock, service role only. Only this function is redefined (same signature,
-- security definer, search_path and grants); apply_fold is unchanged. It writes demo rows only through the demo flag, as before.
--
-- Down path (by hand): redefine thin_period_history from 20270722090000.
select set_config('ziffr.demo_seed', 'on', true);

create or replace function public.thin_period_history(p_metric int, p_period date, p_times timestamptz[]) returns int
language plpgsql security definer set search_path = public as $$
declare g record; v_times timestamptz[]; v_ids bigint[]; v_keep bigint; v_count int; v_total int := 0; v_was text;
begin
  if p_times is null or cardinality(p_times) = 0 then return 0; end if;
  -- An instant that a Raw Record of the period still carries (the write that made the fold, the new summary) belongs to a reading not yet folded.
  select coalesce(array_agg(t), '{}') into v_times from (select distinct t from unnest(p_times) t
    where not exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.created_at = t)) s;
  if cardinality(v_times) = 0 then return 0; end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  for g in
    -- One group per run of adjacent foldable rows: r counts the kept rows up to and including this one, so rows of one run share r.
    -- A run is merged only if it holds a reading folded just now.
    with rows as (
      select h.id, h.observation_id, coalesce(h.readings_folded, 1) as n,
             (h.change = 'updated' and (h.superseded_at = any(v_times) or h.readings_folded is not null)) as foldable,
             (h.change = 'updated' and h.superseded_at = any(v_times)) as fresh,
             count(*) filter (where not (h.change = 'updated' and (h.superseded_at = any(v_times) or h.readings_folded is not null)))
               over (partition by h.observation_id order by h.id) as r
        from observation_history h
       where h.metric_id = p_metric and h.period_start = p_period)
    select observation_id, r, array_agg(id order by id) as ids, sum(n)::int as total
      from rows where foldable group by observation_id, r
      having bool_or(fresh) order by observation_id, r
  loop
    v_ids := g.ids; v_count := g.total;
    v_keep := v_ids[1];
    -- A single folded reading is marked as standing for one, so that the readings folded after it join it (a rolling fold folds one at a time).
    if cardinality(v_ids) > 1 then
      update value_recordings set previous_history_id = null where previous_history_id = any(v_ids[2:]);
      update value_recordings set undone_history_id = null where undone_history_id = any(v_ids[2:]);
      delete from observation_history where id = any(v_ids[2:]);
    end if;
    update observation_history set readings_folded = v_count where id = v_keep;
    v_total := v_total + cardinality(v_ids) - 1;
  end loop;
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return v_total;
end $$;
revoke all on function public.thin_period_history(int, date, timestamptz[]) from public, anon, authenticated;
grant execute on function public.thin_period_history(int, date, timestamptz[]) to service_role;
