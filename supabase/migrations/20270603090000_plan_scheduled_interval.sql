-- How often a coming plan is paid (GLOSSARY: plan, Organisation): Ziffr Cloud may say with a coming change that the plan is
-- then paid monthly or yearly. Only words on Plan and billing; no price. Empty: nothing said, as before.

alter table organisations add column plan_scheduled_interval text check (plan_scheduled_interval in ('month', 'year'));
