-- A Practice Workspace is outside every plan, limit and pool (spec 0063), and now every person has one (spec 0063, 2026-12-21).
-- So that it is no free extra capacity, it holds at most as many Metrics as the demo does plus a small margin: a hard stop,
-- with no grace days, whatever the plan. A Workspace that is no Practice Workspace is not touched by this.
create or replace function practice_metric_cap() returns trigger language plpgsql security definer set search_path = public as $$
declare v_cap int;
begin
  if not exists (select 1 from workspaces where id = new.workspace_id and practice_for is not null) then return new; end if;
  select count(*)::int + 25 into v_cap from metrics where workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid;
  if (select count(*) from metrics where workspace_id = new.workspace_id) >= v_cap then
    raise exception 'A Practice Workspace holds at most % Metrics.', v_cap using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function practice_metric_cap() from public, anon, authenticated;
drop trigger if exists practice_metric_cap on metrics;
create trigger practice_metric_cap before insert on metrics for each row execute function practice_metric_cap();
