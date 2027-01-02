-- A Waiting Submitter of a Metric saved with "Ask me every …" unticked (GLOSSARY: Waiting Submitter): still invited once
-- they may be, never sent a request for what was named then. Adding the person again writes the column anew.
alter table waiting_submitters add column do_not_ask boolean not null default false;
