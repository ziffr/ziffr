-- Connect your GitHub repository (spec 0144): the branch the connection's workflow file runs from, fixed by the first
-- accepted token on a branch. A token of another branch is refused from then on.
alter table public.github_connections
  add column branch text check (branch in ('main', 'master'));
