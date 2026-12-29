-- Value Notes travel with a Snapshot and a View Link (spec 0064, ticket 9). "Show notes" is off unless its owner ticks it.
alter table view_links add column show_notes boolean not null default false;

-- Erase for good also empties the notes a Snapshot kept (`data.notes.<metric>.<period>[]`). Where the frozen data is plain (no
-- Workspace key) seal_json may make this one change beside the Goal tile's: take away kept notes that were erased for good,
-- and nothing else.
create or replace function frozen_goal_notes_emptied(old jsonb, new jsonb, ws uuid) returns boolean language sql stable as $$
  select coalesce(
    (old - 'data') = (new - 'data')
    and jsonb_typeof(old -> 'data') = 'object' and jsonb_typeof(new -> 'data') = 'object'
    and not (old -> 'data') ? 'sealed' and not (new -> 'data') ? 'sealed'
    and ((old -> 'data') - 'goals' - 'notes') = ((new -> 'data') - 'goals' - 'notes')
    -- Goal tiles: unchanged, or the words of an erased note gone from an entry.
    and ((old #> '{data,goals}') is not distinct from (new #> '{data,goals}') or (
      jsonb_typeof(old #> '{data,goals}') = 'object' and jsonb_typeof(new #> '{data,goals}') = 'object'
      and (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(old #> '{data,goals}') k)
        = (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(new #> '{data,goals}') k)
      and not exists (
        select 1 from jsonb_each(old #> '{data,goals}') o join jsonb_each(new #> '{data,goals}') n using (key)
        where o.value is distinct from n.value
          and not (jsonb_typeof(o.value) = 'object' and jsonb_typeof(n.value) = 'object'
                   and (o.value - 'note' - 'noteId') = (n.value - 'note' - 'noteId')
                   and coalesce(n.value -> 'note' = 'null'::jsonb, false) and not n.value ? 'noteId'
                   and jsonb_typeof(o.value -> 'noteId') = 'number'
                   and exists (select 1 from value_notes v where v.workspace_id = ws and v.id = (o.value ->> 'noteId')::bigint and v.erased_at is not null))
      )))
    -- Kept notes: the same Metrics and periods, and each list the old one in its order, less only notes erased for good.
    and ((old #> '{data,notes}') is not distinct from (new #> '{data,notes}') or (
      jsonb_typeof(old #> '{data,notes}') = 'object' and jsonb_typeof(new #> '{data,notes}') = 'object'
      and (select coalesce(array_agg(array[m.key, p.key] order by m.key, p.key), '{}') from jsonb_each(old #> '{data,notes}') m, jsonb_each(m.value) p)
        = (select coalesce(array_agg(array[m.key, p.key] order by m.key, p.key), '{}') from jsonb_each(new #> '{data,notes}') m, jsonb_each(m.value) p)
      and (select count(*) from jsonb_object_keys(old #> '{data,notes}')) = (select count(*) from jsonb_object_keys(new #> '{data,notes}'))
      and not exists (
        select 1 from jsonb_each(old #> '{data,notes}') m, jsonb_each(m.value) p
        where (new #> array['data', 'notes', m.key, p.key]) is distinct from (
          select coalesce(jsonb_agg(n.value order by n.at), '[]'::jsonb) from jsonb_array_elements(p.value) with ordinality n(value, at)
          where (new #> array['data', 'notes', m.key, p.key]) @> jsonb_build_array(n.value)
             or not exists (select 1 from value_notes v where v.workspace_id = ws and v.id = (n.value ->> 'id')::bigint and v.erased_at is not null)
        ))))
    , false)
$$;
revoke all on function frozen_goal_notes_emptied(jsonb, jsonb, uuid) from public, anon, authenticated;
