-- Totals that list their parts in a Starter Kit (spec 0058; GLOSSARY: Total, Pack, Metric Catalog; ziffr.pack/7): an
-- entry's `total` names either one entry of a Repeat (`of`) or the entries it adds up (`parts`). Only the check changes;
-- installing and updating already write the column as the file says.
create or replace function catalog_total_ok(t jsonb) returns boolean language plpgsql immutable as
$$
begin
  if t is null then return true; end if;
  if jsonb_typeof(t) is distinct from 'object' or coalesce(t->>'targets', '') not in ('own', 'parts') then return false; end if;
  if not t ? 'parts' then return coalesce(jsonb_typeof(t->'of') = 'string' and t->>'of' ~ '^[a-z][a-z0-9-]{0,39}$', false); end if;
  if t ? 'of' or jsonb_typeof(t->'parts') is distinct from 'array' or jsonb_array_length(t->'parts') not between 1 and 50 then return false; end if;
  return not exists (select 1 from jsonb_array_elements(t->'parts') p where jsonb_typeof(p) <> 'string' or p #>> '{}' !~ '^[a-z][a-z0-9-]{0,39}$');
end;
$$;
