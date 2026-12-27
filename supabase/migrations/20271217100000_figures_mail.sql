-- A Figures Message to an outside address (spec 0134, section 6; GLOSSARY: Figures Message, Deck Mail) counts in the limits of
-- Deck Mails, so its row is one of theirs: format 'figures', no deck, and no figure stored. Erasure, the demo guard, the
-- Practice refusal and claim_deck_mail apply to it unchanged.
alter table public.deck_mails alter column deck_id drop not null;
alter table public.deck_mails drop constraint deck_mails_format_check;
alter table public.deck_mails add constraint deck_mails_format_check check (format in ('powerpoint', 'pdf', 'figures'));
alter table public.deck_mails add constraint deck_mails_deck_check check (deck_id is not null or format = 'figures');
