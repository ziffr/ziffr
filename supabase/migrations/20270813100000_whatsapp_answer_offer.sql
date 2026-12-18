-- Ask Ziffr on WhatsApp (spec 0119, ticket 6): an answer may offer follow-up asks ("Reply: 1 Why did it change? 2 My week").
-- Only the newest answer of a person is kept: the id Meta gave it and the asks it offered, so that a quoted "1" or a
-- pressed reply button of that message, and of no other, is read as the ask. The asks are kept as a structured offer
-- ("my_week", "why=<Metric id>"), never a Metric name or any words: the words are rebuilt from what the person sees when used.
alter table whatsapp_links add column answer_message_id text check (answer_message_id is null or char_length(answer_message_id) <= 300);
alter table whatsapp_links add column answer_asks text check (answer_asks is null or char_length(answer_asks) <= 500);

-- Ask Ziffr on WhatsApp takes a turn of the person's own, as the other chats do (capture-limit.ts).
alter table capture_turns drop constraint capture_turns_way_check;
alter table capture_turns add constraint capture_turns_way_check check (way in ('slack', 'telegram', 'teams', 'mail', 'web_form', 'whatsapp'));
