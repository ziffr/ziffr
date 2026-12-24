-- A list of saved App Looks per Workspace (spec 0121, ticket #3704; GLOSSARY: App Look). `workspaces.app_look` stays as the
-- copy of the applied look that screens read, so a page needs no further query; triggers here keep it in step. A person's
-- choice moves to their membership, so it is per Workspace (`profiles.app_look_choice` is no longer read).

create table app_looks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  look jsonb not null check (jsonb_typeof(look) = 'object' and length(look::text) <= 12000),
  applied boolean not null default false,
  created_at timestamptz not null default now()
);
create index on app_looks (workspace_id);
create unique index app_looks_one_applied on app_looks (workspace_id) where applied;
alter table app_looks enable row level security;
revoke all on table app_looks from public, anon, authenticated;

-- 'workspace' (the applied one), 'ziffr', or the id of a saved look. No foreign key: an id that is gone reads as 'workspace'.
alter table memberships add column app_look_choice text not null default 'workspace' check (length(app_look_choice) <= 36);

-- What a Workspace has today becomes its first saved look, applied; what a person chose today holds in each of their Workspaces.
do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  insert into app_looks (workspace_id, name, look, applied)
    select id, 'Workspace look', app_look, true from workspaces where app_look is not null;
  update memberships m set app_look_choice = 'ziffr' from profiles p where p.id = m.user_id and p.app_look_choice = 'ziffr';
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;

select attach_demo_guard('app_looks');
insert into demo_closed_tables (table_name, reason) values
  ('app_looks', 'The Workspace''s App Looks are not changed in the demo.');

-- At most 20 per Workspace, also when two are added at once: the Workspace's row is the queue.
create function app_looks_cap() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = new.workspace_id for no key update;
  if (select count(*) from app_looks where workspace_id = new.workspace_id) >= 20 then
    raise exception 'A Workspace keeps at most 20 App Looks.' using errcode = 'ZF4LK';
  end if;
  return new;
end $$;
create trigger app_looks_cap before insert on app_looks for each row execute function app_looks_cap();

create function app_looks_keep_copy() returns trigger language plpgsql security definer set search_path = public as $$
declare w uuid;
begin
  if tg_op = 'INSERT' then
    if not new.applied then return null; end if;
    w := new.workspace_id;
  elsif tg_op = 'UPDATE' then
    if not (new.applied or old.applied) then return null; end if;
    w := new.workspace_id;
  else
    if not old.applied then return null; end if;
    w := old.workspace_id;
  end if;
  update workspaces set app_look = (select look from app_looks where workspace_id = w and applied) where id = w;
  return null;
end $$;
create trigger app_looks_keep_copy after insert or update of look, applied or delete on app_looks
  for each row execute function app_looks_keep_copy();

-- Applies one saved look (p_id null: back to Ziffr's own) in one transaction. False when the Workspace has no such look.
create function app_look_apply(p_workspace uuid, p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from app_looks where workspace_id = p_workspace order by id for update;
  if p_id is not null and not exists (select 1 from app_looks where id = p_id and workspace_id = p_workspace) then
    return false;
  end if;
  update app_looks set applied = false where workspace_id = p_workspace and applied and id is distinct from p_id;
  if p_id is null then
    update workspaces set app_look = null where id = p_workspace;
  else
    update app_looks set applied = true where id = p_id and workspace_id = p_workspace and not applied;
  end if;
  return true;
end $$;
revoke execute on function app_look_apply(uuid, uuid) from public, anon, authenticated;
grant execute on function app_look_apply(uuid, uuid) to service_role;
revoke execute on function app_looks_cap() from public, anon, authenticated;
revoke execute on function app_looks_keep_copy() from public, anon, authenticated;
