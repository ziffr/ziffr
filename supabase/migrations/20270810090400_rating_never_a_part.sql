-- A Rating is never a part of a Total (spec 0122; GLOSSARY: Rating): its Steps are labels, not amounts. The core refuses first;
-- this is the second wall, in the one function every write to total_parts passes through (change_total_part inserts into the table,
-- so its trigger fires and it needs no change). Same body as before, one more condition. Functions only: no row is touched, so the
-- demo guard has nothing to refuse.
create or replace function total_parts_check() returns trigger
language plpgsql set search_path = public as $$
declare t record; p record;
begin
  select period, unit, format, aggregation, total_targets into t from metrics where id = new.total_id and workspace_id = new.workspace_id for update;
  if not found or t.total_targets is null then
    raise exception using errcode = 'ZF470', message = 'Only a Total has parts';
  end if;
  select period, unit, format, aggregation, total_targets, formula, kind into p from metrics where id = new.part_id and workspace_id = new.workspace_id for share;
  if not found or p.total_targets is not null or p.formula is not null or p.kind = 'rating' or p.aggregation = 'none'
     or (p.period, p.unit, p.format, p.aggregation) is distinct from (t.period, t.unit, t.format, t.aggregation) then
    raise exception using errcode = 'ZF471', message = 'A part is a Metric of the same Workspace that takes values, counted like its Total';
  end if;
  if tg_op = 'INSERT' and (select count(*) from total_parts where total_id = new.total_id) >= 50 then
    raise exception using errcode = 'ZF475', message = 'A Total adds up at most 50 Metrics';
  end if;
  return new;
end;
$$;
