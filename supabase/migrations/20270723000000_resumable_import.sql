-- Resumable Workspace import (spec 0111 ticket 7, #2772). A long import that stops (the server restarted, the job timed out)
-- is no longer undone at once: the job row keeps a checkpoint (how far the values were written, and what the writer knows of
-- what it made) and the SHA-256 of the whole file, and the sweep marks it `stopped` instead of `failed`. The person may then
-- give the same file again and it continues from the checkpoint; a stopped job nobody resumed is undone after a longer time.
-- No new table (the demo guard on workspace_imports covers it). Add-only. Down path (by hand): drop the two columns, restore the check.
alter table workspace_imports add column if not exists file_digest text check (file_digest is null or file_digest ~ '^sha256:[0-9a-f]{64}$');
alter table workspace_imports add column if not exists checkpoint jsonb check (checkpoint is null or pg_column_size(checkpoint) <= 8000000);
alter table workspace_imports drop constraint if exists workspace_imports_status_check;
alter table workspace_imports add constraint workspace_imports_status_check check (status in ('uploading', 'checking', 'importing', 'done', 'failed', 'stopped'));
