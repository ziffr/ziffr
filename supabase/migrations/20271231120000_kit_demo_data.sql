-- Demo Data of a Partner Kit (spec 0005 of Partner Kits, T5; GLOSSARY: Demo Data, Made-up Value). Add-only.
-- When a Workspace was last filled; cleared when the Demo Data is removed. The app says so on every page meanwhile.
alter table workspaces add column kit_demo_data_at timestamptz;

-- Made-up targets and comments, so they can be told apart and removed like made-up values.
alter table series_values add column made_up boolean not null default false;
alter table actions add column made_up boolean not null default false;

-- A target somebody changes is theirs. Sealing and a key change keep the mark, as for values.
create function series_values_made_up_follows_value() returns trigger
language plpgsql set search_path = public as $$
begin
  if not old.made_up or current_setting('ziffr.sealing_values', true) = 'on' then return new; end if;
  if old.value is distinct from new.value or old.value_sealed is distinct from new.value_sealed then new.made_up := false; end if;
  return new;
end $$;
revoke execute on function series_values_made_up_follows_value() from public, anon, authenticated;
create trigger series_values_made_up_follows_value before update of value, value_sealed on series_values
  for each row execute function series_values_made_up_follows_value();

-- A comment somebody replies to is a real Thread from then on and is not removed with the Demo Data.
create function thread_messages_keep_made_up_action() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update actions set made_up = false where id = new.action_id and made_up;
  return new;
end $$;
revoke execute on function thread_messages_keep_made_up_action() from public, anon, authenticated;
create trigger thread_messages_keep_made_up_action after insert on thread_messages
  for each row execute function thread_messages_keep_made_up_action();
