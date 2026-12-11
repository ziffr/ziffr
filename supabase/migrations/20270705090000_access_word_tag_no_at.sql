-- An Access Word's lookup tag must not name a person: the code refused "@" since the word log, but the column still allowed it.
-- Tags that already hold an "@" are emptied first (a tag is only the operator's own note); then the rule is checked for every row.
update showcase_access_words set lookup_tag = null where lookup_tag like '%@%';
update showcase_visit_log set lookup_tag = null where lookup_tag like '%@%';
alter table showcase_access_words drop constraint showcase_access_words_lookup_tag_check;
alter table showcase_access_words add constraint showcase_access_words_lookup_tag_check
  check (lookup_tag is null or lookup_tag ~ '^[A-Za-z0-9._:/+-]{1,64}$') not valid;
alter table showcase_access_words validate constraint showcase_access_words_lookup_tag_check;
alter table showcase_visit_log add constraint showcase_visit_log_lookup_tag_no_at check (lookup_tag is null or position('@' in lookup_tag) = 0) not valid;
alter table showcase_visit_log validate constraint showcase_visit_log_lookup_tag_no_at;
