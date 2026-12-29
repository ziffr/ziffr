-- Connect your GitHub repository (spec 0144): the branch is never learned from a token. It is main unless a person said
-- master, stored before any run is accepted.
update public.github_connections set branch = 'main' where branch is null;
alter table public.github_connections
  alter column branch set default 'main',
  alter column branch set not null;
