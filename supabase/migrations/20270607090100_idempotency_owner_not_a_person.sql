-- api_idempotency.owner is a random token naming the call that runs an Idempotency-Key, not a person: mark it for the inventory of what holds a person.
insert into person_references (table_name, column_name, treatment, erasing) values ('api_idempotency', 'owner', 'not_a_person', null);
