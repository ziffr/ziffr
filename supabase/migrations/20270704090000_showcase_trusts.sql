-- Showcase Trusts (spec 0102 ticket 8a, decisions 26 to 28; GLOSSARY: Showcase Trust, Linked Showcase): the Partner's statement that one
-- repository, from named branches and one named workflow, may update one Showcase. A Showcase that has a Trust is linked.
-- One Trust per Showcase (the Showcase's id is unique), which goes with the Showcase and with its Partner. The numeric ids of the
-- repository and its owner are what is compared later (a renamed or transferred repository does not match). Refs are exact, no
-- wildcards. Set only by a Showcase Admin, in the core; read and written through the service role only.
-- Add-only. No workspace_id and no demo row: ziffr.demo_seed is not set. Row Level Security is on with no policy and every grant is
-- revoked from the browser's roles, as for `showcase_keys`.

create table showcase_trusts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  showcase_id uuid not null unique references showcases (id) on delete cascade,
  -- The identity provider whose tokens count; one value today, a field so a second one is an addition.
  issuer text not null default 'https://token.actions.githubusercontent.com' check (issuer = 'https://token.actions.githubusercontent.com'),
  repository text not null check (repository ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$'),
  repository_id bigint not null check (repository_id > 0 and repository_id <= 9007199254740991),
  github_account_id bigint not null check (github_account_id > 0 and github_account_id <= 9007199254740991),
  refs text[] not null check (cardinality(refs) between 1 and 5 and array_position(refs, null) is null),
  workflow text not null check (char_length(workflow) <= 300 and workflow ~ '^\.github/workflows/[A-Za-z0-9._-]{1,100}\.ya?ml@refs/heads/[A-Za-z0-9._/-]{1,200}$'),
  environment text check (environment is null or environment ~ '^[A-Za-z0-9._-]{1,60}$'),
  -- Whether pull requests of the repository may make Preview Showcases, and how many may be open at once.
  preview boolean not null default false,
  max_previews integer not null default 3 check (max_previews between 1 and 10),
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Exact branch names (no wildcards): the refs joined by a bar must be refs/heads/<name> each, with no "..", "//", trailing "/" or ".lock".
  check (array_to_string(refs, '|') ~ '^refs/heads/[A-Za-z0-9._/-]{1,200}(\|refs/heads/[A-Za-z0-9._/-]{1,200})*$' and array_to_string(refs, '|') !~ '\.\.|//|/(\||$)|\.lock(\||$)')
);
create index showcase_trusts_partner on showcase_trusts (partner_id);
alter table showcase_trusts enable row level security;
revoke all on showcase_trusts from public, anon, authenticated;

-- The Trust's Partner is the Showcase's own Partner, on insert and on update (no foreign key can say it without changing `showcases`).
create function showcase_trusts_own_partner() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from showcases where id = new.showcase_id and partner_id = new.partner_id) then
    raise exception 'a Trust belongs to the Partner of its Showcase';
  end if;
  return new;
end $$;
create trigger showcase_trusts_own_partner before insert or update of partner_id, showcase_id on showcase_trusts for each row execute function showcase_trusts_own_partner();
revoke all on function showcase_trusts_own_partner() from public, anon, authenticated;

-- What erasing a person does here (spec 0071): the person who made a Trust is cleared from it (on delete set null), the Trust stays.
-- `github_account_id` is the GitHub owner account number, not a person of Ziffr.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_trusts', 'created_by', 'erased', 'value');
