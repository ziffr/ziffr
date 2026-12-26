-- The number cards in the top row of the demo dashboards take the Calm look (GLOSSARY: Widget): the value and one line.
-- No layout changes, and a card that already says which look it has stays as it is. A new seed function that the Demo Reset,
-- `seed.sql` and Docker's first start call after the dashboards exist; Nordwind Workspaces made later copy the setting with
-- the dashboard. Demo rows with `ziffr.demo_seed` on (rule 5).
create or replace function prototype_seed_calm_cards() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update widgets set settings = settings || '{"numberLook":"calm"}'::jsonb
    where workspace_id = demo and template = 'number' and y = 0 and dashboard_id is not null and not settings ? 'numberLook';
end $$;
revoke execute on function prototype_seed_calm_cards() from public, anon, authenticated;
grant execute on function prototype_seed_calm_cards() to service_role;

-- Nordwind Workspaces that already exist: only a card still as it was copied, told by the same dashboard name, place, size,
-- title, settings and Metrics as the demo's card. Before the demo's own cards change, so the settings still compare.
update widgets c set settings = c.settings || '{"numberLook":"calm"}'::jsonb
  from dashboards cd, workspaces s, widgets w, dashboards d
  where c.dashboard_id = cd.id and cd.workspace_id = s.id and s.practice_for is not null and c.workspace_id = s.id
    and w.workspace_id = 'd3e00000-0000-4000-8000-000000000001' and w.dashboard_id = d.id and d.name = cd.name
    and w.template = 'number' and c.template = 'number' and w.y = 0 and not w.settings ? 'numberLook'
    and (c.x, c.y, c.w, c.h) = (w.x, w.y, w.w, w.h) and c.settings = w.settings and (c.title is null) = (w.title is null)
    and (select array_agg(m.slug order by m.slug) from metrics m where m.id = any(c.metric_ids))
      = (select array_agg(m.slug order by m.slug) from metrics m where m.id = any(w.metric_ids));

select prototype_seed_calm_cards();
