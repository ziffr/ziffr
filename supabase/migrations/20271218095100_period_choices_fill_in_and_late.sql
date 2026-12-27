-- Average, Min and Max are stored as the Submission Rule `overwrite` with an In-period Aggregation, so two places that
-- read the rule alone would treat them as one person's value (GLOSSARY: In-period Aggregation, Filled-in Value, Correction).

-- A late value under these is applied as one more value of its period.
alter table public.thread_messages drop constraint thread_messages_correction_apply_check;
alter table public.thread_messages add constraint thread_messages_correction_apply_check
  check (correction_apply in ('add', 'keep_both', 'one_more'));

-- Filling in (ZF452) is refused under them: record_value as it stands, with only that condition widened. Stops if the
-- condition is not where it was.
do $migration$
declare
  body text;
  was constant text := 'if v_rule not in (''reject'', ''overwrite'') then';
begin
  select pg_get_functiondef('public.record_value(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text)'::regprocedure) into body;
  if strpos(body, was) = 0 then raise exception 'record_value has changed: the fill-in check was not found'; end if;
  execute replace(body, was, 'if v_rule not in (''reject'', ''overwrite'') or exists (select 1 from metrics m where m.id = p_metric and m.in_period_aggregation in (''average'', ''min'', ''max'')) then');
end
$migration$;
