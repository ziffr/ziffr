-- Closes a race between narrowing a Metric's Allowed range and saving a Target (spec 0107, #2594). The core checks a
-- Target against the range it read; the range may be sealed, so the database cannot compare numbers, but it can lock the
-- Metric's row and refuse the save when the range columns are no longer the ones the core checked against (p_range:
-- min, max, min_sealed, max_sealed as read). Without p_range nothing changes for callers that do not check.
drop function if exists set_series_values(int, text, jsonb, date[], text);
create or replace function set_series_values(p_metric int, p_kind text, p_saves jsonb, p_removes date[], p_note text, p_range jsonb default null)
returns table (saved int, removed int) language plpgsql security definer set search_path = public as $$
declare
  n_saved int := 0;
  n_removed int := 0;
  m metrics%rowtype;
begin
  if p_kind not in ('target', 'projection') then raise exception 'unknown series %', p_kind; end if;
  if p_range is not null and p_kind = 'target' then
    select * into m from metrics where id = p_metric for update;
    if not found
       or m.allowed_min is distinct from (p_range->>'min')::numeric
       or m.allowed_max is distinct from (p_range->>'max')::numeric
       or m.allowed_min_sealed is distinct from (p_range->>'min_sealed')
       or m.allowed_max_sealed is distinct from (p_range->>'max_sealed') then
      raise exception using errcode = 'ZF481', message = 'The allowed range changed while the targets were being saved';
    end if;
  end if;
  insert into series_values (metric_id, kind, period_start, value, value_sealed, note)
    select p_metric, p_kind, (s->>'period')::date, (s->>'value')::numeric, s->>'sealed', nullif(left(coalesce(p_note, ''), 120), '')
    from jsonb_array_elements(coalesce(p_saves, '[]'::jsonb)) s
  on conflict (metric_id, kind, period_start) do update set value = excluded.value, value_sealed = excluded.value_sealed, note = excluded.note;
  get diagnostics n_saved = row_count;
  delete from series_values where metric_id = p_metric and kind = p_kind and period_start = any(coalesce(p_removes, '{}'::date[]));
  get diagnostics n_removed = row_count;
  return query select n_saved, n_removed;
end $$;
revoke execute on function set_series_values(int, text, jsonb, date[], text, jsonb) from public, anon, authenticated;
grant execute on function set_series_values(int, text, jsonb, date[], text, jsonb) to service_role;
