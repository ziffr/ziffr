-- The path of the change webhook in the file last made for a Feed (spec 0110), so its page can show the address a
-- source calls and the next download keeps it. Not a secret: the webhook itself asks for a login or a signature.
alter table public.feeds add column change_path text;
