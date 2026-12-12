-- Follow-up to 20270713100000_showcase_oidc_expiry_clock.sql (review low of #2755; GLOSSARY: Showcase Key): the trigger watched only updates of
-- expires_at, so an update that changed a key's kind to 'ephemeral' skipped the one-hour limit. It now fires on kind too. Add-only; no new
-- table or column, no demo row, so ziffr.demo_seed is not set.
drop trigger showcase_keys_ephemeral_clock on showcase_keys;
create trigger showcase_keys_ephemeral_clock before insert or update of expires_at, kind on showcase_keys
  for each row execute function showcase_keys_ephemeral_clock();
