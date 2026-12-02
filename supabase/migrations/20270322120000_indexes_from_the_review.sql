-- Indexes from the database review (2 Dec 2026), measured on a volume seed
-- (500 Metrics, 330k values). Each index below is a foreign-key column that had
-- no index, so deleting a Metric, a value, a Prompt or a Workspace's rows scanned the whole
-- child table once per deleted row.
--
-- On a large installation these builds briefly lock writes to the table
-- (no CONCURRENTLY, because a migration runs in a transaction).
-- Partial indexes skip the rows where the column is empty, so they stay small.

-- Deleting a value or a Metric: the "deliveries.filled_in_observation_id" check ran 1467 ms for 1095 values, now 7 ms.
create index if not exists deliveries_filled_in_observation_idx
  on public.deliveries (filled_in_observation_id) where filled_in_observation_id is not null;

-- Deleting a value or a Metric: the "actions.observation_id" check, 142 ms to 6 ms for 1095 values.
create index if not exists actions_observation_idx
  on public.actions (observation_id) where observation_id is not null;

-- Deleting a Metric: Alert and Heads-up messages that name it (38 ms and 1.5 ms each, now under 3 ms).
create index if not exists deliveries_alert_metric_idx
  on public.deliveries (alert_metric_id) where alert_metric_id is not null;
create index if not exists deliveries_heads_up_metric_a_idx
  on public.deliveries (heads_up_metric_a) where heads_up_metric_a is not null;
create index if not exists deliveries_heads_up_metric_b_idx
  on public.deliveries (heads_up_metric_b) where heads_up_metric_b is not null;

-- Deleting a Prompt (and with it a Metric): its messages, 34 ms to 1.3 ms for 40 Prompts.
create index if not exists deliveries_prompt_idx
  on public.deliveries (prompt_id) where prompt_id is not null;

-- Deleting a Metric: its Prompts, 4.9 ms to 0.9 ms; also "Prompts of this Metric" lookups.
create index if not exists prompts_metric_idx
  on public.prompts (metric_id);
