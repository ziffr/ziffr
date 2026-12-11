-- Showcases from git, ticket 4 (spec 0102 decisions 15, 16 and 35): every applied Showcase File is a Showcase Version, kept as a row
-- (with the plan of what it builds, so a diff works after its file is gone) and, for the newest few, as a compressed copy of the
-- file itself. Service role only: RLS on, no policy, nothing granted; the core and nothing else reads or writes these tables.

-- 1. The last number given to a Version of a Showcase (1, 2, 3 ...). It only goes up, so a deleted row never frees a number.
alter table showcases add column version_seq integer not null default 0;

-- 2. One row per apply that changed something.
create table showcase_versions (
  id uuid primary key default gen_random_uuid(),
  showcase_uuid uuid not null references showcases (id) on delete cascade,
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  seq integer not null check (seq >= 1),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  runner_version integer,
  format text not null check (char_length(format) <= 60),
  meta_version text check (char_length(meta_version) <= 200),
  meta_label text check (char_length(meta_label) <= 200),
  -- Where it came from: {"kind":"git","repository":..,"commit":..,"ref":..,"run":..,"actor":..}, {"kind":"cli"} or {"kind":"rollback"}.
  -- Never a commit message and never an email address (decision 15); at most 1 KB.
  source jsonb not null default '{"kind":"cli"}'::jsonb check (jsonb_typeof(source) = 'object' and source ->> 'kind' in ('git', 'cli', 'rollback') and octet_length(source::text) <= 1024),
  restored_from integer,
  -- `verified` (taken from the CI system's signed token) or `stated` (sent by the client with a key: it can lie).
  provenance text not null default 'verified' check (provenance in ('verified', 'stated')),
  applied_at timestamptz not null default now(),
  applied_by text references profiles (id) on delete set null,
  -- What the job reported: counts and plain words, never a path or database text.
  result jsonb check (octet_length(result::text) <= 65536),
  -- The explain summary as JSON (at most 64 KB).
  plan jsonb check (octet_length(plan::text) <= 65536),
  state text not null check (state in ('live', 'superseded', 'failed', 'held')),
  pinned boolean not null default false,
  unique (showcase_uuid, seq)
);
create unique index showcase_versions_one_live on showcase_versions (showcase_uuid) where state = 'live';
create index showcase_versions_partner on showcase_versions (partner_id);
alter table showcase_versions enable row level security;

-- 3. The kept copies of files: gzip of the bytes as uploaded, one per Showcase and digest (a file applied twice is stored once).
create table showcase_version_bundles (
  showcase_uuid uuid not null references showcases (id) on delete cascade,
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  content_type text not null check (content_type in ('application/zip', 'application/json')),
  bytes bytea not null check (octet_length(bytes) <= 5100000),
  stored_at timestamptz not null default now(),
  primary key (showcase_uuid, digest)
);
create index showcase_version_bundles_partner on showcase_version_bundles (partner_id, stored_at);
alter table showcase_version_bundles enable row level security;

revoke all on showcase_versions, showcase_version_bundles from public, anon, authenticated;

-- 4. Trims the history of one Showcase (decision 16): the newest 50 rows stay (pinned and live rows always), copies stay for the
-- newest 10 Versions, the live one and up to 3 pinned ones, and the Partner's copies together stay within `p_quota` bytes, the
-- oldest unpinned first; the live Version's copy is never dropped.
create function showcase_versions_trim(p_showcase uuid, p_quota bigint) returns void language plpgsql security definer set search_path = public as $$
declare
  part uuid;
  cut integer;
  n integer;
begin
  select partner_id into part from showcases where id = p_showcase;
  if part is null then return; end if;
  select seq into cut from showcase_versions where showcase_uuid = p_showcase order by seq desc offset 50 limit 1;
  if cut is not null then
    delete from showcase_versions where showcase_uuid = p_showcase and seq <= cut and not pinned and state <> 'live';
  end if;
  delete from showcase_version_bundles b where b.showcase_uuid = p_showcase and b.digest not in (
    select digest from (select digest from showcase_versions where showcase_uuid = p_showcase order by seq desc limit 10) newest
    union select digest from showcase_versions where showcase_uuid = p_showcase and state = 'live'
    union select digest from (select digest from showcase_versions where showcase_uuid = p_showcase and pinned order by seq desc limit 3) kept
  );
  loop
    exit when (select coalesce(sum(octet_length(bytes)), 0) from showcase_version_bundles where partner_id = part) <= p_quota;
    delete from showcase_version_bundles x where (x.showcase_uuid, x.digest) = (
      select b.showcase_uuid, b.digest from showcase_version_bundles b
      where b.partner_id = part and not exists (
        select 1 from showcase_versions v where v.showcase_uuid = b.showcase_uuid and v.digest = b.digest and (v.state = 'live' or v.pinned)
      )
      order by b.stored_at, b.digest limit 1
    );
    get diagnostics n = row_count;
    exit when n = 0;
  end loop;
end $$;
revoke all on function showcase_versions_trim(uuid, bigint) from public, anon, authenticated;
grant execute on function showcase_versions_trim(uuid, bigint) to service_role;

-- 5. Records one Version under a lock on the Showcase: takes the next number, keeps the copy (once per digest), makes the new live
-- Version the live one (the earlier one is superseded) and trims. A `failed` Version leaves the live one as it is. Answers its number.
create function showcase_version_record(
  p_showcase uuid, p_digest text, p_runner integer, p_format text, p_meta_version text, p_meta_label text, p_source jsonb,
  p_restored_from integer, p_provenance text, p_by text, p_result jsonb, p_plan jsonb, p_state text, p_bytes bytea, p_type text, p_quota bigint
) returns integer language plpgsql security definer set search_path = public as $$
declare
  part uuid;
  made integer;
begin
  select partner_id into part from showcases where id = p_showcase for update;
  if part is null then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  if p_state not in ('live', 'failed', 'held') then raise exception using errcode = 'ZF4S2', message = 'showcase_version_state'; end if;
  -- The 200 MB allowance is the Partner's, so two Showcases of one Partner record one after the other (the lock order of the
  -- upload and build quotas: the Showcase, then the Partner).
  perform 1 from showcase_partners where id = part for update;
  update showcases set version_seq = version_seq + 1 where id = p_showcase returning version_seq into made;
  insert into showcase_version_bundles (showcase_uuid, partner_id, digest, content_type, bytes) values (p_showcase, part, p_digest, p_type, p_bytes)
    on conflict (showcase_uuid, digest) do nothing;
  if p_state = 'live' then
    update showcase_versions set state = 'superseded' where showcase_uuid = p_showcase and state = 'live';
  end if;
  insert into showcase_versions (showcase_uuid, partner_id, seq, digest, runner_version, format, meta_version, meta_label, source, restored_from, provenance, applied_by, result, plan, state)
    values (p_showcase, part, made, p_digest, p_runner, p_format, p_meta_version, p_meta_label, p_source, p_restored_from, p_provenance, p_by, p_result, p_plan, p_state);
  perform showcase_versions_trim(p_showcase, p_quota);
  return made;
end $$;
revoke all on function showcase_version_record(uuid, text, integer, text, text, text, jsonb, integer, text, text, jsonb, jsonb, text, bytea, text, bigint) from public, anon, authenticated;
grant execute on function showcase_version_record(uuid, text, integer, text, text, text, jsonb, integer, text, text, jsonb, jsonb, text, bytea, text, bigint) to service_role;

-- 6. What erasing a person does with these (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_versions', 'applied_by', 'erased', 'value');
