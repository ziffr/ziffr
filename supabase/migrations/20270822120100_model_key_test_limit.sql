-- How often a Model Key may be tested (spec 0119, "The key"). Adds only. A test is one small call to the provider on the key's own account, so a
-- button pressed again and again would spend it: one test per 30 seconds and at most 10 an hour for each key. The core counts here, in the key's own
-- row, so it holds across servers. No key, no text, only a time and a count.
alter table organisation_model_keys
  add column last_test_at timestamptz,
  add column test_window_from timestamptz,
  add column test_count integer not null default 0;
alter table workspace_model_keys
  add column last_test_at timestamptz,
  add column test_window_from timestamptz,
  add column test_count integer not null default 0;
