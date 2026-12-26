-- What people read as "Practice Workspace" is called "Nordwind Workspace" (GLOSSARY: Nordwind Workspace). The database
-- itself writes one such line, the reason a Delivery was kept in the Outbox; the code shows it only when it matches its
-- own constant word for word, so the functions that write it and the rows that already carry it change together.
-- Names in the database (practice_for, practice_holds_delivery, ...) stay.
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and (position('Practice Workspace: nothing is sent.' in p.prosrc) > 0
             or position('A Practice Workspace holds at most' in p.prosrc) > 0) loop
    execute replace(replace(pg_get_functiondef(f.oid), 'Practice Workspace: nothing is sent.', 'Nordwind Workspace: nothing is sent.'),
                    'A Practice Workspace holds at most', 'A Nordwind Workspace holds at most');
  end loop;
end $$;

update deliveries set last_error = 'Nordwind Workspace: nothing is sent.' where last_error = 'Practice Workspace: nothing is sent.'
  and workspace_id <> 'd3e00000-0000-4000-8000-000000000001'; -- the demo guard refuses writes there, and it sends nothing
