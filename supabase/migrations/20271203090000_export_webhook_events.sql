-- The Webhook events of a Scheduled Export (GLOSSARY: Scheduled Export, Export Run, Webhook; spec 0132, ticket #3521):
-- `export.ready` once a run is written and, where it has a destination, pushed; `export.failed` when the run or its push
-- fails. Queued by the database on the change of state, so that every path (schedule, run now, the sweep, the settling of
-- pushes) tells once. The message is built at sending time and holds ids, counts, sizes and the API address. Add-only.

alter table webhook_sends drop constraint if exists webhook_sends_type_check;
alter table webhook_sends add constraint webhook_sends_type_check
  check (type in ('ping', 'action.created', 'action.updated', 'action.answered', 'action.done', 'value.recorded', 'value.unusual', 'alert.fired', 'export.ready', 'export.failed'));
alter table webhook_sends add column export_run_id uuid references export_runs(id) on delete cascade;
create index webhook_sends_export_run_idx on webhook_sends (export_run_id) where export_run_id is not null;

create function export_run_tells_webhook() returns trigger language plpgsql security definer set search_path = public as $$
declare event text;
begin
  if (new.status = 'failed' and old.status <> 'failed') or (new.push_state = 'failed' and old.push_state is distinct from 'failed') then
    event := 'export.failed';
  elsif new.status = 'ready' and (
    (old.status <> 'ready' and new.push_state is null)
    or (new.push_state = 'pushed' and old.push_state is distinct from 'pushed')
    -- The destination was removed while the run waited: it is written, and can still be fetched.
    or (new.push_state = 'cancelled' and old.push_state = 'waiting' and new.files_deleted_at is null)
  ) then
    event := 'export.ready';
  else
    return null;
  end if;
  begin
    -- The export's own Webhook, of the same Workspace, a Workspace's own, switched on, and only for an event it has chosen.
    insert into webhook_sends (workspace_id, webhook_id, type, export_run_id, source_type)
    select new.workspace_id, w.id, event, new.id, 'system'
      from scheduled_exports e join webhooks w on w.id = e.webhook_id and w.workspace_id = e.workspace_id
     where e.id = new.export_id and e.workspace_id = new.workspace_id
       and w.owner_id is null and w.disabled_at is null and w.events @> array[event];
  exception when others then
    -- Telling a Webhook never undoes the run.
    raise warning 'An export event could not be queued';
  end;
  return null;
end $$;
create trigger export_run_tells_webhook after update of status, push_state on export_runs for each row execute function export_run_tells_webhook();
revoke execute on function export_run_tells_webhook() from public, anon, authenticated;
grant execute on function export_run_tells_webhook() to service_role;
