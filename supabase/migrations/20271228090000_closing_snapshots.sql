-- Interim and Closing Snapshots (spec 0139; GLOSSARY: Snapshot, Interim Snapshot, Closing Snapshot). A period has exactly one
-- Closing Snapshot. A Snapshot taken by hand before the period is closed is an interim one; it never takes the
-- Closing one's place. Every Snapshot there is today counts as Closing.
alter table dashboard_snapshots add column if not exists interim boolean not null default false;

-- One Closing Snapshot per dashboard and period. Taking an interim one again replaces it: the new row is written first
-- and the older one deleted after, so for a moment there are two, and no index refuses that (snapshots.ts keeps the newest).
drop index if exists dashboard_snapshots_one_per_period;
create unique index if not exists dashboard_snapshots_one_closing on dashboard_snapshots (dashboard_id, period_kind, period_start) where deleted_at is null and not interim;
create index if not exists dashboard_snapshots_interim on dashboard_snapshots (dashboard_id, period_kind, period_start) where deleted_at is null and interim;

-- As before (20270810090700), and whether a Snapshot is interim never changes either: an interim one never becomes the Closing one.
create or replace function dashboard_snapshots_keep_frozen() returns trigger language plpgsql as $$
begin
  if new.workspace_id is distinct from old.workspace_id or new.dashboard_id is distinct from old.dashboard_id
    or new.period_kind is distinct from old.period_kind or new.period_start is distinct from old.period_start
    or new.period_end is distinct from old.period_end or new.taken_by is distinct from old.taken_by
    or new.taken_at is distinct from old.taken_at or new.automatic is distinct from old.automatic
    or new.interim is distinct from old.interim then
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
