-- The Trial Summary (GLOSSARY: Trial Summary): the one thing Ziffr remembers for it, up to when new trials have been
-- covered and on which day (UTC) it last looked. No row while it is off. No workspace_id and no person, so neither the
-- demo's lists nor the erasing of a person take it. Service role only: row level security stays on with no policies.
create table trial_summary_state (
  one boolean primary key default true check (one),
  covered_until timestamptz not null,
  day date
);
alter table trial_summary_state enable row level security;
revoke all on table trial_summary_state from public, anon, authenticated;
