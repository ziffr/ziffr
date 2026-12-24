-- The day a usage set-up was last filled (GLOSSARY: Usage Feed). usage-set-up.ts has written and read it since the set-ups
-- arrived, but the column was never made, so the write failed without a word.
alter table usage_set_ups add column last_filled_on date;
