-- The demo's deck is a deck Ziffr makes (GLOSSARY: Deck, Deck Description, Demo Mode; spec 0069). "Board update" was drawn
-- in the old slide editor, so it opened with a notice and could not be presented, and every Practice Workspace copied
-- that. The seed now stores what the deck maker stores (core `describedFrom` in deck-edits.ts: cover, summary of the first
-- four Metrics, one chart each, a table and the definitions of all of them, about; design band, emphasis strong) and marks
-- the row `made`. Metric ids are looked up by slug in the demo Workspace at each reset, because real Workspaces share
-- the id sequence. The deck already in the demo is updated in place (same id, so links and Shares stay valid). Demo rows only,
-- `ziffr.demo_seed` on for this transaction (the demo guard refuses a write without it); running it twice changes nothing more.
select set_config('ziffr.demo_seed', 'on', true);

-- The description as the deck maker would store it for the demo's seven Metrics; cover and about alone if one is gone.
create or replace function public.demo_deck_description() returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare
  ids int[];
  slides jsonb := '[]'::jsonb;
  i int;
begin
  select array_agg(m.id order by x.ord) into ids
    from unnest(array['revenue', 'cost', 'margin', 'orders', 'average-order-value', 'support-tickets', 'return-rate']) with ordinality as x(slug, ord)
    join metrics m on m.slug = x.slug and m.workspace_id = 'd3e00000-0000-4000-8000-000000000001';
  if ids is null or array_length(ids, 1) < 7 then
    ids := array[]::int[];
  end if;
  -- One entry per slide: type and the Metrics it lists, in the order the deck maker writes them.
  slides := slides || jsonb_build_array(jsonb_build_array('cover', '[]'::jsonb));
  if array_length(ids, 1) > 0 then
    slides := slides || jsonb_build_array(jsonb_build_array('summary', to_jsonb(ids[1:4])));
    for i in 1..array_length(ids, 1) loop
      slides := slides || jsonb_build_array(jsonb_build_array('chart', jsonb_build_array(ids[i])));
    end loop;
    slides := slides || jsonb_build_array(jsonb_build_array('table', to_jsonb(ids)));
    slides := slides || jsonb_build_array(jsonb_build_array('definitions', to_jsonb(ids)));
  end if;
  slides := slides || jsonb_build_array(jsonb_build_array('about', '[]'::jsonb));
  return jsonb_build_object(
    'format', 'ziffr.deck/1', 'design', 'band', 'emphasis', 'strong',
    'slides', (select jsonb_agg(jsonb_build_object('id', 'sl_' || t.ord, 'type', t.e ->> 0, 'metrics', t.e -> 1, 'options', '{}'::jsonb, 'headline', null, 'hidden', false, 'answers', '[]'::jsonb) order by t.ord)
               from jsonb_array_elements(slides) with ordinality as t(e, ord)));
end $function$;
revoke execute on function public.demo_deck_description() from public, anon, authenticated;
grant execute on function public.demo_deck_description() to service_role;

-- The reset as it was (20261224190000_demo_deck_slides.sql), with the deck part changed: a made deck, no editor document.
create or replace function public.prototype_reset_decks()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  insert into decks (owner_id, name, document, made) values ('sara', 'Board update, ' || to_char(current_date, 'FMMonth YYYY'), public.demo_deck_description(), true);
end $function$;

revoke execute on function prototype_reset_decks() from public, anon, authenticated;
grant execute on function prototype_reset_decks() to service_role;

-- The demo's deck as it stands: made, in place. Any other deck of the demo that the old editor drew becomes one the same way.
update decks set document = public.demo_deck_description(), made = true
 where workspace_id = 'd3e00000-0000-4000-8000-000000000001' and made = false;
