-- A Practice or Showcase Workspace installs no Kit Solution (GLOSSARY: Kit Solution, Practice Workspace, Showcase Workspace):
-- an installation makes Workspaces and puts people into them, which lets somebody in. Add-only. No demo row is touched.
create trigger practice_refuses before insert or update on solution_installs for each row execute function practice_refuses();
create trigger practice_refuses before insert or update on solution_workspaces for each row execute function practice_refuses();
