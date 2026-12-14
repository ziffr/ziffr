-- The CI update path (spec 0102 ticket 8b, decision 26; GLOSSARY: Showcase Trust, Showcase Key): a GitHub Actions workflow proves who it
-- is with its ID token and gets a Showcase Key that lives 15 minutes, for one Showcase, with showcase:build only.
-- 1. A Showcase Key now has a kind: 'standard' (a person's own, as before) or 'ephemeral' (made by the exchange, bound to the Trust that
--    allowed it, gone with the Trust). The database itself refuses an ephemeral key that lasts over an hour, holds another scope than
--    showcase:build or is not limited to one Showcase, so a bug in the core cannot mint a wider one.
-- 2. A store of the tokens already used, so one token (jti) and one workflow run (run id and attempt) exchange once. Only a hash of
--    the token's id is kept, until the token would have run out; it goes with its Trust, and so with the Showcase and the Partner.
-- Add-only. No workspace_id and no demo row: ziffr.demo_seed is not set. Row Level Security is on with no policy and every grant is
-- revoked from the browser's roles, as for `showcase_trusts`.

alter table showcase_keys add column kind text not null default 'standard' check (kind in ('standard', 'ephemeral'));
alter table showcase_keys add column trust_id uuid references showcase_trusts (id) on delete cascade;
alter table showcase_keys add constraint showcase_keys_ephemeral_shape check (
  (kind = 'standard' and trust_id is null)
  or (kind = 'ephemeral' and trust_id is not null and showcase_id is not null and scopes = array['showcase:build']
      and expires_at <= created_at + interval '1 hour')
);
create index showcase_keys_trust on showcase_keys (trust_id) where trust_id is not null;

create table showcase_oidc_tokens (
  id bigint generated always as identity primary key,
  trust_id uuid not null references showcase_trusts (id) on delete cascade,
  -- SHA-256 of the token's id (never the token). Unique across Trusts: GitHub's ids do not repeat.
  jti_hash text not null unique check (jti_hash ~ '^[0-9a-f]{64}$'),
  -- "<run id>:<attempt>": one exchange per workflow run attempt.
  run_key text not null check (run_key ~ '^[0-9]{1,20}:[0-9]{1,6}$'),
  keep_until timestamptz not null,
  created_at timestamptz not null default now(),
  unique (trust_id, run_key)
);
create index showcase_oidc_tokens_keep on showcase_oidc_tokens (keep_until);
alter table showcase_oidc_tokens enable row level security;
revoke all on showcase_oidc_tokens from public, anon, authenticated;
