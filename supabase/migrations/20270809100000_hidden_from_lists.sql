-- Hidden Metric (GLOSSARY: Hidden Metric; spec 0119, ticket 1): a switch on the Metric that leaves it out of lists and
-- pickers while it keeps taking values and can be an input of a Derived Metric. A display setting, never a permission.
-- Adds one column with a constant default and touches no row, so the demo guard has nothing to refuse.
alter table metrics add column hidden_from_lists boolean not null default false;
