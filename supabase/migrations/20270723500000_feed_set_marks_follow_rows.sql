-- A Feed's mark follows its rows (spec 0110, "A resend after a roll-up, a Correction or a person's value"; GLOSSARY: Feed, Raw Record, Undo).
-- The mark (feed_set_marks) says what the Feed last sent, so a routine resend after a Correction is answered unchanged. Two things went wrong
-- when the rows came and went by Undo (feed_set_marks is core-only; no Workspace column, no demo rows):
--   1. Undo of a Feed's write voids its rows, but the mark stayed: the Feed's next changed set was refused as "a person changed the period"
--      although no person had. Now the mark goes with the voided write (a Correction voids rows too, but with left_at_write set: its mark stays).
--   2. An Undo that brings a Feed's rows back left edit_noticed on, so a second edit by a person was refused without a new notice. Now the mark is
--      set to the fingerprint of the rows that came back, with the notice reset.
-- A live row of a Feed that is deleted (not folded, superseded or voided) takes the mark with it as well. Add-only; no existing row changes.
create or replace function public.feed_marks_follow_rows() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.state = 'live' then
      delete from feed_set_marks where feed_id = old.feed_id and metric_id = old.metric_id and period_start = old.period_start;
    end if;
    return old;
  end if;
  if new.state = 'voided' and old.state = 'live' and new.left_at_write is null then
    delete from feed_set_marks where feed_id = new.feed_id and metric_id = new.metric_id and period_start = new.period_start;
  elsif new.state = 'live' and old.state is distinct from 'live' and new.summary_part = 'first' and new.set_fingerprint is not null then
    insert into feed_set_marks (feed_id, metric_id, period_start, fingerprint) values (new.feed_id, new.metric_id, new.period_start, new.set_fingerprint)
      on conflict (feed_id, metric_id, period_start) do update set fingerprint = excluded.fingerprint, updated_at = now(), edit_noticed = false;
  end if;
  return new;
end $$;
revoke all on function public.feed_marks_follow_rows() from public, anon, authenticated;

drop trigger if exists feed_marks_follow_rows_update on raw_records;
create trigger feed_marks_follow_rows_update after update of state on raw_records
  for each row when (new.feed_id is not null and old.state is distinct from new.state) execute function public.feed_marks_follow_rows();
drop trigger if exists feed_marks_follow_rows_delete on raw_records;
create trigger feed_marks_follow_rows_delete after delete on raw_records
  for each row when (old.feed_id is not null and old.state = 'live') execute function public.feed_marks_follow_rows();
