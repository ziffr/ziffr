-- Asking what an Idempotency-Key recorded (GLOSSARY: Access Key, Feed). The row now also keeps how many items the call
-- has and when its answer was stored, so a program that lost its connection can ask "still running or done?" and be told
-- how far the call got. Counts and times only, nothing about a person.
alter table api_idempotency
  add column items_total integer check (items_total is null or items_total >= 0),
  add column answered_at timestamptz;
