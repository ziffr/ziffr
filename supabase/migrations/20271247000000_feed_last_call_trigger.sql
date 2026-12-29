-- GLOSSARY: Feed. What started the program's latest call, as the program itself said: its schedule, or a change in the source.
-- Words only, shown on the Feed to those who manage it; null when the call did not say.
alter table feeds add column last_call_trigger text check (last_call_trigger in ('schedule', 'change'));
