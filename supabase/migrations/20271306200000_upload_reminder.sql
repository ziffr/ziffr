-- Upload Reminder (GLOSSARY: Upload Reminder): a person may be reminded to upload their spreadsheet file again. The
-- switch sits on the Place, so it goes when their own file no longer fills the Metric. Off until they switch it on.
alter table public.spreadsheet_places
  add column remind boolean not null default false,
  -- The last period that needs no reminder any more: the one already reminded, or the one current at switching on.
  add column reminded_period date;

create index spreadsheet_places_remind on public.spreadsheet_places (workspace_id) where remind;
