-- Mails about the Plan and billing of an Organisation (spec 0114a section 1 and 3, ticket #3032; GLOSSARY: Billing Owner, Organisation
-- Admin). Two small tables, service role only, read by nothing but the core:
--   organisation_billing_mail_marks  one line per person told about one thing, so a repeated push or job sends no second mail;
--                                    `mark` names the thing (a day, a plan change), never a person or an address
--   organisation_billing_told        the Billing Owner the Organisation's Admins were last told about, to see when it changed
create table organisation_billing_mail_marks (
  organisation_id uuid not null references organisations(id) on delete cascade,
  kind text not null check (kind in ('payment_problem', 'scheduled', 'ended', 'migration', 'moved')),
  mark text not null check (length(mark) <= 80),
  person_id text not null references profiles(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (organisation_id, kind, mark, person_id)
);
create table organisation_billing_told (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  holder text references profiles(id) on delete set null,
  told_at timestamptz not null default now()
);
alter table organisation_billing_mail_marks enable row level security;
alter table organisation_billing_told enable row level security;
revoke all on table organisation_billing_mail_marks, organisation_billing_told from public, anon, authenticated;

-- Erasing a person (spec 0104): their marks go, and the told holder is emptied.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_billing_mail_marks', 'person_id', 'erased', 'row'),
  ('organisation_billing_told', 'holder', 'erased', 'value');

-- No workspace_id and no demo rows: closed to the demo like organisation_billing.
insert into demo_closed_tables (table_name, reason) values
  ('organisation_billing_mail_marks', 'Mails about the Plan of an Organisation; the implicit Organisation holds no Plan (spec 0114a).'),
  ('organisation_billing_told', 'Whom the Organisation Admins were last told holds billing; the implicit Organisation holds no Plan (spec 0114a).')
on conflict (table_name) do nothing;
