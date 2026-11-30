-- No period locks before it has ended (GLOSSARY: Lock; spec 0077). A locking Publish step that publishes the value of a
-- period that is still running marks the period here, and the first Workflow run after its end locks it. Every other
-- change of a period's state clears the mark, so a period somebody unlocked is never locked again by a run. Periods
-- published before this migration are not marked, and periods already locked stay locked.
alter table public.period_states add column lock_waits boolean not null default false;
