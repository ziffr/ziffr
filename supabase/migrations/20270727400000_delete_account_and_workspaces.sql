-- Delete account and its Workspaces (issue 2946 part 2; spec 0071; GLOSSARY: Deleted person, Installation Admin). The
-- Installation Admin's request to delete a person's account (account_deletions, seven days, Keep my account) gets a second
-- mode: 'account_and_workspaces' also deletes the Workspaces the person is the ONLY Owner of, when the day comes. The plan
-- (which Workspaces) is stored with the request and decided again by the job; the admin's reason is stored for the audit
-- and never shown to the people. While such a request stands, the Workspaces in its plan take no new Metrics, values,
-- dashboards or decks ("closing"): the rule is read from the request itself, so keeping or cancelling it ends the closing
-- with nothing else to undo. Nothing here has a workspace_id column on account_deletions, so the demo guard does not apply.
alter table account_deletions
  add column mode text not null default 'account_only' check (mode in ('account_only', 'account_and_workspaces')),
  add column plan_workspace_ids uuid[] not null default '{}',
  add column reason text check (reason is null or char_length(reason) <= 300);

-- Whether a Workspace is in the plan of a waiting request to delete an account with its Workspaces.
create function workspace_closing_for_deletion(p_workspace uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from account_deletions d
    where d.confirmed_at is not null and d.mode = 'account_and_workspaces' and p_workspace = any (d.plan_workspace_ids));
$$;
revoke all on function workspace_closing_for_deletion(uuid) from public, anon, authenticated;

create function refuse_new_content_while_closing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if workspace_closing_for_deletion(new.workspace_id) then
    raise exception 'This Workspace is closing: its Owner''s account is being deleted, so it takes no new content.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function refuse_new_content_while_closing() from public, anon, authenticated;

create trigger metrics_closing before insert on metrics for each row execute function refuse_new_content_while_closing();
create trigger observations_closing before insert on observations for each row execute function refuse_new_content_while_closing();
create trigger dashboards_closing before insert on dashboards for each row execute function refuse_new_content_while_closing();
create trigger decks_closing before insert on decks for each row execute function refuse_new_content_while_closing();
