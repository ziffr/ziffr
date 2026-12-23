-- An offer for a number Ziffr was not sure of in a first reply to a Prompt: no value is in yet, so there is no Value
-- Note to read the number from again, and value_mark then holds the number sealed (reply-offers.ts).
alter table reply_offers alter column note_id drop not null;
