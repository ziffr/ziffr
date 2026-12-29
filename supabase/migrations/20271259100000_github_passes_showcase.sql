-- A pass lets a program into its Workspace (GLOSSARY: Showcase Workspace): a Showcase Workspace holds none.
create trigger practice_refuses before insert or update on public.github_passes for each row execute function practice_refuses();
