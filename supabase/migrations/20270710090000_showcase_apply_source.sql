-- Showcases from git, ticket 5 (spec 0102 decisions 21 and 23): an apply may say where its file came from, and a Showcase may be
-- linked to one repository. Two small columns, no new table.
-- 1. What the apply said about itself ({"kind":"git","repository":..,"commit":..,"ref":..}), kept on the job until the build ends and
--    then copied to the Showcase Version. `stated`: the client sent it with a key and it can lie. At most 1 KB, never a commit message.
alter table showcase_jobs
  add column source jsonb check (source is null or (jsonb_typeof(source) = 'object' and source ->> 'kind' in ('git', 'cli', 'rollback') and octet_length(source::text) <= 1024)),
  add column provenance text check (provenance is null or provenance in ('verified', 'stated'));
-- 2. The repository a Showcase is linked to (owner/name). While it is set, a push or apply that does not state this repository is
--    refused. Ticket 8b's Trust replaces the way it is set; nothing here sets it.
alter table showcases add column source_repo text check (source_repo is null or char_length(source_repo) <= 200);

-- 3. A dry run that sends a file costs a compile, so it takes one of the Partner's uploads per hour: counted and logged in one step
--    under the Partner's lock, so parallel dry runs cannot all pass the check.
create function showcase_dry_run_spend(p_partner uuid, p_uploads_per_hour integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from showcase_partners where id = p_partner for update;
  if (select count(*) from showcase_upload_log where partner_id = p_partner and at > now() - interval '1 hour') >= p_uploads_per_hour then
    raise exception using errcode = 'ZF4S2', message = 'showcase_upload_quota';
  end if;
  insert into showcase_upload_log (partner_id) values (p_partner);
end $$;
revoke all on function showcase_dry_run_spend(uuid, integer) from public, anon, authenticated;
grant execute on function showcase_dry_run_spend(uuid, integer) to service_role;
