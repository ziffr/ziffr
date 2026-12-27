-- A half-install that stopped is claimed for removal before anything is deleted (GLOSSARY: Kit Solution): state
-- 'removing', so that an install that is still running can no longer finish. Only widens the check.
alter table solution_installs drop constraint solution_installs_state_check;
alter table solution_installs add constraint solution_installs_state_check check (state in ('installing', 'installed', 'removing'));
