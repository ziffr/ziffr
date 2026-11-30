-- Running totals (GLOSSARY: Submission Rule, Due Date; spec 0077): a Metric that adds up all values collects a total
-- that becomes final after the period's Due Date. Until then its period is 'submitted' and marked here, so that
-- everything that reads the state alone still takes the number for one that is not final.
alter table public.period_states add column so_far boolean not null default false;
comment on column public.period_states.so_far is 'With state submitted: a running total that is not final yet. A Workflow run after the Due Date, or Close the period, takes it onward.';
