-- Value limits are counted per Workspace, and form links have their own pool (GLOSSARY: Installation Settings). Add-only.
-- Replaces admit_values (same arguments): a person's count is taken inside the Workspace asked about, so one Workspace
-- cannot use up the person's room in another; and the Workspace's count is split in three pools, each against its own limit:
-- bulk intake (p_bulk), values that came by a form link (p_link not null), and people's own (everything else), so many
-- links can never use up the room people signed in need.
create index on public.value_admissions (workspace_id, person_id, at) where person_id is not null;

create or replace function public.admit_values(
  p_ws uuid, p_person text, p_link text, p_n integer,
  p_ws_limit integer, p_person_limit integer, p_link_limit integer, p_dry boolean, p_bulk boolean default false
) returns table (ok boolean, which text, free_at timestamptz)
language plpgsql set search_path = public as $$
declare
  since timestamptz := now() - interval '24 hours';
  by_link boolean := p_link is not null;
  have integer;
  need integer;
  at_ timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-value-admission:' || p_ws::text));
  if p_person is not null then perform pg_advisory_xact_lock(hashtext('ziffr-value-admission-person:' || p_person::text)); end if;

  select count(*) into have from value_admissions
    where workspace_id = p_ws and bulk = p_bulk and (link is not null) = by_link and at > since;
  if have + p_n > p_ws_limit then
    need := have + p_n - p_ws_limit;
    select va.at into at_ from value_admissions va
      where va.workspace_id = p_ws and va.bulk = p_bulk and (va.link is not null) = by_link and va.at > since
      order by va.at, va.id offset need - 1 limit 1;
    return query select false, case when by_link then 'workspace_links' else 'workspace' end, coalesce(at_, now()) + interval '24 hours';
    return;
  end if;
  if p_person is not null then
    select count(*) into have from value_admissions where workspace_id = p_ws and person_id = p_person and at > since;
    if have + p_n > p_person_limit then
      need := have + p_n - p_person_limit;
      select va.at into at_ from value_admissions va where va.workspace_id = p_ws and va.person_id = p_person and va.at > since order by va.at, va.id offset need - 1 limit 1;
      return query select false, 'person'::text, coalesce(at_, now()) + interval '24 hours';
      return;
    end if;
  end if;
  if p_link is not null then
    select count(*) into have from value_admissions where link = p_link and at > since;
    if have + p_n > p_link_limit then
      need := have + p_n - p_link_limit;
      select va.at into at_ from value_admissions va where va.link = p_link and va.at > since order by va.at, va.id offset need - 1 limit 1;
      return query select false, 'link'::text, coalesce(at_, now()) + interval '24 hours';
      return;
    end if;
  end if;
  if not p_dry then
    insert into value_admissions (workspace_id, person_id, link, bulk) select p_ws, p_person, p_link, p_bulk from generate_series(1, p_n);
    delete from value_admissions where workspace_id = p_ws and at < now() - interval '2 days';
  end if;
  return query select true, null::text, null::timestamptz;
end $$;
