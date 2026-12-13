-- A Deck Mail may carry a PDF (ticket #2732, GLOSSARY: Deck Mail). The format is fixed when the mail is prepared, as
-- before. The PDF comes from a service that can fail, so failed builds are counted per mail: the app closes a mail after
-- three of them.
alter table deck_mails drop constraint deck_mails_format_check;
alter table deck_mails add constraint deck_mails_format_check check (format in ('powerpoint', 'pdf'));
alter table deck_mails add column pdf_tries smallint not null default 0 check (pdf_tries >= 0);
