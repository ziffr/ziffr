-- Ziffr operations figures stay with Installation Admins (#2348). The mark is on the Metric and the Feed themselves, since
-- the usage_set_ups row goes when the set-up is made anew or its person is erased. Written only by the core.
alter table metrics add column installation_figures boolean not null default false;
-- Filled by Ziffr itself: no Feed Key is made for it.
alter table feeds add column keyless boolean not null default false;

update feeds set keyless = true where person_id in (select feed_person_id from usage_set_ups where feed_person_id is not null);
update metrics m set installation_figures = true from usage_set_ups u
  where u.kind = 'operations' and u.workspace_id = m.workspace_id and u.figures ? m.id::text;
