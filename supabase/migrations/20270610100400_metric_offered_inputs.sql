-- A calculated Metric over offered inputs (spec 0104 ticket 2, #2467; GLOSSARY: Derived Metric, Offered Metric, Offer).
--
-- `uses_offered_inputs` says a Derived Metric reads numbers another Workspace offered to this one; `offered_inputs` records which: one entry per
-- input, `{"metric": <the Metric's id in its source>, "offer": "<the Offer's id>"}`, at most 10 (spec 0104 decision 5), so a later ticket can find
-- the Offer a calculation rests on without reading formulas. Ticket 1's `carriesInOffer` reads the flag: a Metric that uses offered inputs is never
-- offered on (no chains, decision 3). Both columns are the application's alone (a person writes a formula, never these); the check keeps them
-- telling the same story.
--
-- Add-only. No demo row is touched (existing rows take the defaults), so ziffr.demo_seed is not set.
alter table metrics
  add column uses_offered_inputs boolean not null default false,
  add column offered_inputs jsonb not null default '[]'::jsonb;

alter table metrics
  add constraint metrics_offered_inputs_shape check (
    jsonb_typeof(offered_inputs) = 'array'
    and jsonb_array_length(offered_inputs) <= 10
    and uses_offered_inputs = (jsonb_array_length(offered_inputs) > 0)
  );
