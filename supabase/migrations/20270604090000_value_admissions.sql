-- Daily limits on submitted values, whatever the way in (GLOSSARY: Installation Settings). Add-only.

-- One row per value the core admitted, counted over the last 24 hours against the limits per person, per Workspace and
-- per form link. Values of bulk intake (Feeds, pastes) are marked `bulk` and counted apart, against a limit of their own,
-- so a running Feed can never use up the room people's answers need. Rows are kept two days and pruned by the next admission of their Workspace. The person has no foreign
-- key on purpose: the row names no one once the person is gone, and it is old by then.
create table public.value_admissions (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  person_id text,
  link text,
  bulk boolean not null default false,
  at timestamptz not null default now()
);
create index on public.value_admissions (workspace_id, bulk, at);
create index on public.value_admissions (person_id, at) where person_id is not null;
create index on public.value_admissions (link, at) where link is not null;
-- Only the service role reads and writes them (the core).
alter table public.value_admissions enable row level security;
revoke all on public.value_admissions from public, anon, authenticated;
grant select, insert, delete on public.value_admissions to service_role;

-- Admits p_n values (of bulk intake with p_bulk, which counts only against the Workspace's bulk limit), or says which limit they would cross and when room frees up. The Workspace's (and so its links')
-- admissions and the person's run one at a time, so requests at the same moment share one count. Counted by index over
-- at most the limit's rows. With p_dry nothing is written (a batch asks first, then each value is admitted).
create function public.admit_values(
  p_ws uuid, p_person text, p_link text, p_n integer,
  p_ws_limit integer, p_person_limit integer, p_link_limit integer, p_dry boolean, p_bulk boolean default false
) returns table (ok boolean, which text, free_at timestamptz)
language plpgsql set search_path = public as $$
declare
  since timestamptz := now() - interval '24 hours';
  have integer;
  need integer;
  at_ timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-value-admission:' || p_ws::text));
  if p_person is not null then perform pg_advisory_xact_lock(hashtext('ziffr-value-admission-person:' || p_person::text)); end if;

  select count(*) into have from value_admissions where workspace_id = p_ws and bulk = p_bulk and at > since;
  if have + p_n > p_ws_limit then
    need := have + p_n - p_ws_limit;
    select va.at into at_ from value_admissions va where va.workspace_id = p_ws and va.bulk = p_bulk and va.at > since order by va.at, va.id offset need - 1 limit 1;
    return query select false, 'workspace'::text, coalesce(at_, now()) + interval '24 hours';
    return;
  end if;
  if p_person is not null then
    select count(*) into have from value_admissions where person_id = p_person and at > since;
    if have + p_n > p_person_limit then
      need := have + p_n - p_person_limit;
      select va.at into at_ from value_admissions va where va.person_id = p_person and va.at > since order by va.at, va.id offset need - 1 limit 1;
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
revoke execute on function public.admit_values(uuid, text, text, integer, integer, integer, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.admit_values(uuid, text, text, integer, integer, integer, integer, boolean, boolean) to service_role;

-- Erasing a person (spec 0071): a count row holds only the id and a time, nothing about what was sent; it is kept and ages out in two days.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('value_admissions', 'person_id', 'kept', null);

-- The demo is never counted here: everyone there acts as the same made-up people, so a shared count would let one visitor
-- lock the others out. Its values are held by the per-visit budget instead.
insert into demo_closed_tables (table_name, reason) values
  ('value_admissions', 'The demo is held by its per-visit budget, never by a count shared between visitors.')
on conflict (table_name) do nothing;
