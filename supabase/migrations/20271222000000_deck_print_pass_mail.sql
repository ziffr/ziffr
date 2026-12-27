-- A Print Pass made for a Deck Mail names that mail, so the print page is cut for the address it goes to.
alter table public.deck_print_passes add column deck_mail_id bigint references public.deck_mails(id) on delete cascade;
