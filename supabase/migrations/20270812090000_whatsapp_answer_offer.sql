-- Ask Ziffr on WhatsApp (spec 0119, ticket 6): an answer may offer follow-up asks ("Reply: 1 Why did it change? 2 My week").
-- Only the newest answer of a person is kept: the id Meta gave it and the asks it offered, so that a quoted "1" or a
-- pressed reply button of that message, and of no other, is read as the ask. Plain columns: no chat words of the person.
alter table whatsapp_links add column answer_message_id text check (answer_message_id is null or char_length(answer_message_id) <= 300);
alter table whatsapp_links add column answer_asks text check (answer_asks is null or char_length(answer_asks) <= 500);
