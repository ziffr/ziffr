-- Showcase Workspaces (spec 0098, ticket "the Showcase Runner"; GLOSSARY: Showcase): the Workspaces and the Organisation a
-- Showcase File made, marked with the Showcase's id, so the Runner can find them again, change only what changed, and delete
-- exactly them and nothing else. The mark is set when the row is inserted and never changed (the shape the Showcase flag of
-- the next ticket reads: `workspaces.showcase_id`, so it needs no data move).

-- 1. The mark on a Workspace: the Showcase's id and the Workspace's slug in the file. Both or neither; one Workspace per slug.
alter table workspaces add column showcase_id text check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$');
alter table workspaces add column showcase_slug text check (showcase_slug ~ '^[a-z][a-z0-9-]{1,39}$');
alter table workspaces add constraint workspaces_showcase_whole check ((showcase_id is null) = (showcase_slug is null));
-- Never the demo, never a Practice Workspace, never a Trial Workspace: those have ways of their own.
alter table workspaces add constraint workspaces_showcase_alone
  check (showcase_id is null or (practice_for is null and trial_ends_at is null and join_domain is null and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid));
-- What the Runner built it from (a hash of the compiled records), so a second `apply` of the same file changes nothing. Not part of
-- the mark: the Runner may change it.
alter table workspaces add column showcase_digest text check (showcase_digest is null or char_length(showcase_digest) <= 64);
create unique index workspaces_one_showcase_slug on workspaces (showcase_id, showcase_slug) where showcase_id is not null;

create function showcase_mark_fixed() returns trigger language plpgsql set search_path = public as $$
begin
  if new.showcase_id is distinct from old.showcase_id or new.showcase_slug is distinct from old.showcase_slug
    or (old.showcase_id is not null and new.id is distinct from old.id) then
    raise exception using errcode = 'ZF4S0', message = 'showcase_mark_is_fixed';
  end if;
  return new;
end $$;
create trigger showcase_mark_fixed before update on workspaces for each row execute function showcase_mark_fixed();

-- 2. The mark on an Organisation: one Organisation per Showcase, so an Offer never crosses from one Showcase to another
-- (Offers stay inside an Organisation).
alter table organisations add column showcase_id text check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$');
create unique index organisations_one_per_showcase on organisations (showcase_id) where showcase_id is not null;
create function showcase_org_fixed() returns trigger language plpgsql set search_path = public as $$
begin
  if new.showcase_id is distinct from old.showcase_id then
    raise exception using errcode = 'ZF4S0', message = 'showcase_mark_is_fixed';
  end if;
  return new;
end $$;
create trigger showcase_org_fixed before update on organisations for each row execute function showcase_org_fixed();

-- 3. Made-up people may belong to a Showcase Workspace as they do to a Practice Workspace (the same table, the same
-- addresses under .invalid, the same "no sign-in" check). Only this one test of the earlier function changes.
create function is_showcase_workspace(p_workspace uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspaces where id = p_workspace and showcase_id is not null)
$$;
create or replace function made_up_person_fixed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.made_up_in is distinct from old.made_up_in then
    raise exception using errcode = 'ZF4P0', message = 'practice_mark_is_fixed';
  end if;
  if tg_op = 'INSERT' and new.made_up_in is not null and not (is_practice_workspace(new.made_up_in) or is_showcase_workspace(new.made_up_in)) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:profiles';
  end if;
  if new.contact_workspace is not null and is_practice_workspace(new.contact_workspace) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:profiles';
  end if;
  return new;
end $$;

-- 3b. Nothing is sent from a Showcase Workspace: its Deliveries stay in the Outbox, as a Practice Workspace's do. This is the
-- CURRENT body of the function (20270208110000_practice_allowances: a Delivery already `sending` may still be marked `sent`
-- with the same recipient, Connector and Workspace), with one change: the first test also holds every Showcase Delivery, and
-- no allowance can open it. The refusals of the other tables a Practice Workspace has (webhooks, channels) are for the
-- Showcase flag ticket.
create or replace function practice_holds_delivery() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not (is_practice_workspace(new.workspace_id) or is_showcase_workspace(new.workspace_id)) then return new; end if;
  if tg_op = 'UPDATE' and old.mail_state = 'sending' and new.mail_state = 'sent' and old.recipient_id = new.recipient_id and old.connector = new.connector
    and old.workspace_id = new.workspace_id then return new; end if;
  if practice_allows(tg_table_name, to_jsonb(new)) then return new; end if;
  if new.mail_state in ('sending', 'sent') then
    raise exception using errcode = 'ZF4P1', message = 'practice_sends_nothing';
  end if;
  if new.mail_state = 'queued' then new.mail_state := 'outbox'; end if;
  if new.mail_state = 'outbox' and new.last_error is null then new.last_error := case when is_showcase_workspace(new.workspace_id) then 'Showcase Workspace: nothing is sent.' else 'Practice Workspace: nothing is sent.' end; end if;
  return new;
end $$;

-- 4. Teardown: one Workspace of one Showcase goes, with its key and the people made for it, in one step. The one thing this
-- step can delete is the Workspace whose mark names this Showcase: it locks the row and checks the mark, which only the insert
-- could set (showcase_mark_fixed). Any other Workspace, the demo and a Practice Workspace included, is left as it is and the
-- answer is false. Nobody who can sign in and nobody who is a member somewhere else is deleted with it.
create function delete_showcase_workspace(p_workspace uuid, p_showcase text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  made_for_it text[];
begin
  if p_workspace is null or p_showcase is null or p_workspace = 'd3e00000-0000-4000-8000-000000000001'::uuid then return false; end if;
  perform 1 from workspaces where id = p_workspace and showcase_id = p_showcase for update;
  if not found then return false; end if;
  select coalesce(array_agg(p.id), '{}') into made_for_it from profiles p where p.made_up_in = p_workspace;
  -- The key first: whatever of the Workspace is left anywhere cannot be read (spec 0028).
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  delete from breakdown_rows where workspace_id = p_workspace;
  delete from observations where workspace_id = p_workspace;
  delete from intake_log where workspace_id = p_workspace;
  delete from workspaces where id = p_workspace;
  delete from profiles p where p.id = any (made_for_it) and p.auth_user_id is null
    and not exists (select 1 from memberships m where m.user_id = p.id)
    and not exists (select 1 from installation_admins a where a.person_id = p.id);
  return true;
end $$;
revoke execute on function delete_showcase_workspace(uuid, text) from public, anon, authenticated;
grant execute on function delete_showcase_workspace(uuid, text) to service_role;

-- 5. Teardown of the Organisation: only the one that carries this Showcase's mark, and only once no Workspace is left in it.
create function delete_showcase_organisation(p_organisation uuid, p_showcase text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_organisation is null or p_showcase is null then return false; end if;
  perform 1 from organisations where id = p_organisation and showcase_id = p_showcase for update;
  if not found then return false; end if;
  if exists (select 1 from workspaces where organisation_id = p_organisation) then return false; end if;
  delete from organisations where id = p_organisation and showcase_id = p_showcase;
  return true;
end $$;
revoke execute on function delete_showcase_organisation(uuid, text) from public, anon, authenticated;
grant execute on function delete_showcase_organisation(uuid, text) to service_role;

revoke execute on function showcase_mark_fixed(), showcase_org_fixed() from public, anon, authenticated;
revoke execute on function is_showcase_workspace(uuid) from public, anon, authenticated;
grant execute on function is_showcase_workspace(uuid) to service_role;
