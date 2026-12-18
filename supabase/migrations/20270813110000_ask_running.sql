-- One running question per person (spec 0119, "Caps, kill switch and errors": one running question per person at a time). A row says
-- "this person's question is being answered since <time>"; a second question while it stands is refused and is neither queued nor counted.
-- A row older than the lease (the caller's hard limit plus a margin) counts as gone, so a crashed process never locks a person out.
-- Holds who and when, never a word of the question. Written by the core only (service role); no browser role has a grant. Add-only.
create table ask_running (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (workspace_id, person_id)
);
create index ask_running_person on ask_running (person_id);
alter table ask_running enable row level security;
revoke all on table ask_running from public, anon, authenticated;
select attach_demo_guard('ask_running');
-- A Showcase or Practice Workspace reaches no provider.
create trigger practice_refuses before insert or update on ask_running for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('ask_running', 'The demo asks no questions with a Model Key (spec 0119).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their row.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('ask_running', 'person_id', 'erased', 'row');

-- Takes the person's one place if it is free (or the earlier one is older than the lease): one statement, so two questions at the same
-- moment cannot both get it. A time means the caller may run and must give the place back with that same time (so a slow earlier run cannot free a later run's place); null means it is taken.
create function ask_take_slot(p_workspace uuid, p_person text, p_lease_seconds integer) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_started timestamptz;
begin
  insert into ask_running (workspace_id, person_id, started_at) values (p_workspace, p_person, clock_timestamp())
    on conflict (workspace_id, person_id) do update set started_at = clock_timestamp()
      where ask_running.started_at < clock_timestamp() - make_interval(secs => greatest(p_lease_seconds, 1))
    returning started_at into v_started;
  return v_started;
end $$;
revoke all on function ask_take_slot(uuid, text, integer) from public, anon, authenticated;
grant execute on function ask_take_slot(uuid, text, integer) to service_role;

-- Gives the place back (on finish, on error, on the hard limit).
create function ask_release_slot(p_workspace uuid, p_person text, p_started timestamptz) returns void
language sql security definer set search_path = public as $$
  delete from ask_running where workspace_id = p_workspace and person_id = p_person and started_at = p_started;
$$;
revoke all on function ask_release_slot(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function ask_release_slot(uuid, text, timestamptz) to service_role;
