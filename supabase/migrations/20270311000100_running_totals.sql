-- Running totals (GLOSSARY: Submission Rule, Due Date; spec 0077): a Metric that adds up all values collects a total
-- that becomes final after the period's Due Date. Until then its period is 'submitted' and marked here, so that
-- everything that reads the state alone still takes the number for one that is not final.
alter table public.period_states add column so_far boolean not null default false;
comment on column public.period_states.so_far is 'With state submitted: a running total that is not final yet. A Workflow run after the Due Date, or Close the period, takes it onward.';

-- Undo (GLOSSARY: Undo): a running total is never taken as settled, so putting one back has the Workflow look at it
-- again, which keeps it running or, after the Due Date, takes it onward. Marked as the value is recorded.
create function distrust_running_total() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from period_states s where s.metric_id = new.metric_id and s.period_start = new.period_start and s.state = 'submitted' and s.so_far) then
    new.previous_state_trusted := false;
  end if;
  return new;
end $$;
revoke all on function distrust_running_total() from public, anon, authenticated;
create trigger value_recordings_running_total before insert on value_recordings for each row execute function distrust_running_total();
