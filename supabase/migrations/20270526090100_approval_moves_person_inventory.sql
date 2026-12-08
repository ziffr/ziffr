-- What erasing a person does with the ids a moved Approval keeps (spec 0094; GLOSSARY: Approval, Deleted person):
-- they stay, as in observation_history, so the record of who had an Approval and who moved it keeps its shape. They
-- are ids only; the profile behind them no longer names anyone. `earlier_approvers` is a list of such ids and is not
-- listed: erasing compares each listed column with one id.
insert into person_references (table_name, column_name, treatment, erasing)
select 'actions', c, 'kept', null from unnest(array['moved_by', 'moved_from']) c;
