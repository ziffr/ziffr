-- A Metric created by sending a paste that named it (spec 0146): its email Prompts carry the button "Add my numbers".
alter table public.metrics add column if not exists added_from_paste boolean not null default false;
