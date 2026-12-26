-- Partner Leads (GLOSSARY: Partner Code, Partner Lead): Ziffr Cloud also tells a partner's Organisation its own Partner Code,
-- so its Organisation Admins can share their sign-up link. Stored beside the leads; the table stays service role only. Additive.
alter table organisation_partner_leads add column partner_code text check (partner_code ~ '^[A-Z0-9][A-Z0-9-]{2,38}[A-Z0-9]$');
