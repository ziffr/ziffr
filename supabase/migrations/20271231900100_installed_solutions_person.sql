-- A Kit Solution's installer is kept like a Starter Kit's (spec 0070's inventory of what holds a person).
insert into person_references (table_name, column_name, treatment, erasing)
select 'solution_installs', 'installed_by', treatment, erasing from person_references where table_name = 'pack_installs' and column_name = 'installed_by';
