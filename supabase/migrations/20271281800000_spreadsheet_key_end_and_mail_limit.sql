-- Spreadsheet Source (spec 0147). A key ends a year after it was made, as an Access Key does. The mails about figures
-- left out are limited per Source and day, and what was last mailed about is kept as a digest beside a capped list.
alter table spreadsheet_keys add column expires_on date not null default (current_date + 365);

alter table spreadsheet_sources
  add column last_held_digest text check (length(last_held_digest) <= 64),
  add column mail_day date,
  add column mails_today integer not null default 0;

-- Counts one mail for a Source today and says whether it may still be sent; one call at a time waits on the row.
create function count_spreadsheet_mail(p_source bigint, p_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_within boolean;
begin
  update spreadsheet_sources s set
    mails_today = case when s.mail_day = current_date then least(s.mails_today + 1, p_limit + 1) else 1 end,
    mail_day = current_date
  where s.id = p_source
  returning s.mails_today <= p_limit into v_within;
  return coalesce(v_within, false);
end;
$$;
revoke all on function count_spreadsheet_mail(bigint, integer) from public, anon, authenticated;
grant execute on function count_spreadsheet_mail(bigint, integer) to service_role;
