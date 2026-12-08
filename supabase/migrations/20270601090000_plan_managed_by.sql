-- Where a bought plan is managed (GLOSSARY: plan, Organisation, Billing Owner): Ziffr Cloud may name the Workspace that
-- bought it; only that Workspace's Billing Owner then changes or cancels it. No foreign key: a Workspace that was deleted,
-- or is not the Organisation's, simply does not count when it is read.

alter table organisations add column plan_managed_by uuid;
