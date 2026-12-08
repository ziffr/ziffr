-- The Organisation's plan_managed_by names a Workspace, not a person: mark it for the inventory of what holds a person.
insert into person_references (table_name, column_name, treatment, erasing) values ('organisations', 'plan_managed_by', 'not_a_person', null);
