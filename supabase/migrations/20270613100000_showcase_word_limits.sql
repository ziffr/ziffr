-- Access Word, second round (spec 0098 ticket 5, Opus review of #2567): the limits and one erasure rule.
--  1. Wrong-try notes older than an hour all go on every call (the wait looks only at the last hour), and the table has a ceiling
--     (100,000 rows): past it the oldest go first, so addresses that never come back cannot fill the table.
--  2. Making a session from a word is limited per word (20 an hour) and per address (10 an hour; a hash of it, never the address), so one
--     holder cannot fill the 500 live sessions of a Showcase. A switch of person is not counted.
--  3. Erasing the Installation Admin who made a word empties `made_by` and keeps the word: the word belongs to the Showcase, not to the
--     person who made it. Add-only.

create index if not exists showcase_key_failures_at on showcase_key_failures (at);

drop function showcase_key_wrong(text, integer);
create function showcase_key_wrong(p_address_key text, p_limit integer, p_ceiling integer default 100000) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  total integer;
  cap integer := greatest(coalesce(p_ceiling, 100000), 100);
begin
  perform pg_advisory_xact_lock(hashtextextended(p_address_key, 0));
  -- Nothing older than the hour counts for anyone, so nothing older is kept.
  delete from showcase_key_failures where at < now() - interval '1 hour';
  select count(*) into n from showcase_key_failures where address_key = p_address_key;
  if n < greatest(p_limit, 1) * 5 then
    select count(*) into total from showcase_key_failures;
    if total >= cap then
      delete from showcase_key_failures where id in (select id from showcase_key_failures order by id limit total - cap + 1 + cap / 10);
    end if;
    insert into showcase_key_failures (address_key) values (p_address_key);
    n := n + 1;
  end if;
  return n >= greatest(p_limit, 1);
end $$;
revoke all on function showcase_key_wrong(text, integer, integer) from public, anon, authenticated;
grant execute on function showcase_key_wrong(text, integer, integer) to service_role;

alter table showcase_visit_sessions add column address_key text check (address_key is null or char_length(address_key) = 64);
create index showcase_visit_sessions_address on showcase_visit_sessions (address_key, created_at) where address_key is not null;

drop function showcase_word_redeem(text, text, int);
create function showcase_word_redeem(p_hash text, p_session_hash text, p_hours int, p_address_key text)
returns table (person_id text, workspace_id uuid, showcase_id text, expires_at timestamptz, made_by text, word_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  w showcase_access_words;
  ws uuid;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  if p_address_key is null or char_length(p_address_key) <> 64 then return; end if;
  select * into w from showcase_access_words k where k.word_hash = p_hash and k.revoked_at is null and k.expires_at > now() for update;
  if not found then return; end if;
  ws := showcase_visitable(w.person_id, w.showcase_id);
  if ws is null then return; end if;
  delete from showcase_visit_sessions s where s.expires_at < now() - interval '1 day';
  if (select count(*) from showcase_visit_sessions s where s.showcase_id = w.showcase_id and s.revoked_at is null and s.expires_at > now()) >= 500 then return; end if;
  -- Only sessions a word's front page made have an address; a switch of person does not.
  if (select count(*) from showcase_visit_sessions s where s.word_id = w.id and s.address_key is not null and s.created_at > now() - interval '1 hour') >= 20 then return; end if;
  if (select count(*) from showcase_visit_sessions s where s.address_key = p_address_key and s.created_at > now() - interval '1 hour') >= 10 then return; end if;
  due := least(now() + make_interval(hours => p_hours), w.expires_at);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, word_id, address_key)
    values (p_session_hash, w.showcase_id, w.person_id, coalesce(w.made_by, 'erased'), due, w.id, p_address_key);
  update showcase_access_words set last_used_at = now(), uses = uses + 1 where id = w.id;
  return query select w.person_id, ws, w.showcase_id, due, coalesce(w.made_by, 'erased'), w.id;
end $$;
revoke execute on function showcase_word_redeem(text, text, int, text) from public, anon, authenticated;
grant execute on function showcase_word_redeem(text, text, int, text) to service_role;

alter table showcase_access_words alter column made_by drop not null;
update person_references set erasing = 'value' where table_name = 'showcase_access_words' and column_name = 'made_by';
-- A hash of a network address, not a person's own data; kept, as the wrong-try notes' address hash is.
insert into person_references (table_name, column_name, treatment, erasing) values ('showcase_visit_sessions', 'address_key', 'kept', null);
