-- Recovery codes of the Second Factor of Installation Admins (spec 0084 ticket B4; GLOSSARY: Second Factor, Installation Admin).
-- Ziffr keeps only slow salted hashes (scrypt, made by the core) of the ten codes a person is shown once, each usable once.
-- Closed to every browser role: Row Level Security on with no policy, no grants.
create table second_factor_recovery_codes (
  id bigint generated always as identity primary key,
  -- The Installation Admin the code belongs to; the rows go with the person.
  person_id text not null references profiles(id) on delete cascade check (char_length(person_id) <= 64),
  -- "salt:hash" in hex; the code itself is never stored.
  code_hash text not null check (char_length(code_hash) between 20 and 400),
  made_at timestamptz not null default now(),
  used_at timestamptz
);
create index second_factor_recovery_codes_person_idx on second_factor_recovery_codes (person_id) where used_at is null;
alter table second_factor_recovery_codes enable row level security;
revoke all on table second_factor_recovery_codes from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values ('second_factor_recovery_codes', 'person_id', 'erased', 'row');

-- Makes new codes: the person's earlier ones, used or not, are voided in the same step.
create or replace function replace_second_factor_recovery_codes(p_person text, p_hashes text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('second_factor_codes:' || p_person, 0));
  delete from second_factor_recovery_codes where person_id = p_person;
  insert into second_factor_recovery_codes (person_id, code_hash) select p_person, h from unnest(p_hashes) as h;
end $$;
revoke execute on function replace_second_factor_recovery_codes(text, text[]) from public, anon, authenticated;
grant execute on function replace_second_factor_recovery_codes(text, text[]) to service_role;
