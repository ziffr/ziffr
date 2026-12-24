-- Promotion (GLOSSARY: Promotion; spec 0136, ticket #3658): what was last promoted between two Workspaces, so that a later
-- preview knows which side changed since. One row per pair of Workspaces (either direction) and part. It holds no
-- definition, only a hash per field (keyed with the Workspace Key where the Workspace seals). Written by applying.
create table public.promotion_bases (
  workspace_a uuid not null references public.workspaces (id) on delete cascade,
  workspace_b uuid not null references public.workspaces (id) on delete cascade,
  kind text not null,
  lineage_id uuid not null,
  fields jsonb not null,
  promoted_at timestamptz not null default now(),
  primary key (workspace_a, workspace_b, kind, lineage_id),
  check (workspace_a < workspace_b)
);
create index promotion_bases_b on public.promotion_bases (workspace_b);
alter table public.promotion_bases enable row level security;
revoke all on table public.promotion_bases from public, anon, authenticated;
