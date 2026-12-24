-- Lineage id (GLOSSARY: Lineage id; spec 0136, ADR 0026): every part that a Promotion can move gets an id that stays
-- the same in every Workspace of the Organisation it is promoted to. Never shown, never read from a file.
-- The default is volatile, so each existing row gets an id of its own as the column is added.
-- Rating Scales live on their Metric, saved analyses are widgets and Analysis Recipes are View Designs.
select set_config('ziffr.demo_seed', 'on', true);

do $$
declare t text;
begin
  foreach t in array array['metrics', 'tags', 'workflows', 'dashboards', 'widgets', 'decks', 'team_templates', 'themes', 'view_designs', 'hierarchies', 'hierarchy_items', 'hierarchy_numbers']
  loop
    execute format('alter table public.%I add column lineage_id uuid not null default gen_random_uuid()', t);
    -- One part per lineage in a Workspace: a Promotion finds at most one counterpart.
    execute format('create unique index %I on public.%I (workspace_id, lineage_id)', t || '_lineage', t);
  end loop;
end $$;
