-- The made-up mark belongs to the value, not to the row (GLOSSARY: Made-up Value; spec 0136, ticket #3662). A row whose value
-- changes is real data from then on, so that removing made-up values never deletes it. A fingerprint of the made-up state
-- is kept, so that undoing the change brings the mark back with the value.
alter table observations add column made_up_mark text;

create function observations_made_up_follows_value() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.value is not distinct from new.value and old.value_sealed is not distinct from new.value_sealed then return new; end if;
  if old.made_up then
    new.made_up_mark := md5(concat_ws('|', old.value, old.value_sealed, old.source, extract(epoch from old.created_at)));
    new.made_up := false;
  elsif old.made_up_mark = md5(concat_ws('|', new.value, new.value_sealed, new.source, extract(epoch from new.created_at))) then
    new.made_up := true;
  end if;
  return new;
end $$;
revoke execute on function observations_made_up_follows_value() from public, anon, authenticated;
create trigger observations_z_made_up_follows_value before update of value, value_sealed on observations
  for each row execute function observations_made_up_follows_value();
