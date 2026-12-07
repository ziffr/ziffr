-- The demo's deck is one Ziffr makes (spec 0069; GLOSSARY: Deck, Deck Description, Slide Type, Demo Mode, Demo Reset).
-- "Board update" was a document of the old slide editor (20261224190000), which an Installation without that editor's
-- licence key cannot show: demo.ziffr.net said "Slides and free layouts cannot be shown here" where the deck should be.
-- It is now a deck description (`ziffr.deck/1`, packages/pack/src/deck-description.ts) with the same story: the cover;
-- revenue and cost; margin; orders and average order value; support tickets and return rate; and the last slide, About
-- these slides. Each Metric slide is a line chart of the last 12 months with the target, and Ziffr's own headline, so
-- what the headline says follows the numbers after every Demo Reset. The old editor stays for decks people made with it.
--
-- Three parts. `prototype_demo_board_deck` writes the description from the demo's Metrics, looked up by slug, because
-- real Workspaces share the same id sequence; a slide whose Metrics the demo no longer has is left out, so the deck is
-- always one Ziffr reads. `prototype_reset_decks`, which only 20261224190000 defined before and which demo_reset calls,
-- now writes that deck, marked as made by Ziffr. And a demo that already exists gets its seeded deck changed in place
-- (same id, so open pages and links keep working), with `ziffr.demo_seed` on for this transaction only (rule 5). A deck a
-- visitor made is not touched: only the seed's own deck, as the showcase lists it, owned by Sara and still unmarked.

create or replace function public.prototype_demo_board_deck() returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  charts jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', 'sl_' || g.key, 'type', 'chart', 'metrics', g.ids,
      'options', jsonb_build_object('periods', 12, 'target', true, 'form', 'line'),
      'headline', null, 'hidden', false, 'answers', '[]'::jsonb) order by g.n), '[]'::jsonb)
    into charts
    from (
      select v.n, v.key,
        (select jsonb_agg(m.id order by array_position(v.slugs, m.slug::text)) from metrics m
          where m.workspace_id = demo and m.slug = any (v.slugs)) as ids
      from (values
        (1, 'money', array['revenue', 'cost']),
        (2, 'margin', array['margin']),
        (3, 'orders', array['orders', 'average-order-value']),
        (4, 'customers', array['support-tickets', 'return-rate'])
      ) as v(n, key, slugs)
    ) g
    where g.ids is not null;
  return jsonb_build_object(
    'format', 'ziffr.deck/1', 'design', 'band', 'emphasis', 'strong',
    'slides', jsonb_build_array(jsonb_build_object('id', 'sl_cover', 'type', 'cover', 'metrics', '[]'::jsonb, 'options', '{}'::jsonb, 'headline', null, 'hidden', false, 'answers', '[]'::jsonb))
      || charts
      || jsonb_build_array(jsonb_build_object('id', 'sl_about', 'type', 'about', 'metrics', '[]'::jsonb, 'options', '{}'::jsonb, 'headline', null, 'hidden', false, 'answers', '[]'::jsonb)));
end $function$;

revoke execute on function prototype_demo_board_deck() from public, anon, authenticated;
grant execute on function prototype_demo_board_deck() to service_role;

-- As in 20261224190000, with the made deck: Sara's, named for the current month like before.
create or replace function public.prototype_reset_decks()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  insert into decks (workspace_id, owner_id, name, document, made)
  values ('d3e00000-0000-4000-8000-000000000001', 'sara', 'Board update, ' || to_char(current_date, 'FMMonth YYYY'), prototype_demo_board_deck(), true);
end $function$;

revoke execute on function prototype_reset_decks() from public, anon, authenticated;
grant execute on function prototype_reset_decks() to service_role;

-- A demo that already exists: its seeded deck becomes the made one now, not only at the next Demo Reset.
do $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  if not exists (select 1 from decks where workspace_id = demo and owner_id = 'sara' and not made
      and name like 'Board update, %'
      and id::text in (select row_key from demo_showcase where table_name = 'decks')) then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  update decks set document = prototype_demo_board_deck(), made = true
    where workspace_id = demo and owner_id = 'sara' and not made
      and name like 'Board update, %'
      and id::text in (select row_key from demo_showcase where table_name = 'decks');
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;
