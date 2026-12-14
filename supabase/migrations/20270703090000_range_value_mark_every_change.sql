-- Allowed range, spec 0107 (ticket #2651), before the range is switched on (#2583). Add-only.
-- The value mark must move on EVERY change of a period's values. observation_history only records an overwrite, a delete and
-- an Undo, so a value row that is merely ADDED (a Metric that keeps every value, a Correction accepted beside the others)
-- left the mark where it was. The mark now reads the history AND the period's live rows: history id (every overwrite and
-- delete), the newest row id and the row count (every insert, including one whose reserved id is lower than the newest).
-- No trigger and no new table: observation_history is untouched, so retention, Versions and Undo read what they always read.
-- Text, not a number: three parts. A mark made before this migration (a bare number) is never equal to one read now, so an old
-- task is answered 'changed' and the core makes it again (range-hold.ts), instead of staying stuck.
alter table public.actions alter column held_value_mark type text using held_value_mark::text;

drop function public.range_value_mark(int, date);
create function public.range_value_mark(p_metric int, p_period date) returns text
language sql stable security definer set search_path = public as $$
  select (select coalesce(max(h.id), 0) from observation_history h where h.metric_id = p_metric and h.period_start = p_period)::text
    || ':' || coalesce(max(o.id), 0)::text || ':' || count(o.id)::text
  from observations o where o.metric_id = p_metric and o.period_start = p_period
$$;
revoke execute on function public.range_value_mark(int, date) from public, anon, authenticated;
grant execute on function public.range_value_mark(int, date) to service_role;
