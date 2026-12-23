-- A forecast held for Approval is listed in the Approvals message like a value (spec 0131, ticket #3507). Its line names
-- the forecast instead of an observation: exactly one of the two. A deleted forecast takes its line along.
alter table public.delivery_approvals alter column observation_id drop not null;
alter table public.delivery_approvals add column forecast_id uuid references public.forecasts (id) on delete cascade;
alter table public.delivery_approvals add constraint delivery_approvals_one_value check (num_nonnulls(observation_id, forecast_id) = 1);
create index delivery_approvals_forecast_id_idx on public.delivery_approvals (forecast_id) where forecast_id is not null;
