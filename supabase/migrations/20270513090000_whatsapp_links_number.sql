-- The number a WhatsApp link was made under (spec 0075; GLOSSARY: Connector). Disconnecting keeps people's links for a
-- reconnection of the same number; connecting another number removes them, so nobody is messaged from a number they never
-- wrote to. A link made before this column existed has none and is removed on the next connect.
alter table whatsapp_links add column phone_number_id text check (char_length(phone_number_id) <= 40);
