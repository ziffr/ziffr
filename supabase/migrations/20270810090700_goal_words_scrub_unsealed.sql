-- Erase for good of a Value Note empties the words a Goal tile kept in a Snapshot (spec 0122, #3238). On an Installation without
-- ZIFFR_SECRETS_KEY (and for a Workspace that has no key) the frozen data is plain, so seal_json could not change it: the trigger lets
-- seal_json change `frozen.data` only into one sealed text. This adds the one other change it may make to plain data: the words of
-- a Goal tile entry (`data.goals.<metric>.note` becomes null and its `noteId` goes). Everything else stays as it was; sealed data
-- is untouched by this rule (frozen_data_resealed still decides there).
-- Exact: each entry that changes must name a note (`noteId`) of this same Workspace that was erased for good, so no call can empty a note that
-- was not erased.
create function frozen_goal_notes_emptied(old jsonb, new jsonb, ws uuid) returns boolean language sql stable as $$
  select coalesce(
    (old - 'data') = (new - 'data')
    and jsonb_typeof(old -> 'data') = 'object' and jsonb_typeof(new -> 'data') = 'object'
    and not (old -> 'data') ? 'sealed' and not (new -> 'data') ? 'sealed'
    and jsonb_typeof(old #> '{data,goals}') = 'object' and jsonb_typeof(new #> '{data,goals}') = 'object'
    and ((old -> 'data') - 'goals') = ((new -> 'data') - 'goals')
    and (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(old #> '{data,goals}') k)
      = (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(new #> '{data,goals}') k)
    and not exists (
      select 1 from jsonb_each(old #> '{data,goals}') o join jsonb_each(new #> '{data,goals}') n using (key)
      where o.value is distinct from n.value
        and not (jsonb_typeof(o.value) = 'object' and jsonb_typeof(n.value) = 'object'
                 and (o.value - 'note' - 'noteId') = (n.value - 'note' - 'noteId')
                 and coalesce(n.value -> 'note' = 'null'::jsonb, false) and not n.value ? 'noteId'
                 and jsonb_typeof(o.value -> 'noteId') = 'number'
                 and exists (select 1 from value_notes v where v.workspace_id = ws and v.id = (o.value ->> 'noteId')::bigint and v.erased_at is not null))
    ), false)
$$;
revoke all on function frozen_goal_notes_emptied(jsonb, jsonb, uuid) from public, anon, authenticated;

create or replace function dashboard_snapshots_keep_frozen() returns trigger language plpgsql as $$
begin
  if new.workspace_id is distinct from old.workspace_id or new.dashboard_id is distinct from old.dashboard_id
    or new.period_kind is distinct from old.period_kind or new.period_start is distinct from old.period_start
    or new.period_end is distinct from old.period_end or new.taken_by is distinct from old.taken_by
    or new.taken_at is distinct from old.taken_at or new.automatic is distinct from old.automatic then
    raise exception 'A Snapshot keeps its period and who took it.' using errcode = 'ZF403';
  end if;
  if old.deleted_at is not null and (new.deleted_at is null or new.frozen is not null) then
    raise exception 'A deleted Snapshot stays deleted.' using errcode = 'ZF403';
  end if;
  if new.frozen is distinct from old.frozen and not (new.frozen is null and new.deleted_at is not null)
     and not (
       current_setting('ziffr.sealing_json', true) = 'on'
       and current_user = (select pg_get_userbyid(proowner) from pg_proc where oid = 'seal_json(uuid,text,text,bigint,jsonb,jsonb)'::regprocedure)
       and old.frozen is not null and new.frozen is not null
       and ((frozen_without_labels(new.frozen) = frozen_without_labels(old.frozen) and frozen_labels_resealed(old.frozen, new.frozen))
            or frozen_data_resealed(old.frozen, new.frozen)
            or frozen_goal_notes_emptied(old.frozen, new.frozen, new.workspace_id))
     ) then
    raise exception 'A Snapshot''s numbers never change.' using errcode = 'ZF403';
  end if;
  return new;
end;
$$;

-- An erase for good whose scrub of the stored copies is not finished yet: set with the erase, cleared when every copy was emptied. A job
-- and the next erase, Snapshot or frozen View Link finish what is left.
alter table value_notes add column scrub_pending_at timestamptz;
create index value_notes_scrub_pending on value_notes (scrub_pending_at) where scrub_pending_at is not null;
