-- Made-up people answer inside a Practice Workspace (spec 0063, owner decision 2026-12-21): when the person asks one of
-- them a Question or gives them a Task, a canned answer is due a short moment later. This table is only that list of
-- answers still to come. Nothing here sends anything; the answer is written by the core as the made-up person, and the
-- message about it reaches the person through the usual path, which practice.ts and practice_allows still guard.
create table practice_replies (
  action_id int primary key references actions(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  due_at timestamptz not null,
  -- Set by whoever takes the answer, so two jobs at the same moment write it once.
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index practice_replies_due on practice_replies (due_at) where claimed_at is null;
alter table practice_replies enable row level security;
revoke all on table practice_replies from public, anon, authenticated;
select attach_demo_guard('practice_replies');
insert into demo_closed_tables (table_name, reason) values ('practice_replies', 'The demo is never a Practice Workspace (spec 0063).') on conflict (table_name) do nothing;

-- Only a Practice Workspace has any.
create function practice_replies_check() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_practice_workspace(new.workspace_id) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:practice_replies';
  end if;
  return new;
end $$;
create trigger practice_replies_only before insert or update on practice_replies for each row execute function practice_replies_check();
