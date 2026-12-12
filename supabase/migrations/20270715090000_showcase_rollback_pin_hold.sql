-- Showcases from git, ticket 6 (spec 0102 decisions 16, 18 and 22): rollback, pin and hold. No new table.
-- 1. A Showcase may be held: a pin (or a hold by a Builder) keeps what is live, and a file pushed meanwhile is kept as a `held`
--    Showcase Version and not built. Who held it and when are kept for the screen and the audit; the person is a reference that
--    erasing a person empties (the column is nullable), the hold itself stays.
alter table showcases
  add column held boolean not null default false,
  add column held_at timestamptz,
  add column held_by text references profiles (id) on delete set null;
insert into person_references (table_name, column_name, treatment, erasing) values ('showcases', 'held_by', 'erased', 'value');

-- 2. Recording a Version: as before, and now (a) only the newest `held` Version is kept, and (b) a Version that goes live takes the
--    held Version of the same file with it (the held one has become the live one). Same signature, so the job and its callers stay.
create or replace function showcase_version_record(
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
  perform 1 from showcase_partners where id = part for update;
  update showcases set version_seq = version_seq + 1 where id = p_showcase returning version_seq into made;
  insert into showcase_version_bundles (showcase_uuid, partner_id, digest, content_type, bytes) values (p_showcase, part, p_digest, p_type, p_bytes)
    on conflict (showcase_uuid, digest) do nothing;
  if p_state = 'live' then
    update showcase_versions set state = 'superseded' where showcase_uuid = p_showcase and state = 'live';
    delete from showcase_versions where showcase_uuid = p_showcase and state = 'held' and digest = p_digest and not pinned;
  elsif p_state = 'held' then
    delete from showcase_versions where showcase_uuid = p_showcase and state = 'held' and not pinned;
  end if;
  insert into showcase_versions (showcase_uuid, partner_id, seq, digest, runner_version, format, meta_version, meta_label, source, restored_from, provenance, applied_by, result, plan, state)
    values (p_showcase, part, made, p_digest, p_runner, p_format, p_meta_version, p_meta_label, p_source, p_restored_from, p_provenance, p_by, p_result, p_plan, p_state);
  perform showcase_versions_trim(p_showcase, p_quota);
  return made;
end $$;

-- 3. Pins a Version (at most `p_max` pinned in one Showcase): its file is kept past the newest ten and the Showcase is held. Only a
--    Version whose file is still kept can be pinned, and not a failed or a held one. Under the Showcase's lock.
create function showcase_version_pin(p_showcase uuid, p_seq integer, p_by text, p_max integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  v showcase_versions%rowtype;
begin
  perform 1 from showcases where id = p_showcase for update;
  if not found then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  select * into v from showcase_versions where showcase_uuid = p_showcase and seq = p_seq;
  if not found then raise exception using errcode = 'ZF4S2', message = 'showcase_version_gone'; end if;
  if v.state in ('failed', 'held') then raise exception using errcode = 'ZF4S2', message = 'showcase_version_unpinnable'; end if;
  if not exists (select 1 from showcase_version_bundles where showcase_uuid = p_showcase and digest = v.digest) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_bundle_gone';
  end if;
  if not v.pinned and (select count(*) from showcase_versions where showcase_uuid = p_showcase and pinned) >= p_max then
    raise exception using errcode = 'ZF4S2', message = 'showcase_pin_limit';
  end if;
  update showcase_versions set pinned = true where id = v.id;
  update showcases set held = true, held_at = coalesce(held_at, now()), held_by = p_by where id = p_showcase and not held;
end $$;
revoke all on function showcase_version_pin(uuid, integer, text, integer) from public, anon, authenticated;
grant execute on function showcase_version_pin(uuid, integer, text, integer) to service_role;

-- 4. Takes a pin away (of one Version, or of all when `p_seq` is null) and answers how many pins are left.
create function showcase_version_unpin(p_showcase uuid, p_seq integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  left_over integer;
begin
  perform 1 from showcases where id = p_showcase for update;
  if not found then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  if p_seq is not null and not exists (select 1 from showcase_versions where showcase_uuid = p_showcase and seq = p_seq) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_version_gone';
  end if;
  update showcase_versions set pinned = false where showcase_uuid = p_showcase and pinned and (p_seq is null or seq = p_seq);
  select count(*) into left_over from showcase_versions where showcase_uuid = p_showcase and pinned;
  return left_over;
end $$;
revoke all on function showcase_version_unpin(uuid, integer) from public, anon, authenticated;
grant execute on function showcase_version_unpin(uuid, integer) to service_role;

-- 5. Sets or ends the hold of a Showcase, under its lock.
create function showcase_hold_set(p_showcase uuid, p_held boolean, p_by text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from showcases where id = p_showcase for update;
  if not found then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  if p_held then
    update showcases set held = true, held_at = coalesce(held_at, now()), held_by = p_by where id = p_showcase and not held;
  else
    update showcases set held = false, held_at = null, held_by = null where id = p_showcase;
  end if;
end $$;
revoke all on function showcase_hold_set(uuid, boolean, text) from public, anon, authenticated;
grant execute on function showcase_hold_set(uuid, boolean, text) to service_role;
