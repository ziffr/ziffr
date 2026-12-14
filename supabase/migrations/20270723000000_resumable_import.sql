-- Resumable Workspace import (spec 0111 ticket 7, #2772). A long import that stops (the server restarted, the job timed out)
-- is no longer undone at once: the job row keeps a checkpoint (how far the values were written, and what the writer knows of
-- what it made) and the SHA-256 of the whole file, and the sweep marks it `stopped` instead of `failed`. The person may then
-- give the same file again and it continues from the checkpoint; a stopped job nobody resumed is undone after a longer time.
-- No new table (the demo guard on workspace_imports covers it). Add-only. Down path (by hand): drop the two columns, restore the check.
alter table workspace_imports add column if not exists file_digest text check (file_digest is null or file_digest ~ '^sha256:[0-9a-f]{64}$');
alter table workspace_imports add column if not exists checkpoint jsonb check (checkpoint is null or pg_column_size(checkpoint) <= 8000000);
alter table workspace_imports drop constraint if exists workspace_imports_status_check;
alter table workspace_imports add constraint workspace_imports_status_check check (status in ('uploading', 'checking', 'importing', 'done', 'failed', 'stopped'));

-- A run token (review of #2888): every claim of a job (the first start, each resume) sets a new `run_id`, and a process may write values only
-- while the job still carries its token. A stalled process that wakes after a resume took over finds another token and stops, so it can
-- neither write values twice nor undo the Workspace the resumed run is filling.
alter table workspace_imports add column if not exists run_id uuid;

-- Writes a batch of values (and their breakdown rows) only if the job is still this run's: the job row is locked `for share` in the same
-- transaction as the insert, so a resume's claim (an update of that row) waits for the insert to commit and its roll back then takes the
-- rows back, or comes first and the insert is refused. False when the job is no longer this run's. The columns are those of the first row
-- (every row of a batch has the same), quoted as identifiers; the function is for the server's own role only.
create or replace function import_write_values(p_job uuid, p_run uuid, p_observations jsonb, p_breakdown jsonb) returns boolean language plpgsql security definer set search_path = public as $$
declare cols text;
begin
  perform 1 from workspace_imports where id = p_job and run_id = p_run and status in ('uploading', 'checking', 'importing') for share;
  if not found then return false; end if;
  if jsonb_typeof(p_observations) = 'array' and jsonb_array_length(p_observations) > 0 then
    select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(p_observations -> 0) k;
    execute format('insert into observations (%1$s) select %1$s from jsonb_populate_recordset(null::observations, $1)', cols) using p_observations;
  end if;
  if jsonb_typeof(p_breakdown) = 'array' and jsonb_array_length(p_breakdown) > 0 then
    select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(p_breakdown -> 0) k;
    execute format('insert into breakdown_rows (%1$s) select %1$s from jsonb_populate_recordset(null::breakdown_rows, $1)', cols) using p_breakdown;
  end if;
  return true;
end $$;
revoke all on function import_write_values(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
