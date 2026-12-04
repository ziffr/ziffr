-- Home's "Stuck with others" (spec 0080, ticket #1678; GLOSSARY: Prompt, Metric Owner): "Ask again" sends a late
-- Submitter their request once more. It rests ten minutes per Metric and Submitter, kept here so two presses at once
-- send one message, not two. A row says only that and when; it holds no words.
create table ask_again_claims (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  submitter_id text not null references profiles(id) on delete cascade,
  asked_at timestamptz not null default now(),
  primary key (metric_id, submitter_id)
);
alter table ask_again_claims enable row level security;
revoke all on ask_again_claims from public, anon, authenticated;
select attach_demo_guard('ask_again_claims');

-- The demo is read-only for visitors (spec 0051): closed, and Ask again is refused there.
insert into demo_closed_tables (table_name, reason) values
  ('ask_again_claims', 'Closed until a ticket of spec 0051 opens it: the demo is read-only for visitors.')
on conflict (table_name) do nothing;

-- The inventory of what holds a person (spec 0071): the rest period goes when they are erased.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('ask_again_claims', 'submitter_id', 'erased', 'row');

-- true when this press may ask; false when this Metric was asked of this Submitter by Ask again in the last ten minutes.
create or replace function claim_ask_again(p_workspace uuid, p_metric bigint, p_submitter text)
returns boolean language plpgsql security definer set search_path = public as $$
declare taken boolean;
begin
  insert into ask_again_claims (workspace_id, metric_id, submitter_id, asked_at) values (p_workspace, p_metric, p_submitter, now())
    on conflict (metric_id, submitter_id) do update set asked_at = now() where ask_again_claims.asked_at < now() - interval '10 minutes'
    returning true into taken;
  return coalesce(taken, false);
end $$;

revoke execute on function claim_ask_again(uuid, bigint, text) from public, anon, authenticated;
grant execute on function claim_ask_again(uuid, bigint, text) to service_role;
