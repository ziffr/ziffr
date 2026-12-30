-- Connect your GitHub repository (spec 0144): each connection's workflow file has a name of its own, so a repository can
-- hold the files of several Workspaces or sites. Connections made before may hold the one shared name, and keep sending.
alter table public.github_connections
  add column shared_file boolean not null default false;
update public.github_connections set shared_file = true where audience is not null;
