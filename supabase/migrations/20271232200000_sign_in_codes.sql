-- Sign-in Codes (GLOSSARY: Sign-in Code): one per address, replaced by the next sign-in email. The address is kept as a
-- hash, the code as an HMAC under a server secret, and the sign-in service's token sealed (packages/core/src/sign-in-codes.ts).
create table sign_in_codes (
  address_key text primary key check (address_key ~ '^[0-9a-f]{64}$'),
  code_mac text not null check (code_mac ~ '^[0-9a-f]{64}$'),
  token_sealed text not null check (length(token_sealed) <= 1000),
  kind text not null check (kind in ('magiclink', 'signup', 'recovery')),
  expires_at timestamptz not null,
  wrong_tries smallint not null default 0
);
create index sign_in_codes_expires_at on sign_in_codes (expires_at);
alter table sign_in_codes enable row level security;
revoke all on table sign_in_codes from public, anon, authenticated;

-- Erasing a person (spec 0071) deletes their row, found by their address (packages/core/src/erase-person.ts).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('sign_in_codes', 'address_key', 'erased', 'statement');

-- Takes the code, once. A wrong one is counted on the row and the fifth ends the code; the row lock makes tries made
-- at the same moment count one after the other. Returns nothing for a wrong, old or unknown code.
create function take_sign_in_code(p_address_key text, p_code_mac text)
returns table (token_sealed text, kind text) language plpgsql security definer set search_path = public as $$
declare
  v_row sign_in_codes%rowtype;
begin
  select * into v_row from sign_in_codes c where c.address_key = p_address_key and c.expires_at > now() for update;
  if not found then return; end if;
  if v_row.code_mac = p_code_mac then
    delete from sign_in_codes c where c.address_key = p_address_key;
    return query select v_row.token_sealed, v_row.kind;
  elsif v_row.wrong_tries >= 4 then
    delete from sign_in_codes c where c.address_key = p_address_key;
  else
    update sign_in_codes c set wrong_tries = c.wrong_tries + 1 where c.address_key = p_address_key;
  end if;
end $$;
revoke execute on function take_sign_in_code(text, text) from public, anon, authenticated;
grant execute on function take_sign_in_code(text, text) to service_role;

-- A code try: the hourly limits of claim_sign_in_link, and a ceiling per address for a day. The lock is the one that
-- function takes for the address, so counting and recording happen as one.
create function claim_sign_in_code_try(p_address_key text, p_pair_key text, p_network_key text, p_per_pair int, p_per_address int, p_per_network int, p_per_day int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('sign-in:' || p_address_key));
  if (select count(*) from sign_in_requests where address_key = p_address_key and at > now() - interval '1 day') >= p_per_day then
    return false;
  end if;
  return claim_sign_in_link(p_address_key, p_pair_key, p_network_key, p_per_pair, p_per_address, p_per_network);
end $$;
revoke execute on function claim_sign_in_code_try(text, text, text, int, int, int, int) from public, anon, authenticated;
grant execute on function claim_sign_in_code_try(text, text, text, int, int, int, int) to service_role;
