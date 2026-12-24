-- The claim table of 20271224100000 (#2348) is closed to the demo, like every table with a workspace.
select attach_demo_guard('operations_figures_claims');
insert into demo_closed_tables (table_name, reason) values
  ('operations_figures_claims', 'Ziffr operations is not set up in the demo.');
