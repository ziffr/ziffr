-- History thinning, ticket 6 of spec 0110 (GLOSSARY: Raw Record, Period Figure, Lock, Undo): when a period's loose Raw Records are folded
-- into the summary (the rolling fold, the roll-up at the Lock or after N days, the manual consolidation: all go through apply_fold),
-- the history entries those readings made are folded too. Every reading that changed the figure left one observation_history row,
-- written in the same transaction as the reading's Raw Record, so the two carry the same instant (both default now()). A history row
-- is a reading's own when a folded loose Raw Record of the period made by a Feed or the API (source 'api') has its instant; the rows of one observation are merged into
-- the OLDEST one, which says in readings_folded how many readings it stands for (earlier merged entries count in). A row made by anything
-- else (a person's overwrite or web-form value, a Correction, Undo, a Feed's whole-period set) stays: a Raw Record of such a write is folded without its instant. The figure itself
-- is never touched. Added-up readings that still have a loose Raw Record keep their rows, so the rows stay bounded by the rule that
-- bounds the records. Idempotent: a second run finds no new instants. Rows of readings folded BEFORE this migration cannot be told
-- from other changes any more (their instants are gone) and stay.
-- Undo: a recording that points at a removed row is cut loose first (its writes were folded, so Undo already answers 'folded').
-- Runs inside apply_fold, so under the period's advisory lock and the same transaction; service role only; no reader is added.
--
-- Down path (by hand): restore apply_fold from 20270718000000, drop thin_period_history and the column readings_folded.
select set_config('ziffr.demo_seed', 'on', true);

alter table observation_history add column if not exists readings_folded int;
alter table observation_history drop constraint if exists observation_history_readings_folded_positive;
alter table observation_history add constraint observation_history_readings_folded_positive check (readings_folded is null or readings_folded >= 1);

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
    select h.observation_id from observation_history h
     where h.metric_id = p_metric and h.period_start = p_period and h.change = 'updated' and h.superseded_at = any(v_times)
     group by h.observation_id order by h.observation_id
  loop
    select array_agg(h.id order by h.id), sum(coalesce(h.readings_folded, 1))::int into v_ids, v_count
      from observation_history h
     where h.observation_id = g.observation_id and h.metric_id = p_metric and h.period_start = p_period and h.change = 'updated'
       and (h.superseded_at = any(v_times) or h.readings_folded is not null);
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

create or replace function public.apply_fold(p_ws uuid, p_metric int, p_period date, p_fold jsonb, p_write bigint, p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ids bigint[]; v_n int; v_times timestamptz[];
begin
  select coalesce(array_agg(x::bigint), '{}') into v_ids from jsonb_array_elements_text(coalesce(p_fold->'delete_ids', '[]'::jsonb)) x;
  with d as (delete from raw_records where metric_id = p_metric and period_start = p_period and state = 'live' and id = any(v_ids)
             returning created_at, summary_part, source)
    -- Only a Feed's or the API's own reading may thin its history row. A Correction, a person's web-form value, a Filled-in replacement, a stand-in
    -- baseline and anything else write a history row of their own at the same instant as their Raw Record: those rows are changes of the figure, and stay.
    -- An unknown source is kept (the safe side).
    select count(*), array_agg(created_at) filter (where summary_part is null and source = 'api') into v_n, v_times from d;
  if v_n is distinct from coalesce(array_length(v_ids, 1), 0) then
    raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
  end if;
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, summary_part, fold_write_id)
    overriding system value
    select (x->>'id')::bigint, p_ws, p_metric, p_period, (x->>'value')::numeric, x->>'value_sealed', 'live', p_source, x->>'part', p_write
      from jsonb_array_elements(coalesce(p_fold->'parts', '[]'::jsonb)) x;
  perform public.thin_period_history(p_metric, p_period, v_times);
end $$;
revoke all on function public.apply_fold(uuid, int, date, jsonb, bigint, text) from public, anon, authenticated, service_role;
