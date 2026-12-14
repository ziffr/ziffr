-- Follow-up to 20270713090000_showcase_oidc_exchange.sql (spec 0102 ticket 8b; GLOSSARY: Showcase Key): that table's check compares an
-- ephemeral key's end with its own created_at, which the core sends, so a bug in the core could send a later created_at and a longer
-- life. This trigger takes the database's own clock: an ephemeral key's created_at is always now(), and its end may be at most an hour
-- after now(). Add-only; no demo row, so ziffr.demo_seed is not set.
create function showcase_keys_ephemeral_clock() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.kind = 'ephemeral' then
    if tg_op = 'INSERT' then new.created_at := now(); end if;
    if new.expires_at > now() + interval '1 hour' then
      raise exception 'An ephemeral Showcase Key lives at most an hour.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function showcase_keys_ephemeral_clock() from public, anon, authenticated;
create trigger showcase_keys_ephemeral_clock before insert or update of expires_at on showcase_keys
  for each row execute function showcase_keys_ephemeral_clock();
