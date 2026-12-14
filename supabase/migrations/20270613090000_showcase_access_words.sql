-- Access Words (spec 0098, ticket 5, #2570; GLOSSARY: Access Word): the words a visitor types on a Showcase Installation's front page
-- to open one Showcase without an account. A word belongs to one Showcase and starts as one made-up person of it; a match makes
-- an ordinary Showcase session (showcase_visit_sessions, ticket 4a), so everything after the front page is the visit that exists.
-- Only a SHA-256 of the word is stored (the word has about 100 random bits, so there is nothing to guess); the word is shown once
-- to the operator who made it. A word expires and can be revoked at once. Add-only; no demo row is touched.
--
-- No `workspace_id` column (the start person fixes the Workspace), so the table is not a Workspace table the demo guard or the
-- Showcase tables list must decide on. Read and written only by the core through the service role: Row Level Security is on with
-- no policy and every grant is revoked from the browser's roles. Wrong words are counted in showcase_key_failures (a hash of the
-- network address under a prefix of its own, never the address, never the word) with the functions of the Showcase Keys.

create table showcase_access_words (
  id uuid primary key default gen_random_uuid(),
  showcase_id text not null check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  -- A name for the operator's own list ("Fund, partner meeting"); never shown to a visitor.
  label text not null check (char_length(label) between 1 and 80),
  word_hash text not null unique check (word_hash ~ '^[0-9a-f]{64}$'),
  -- The made-up person the word opens as; the visitor may switch to the Showcase's other people afterwards.
  person_id text not null references profiles (id) on delete cascade,
  made_by text not null check (char_length(made_by) <= 64),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses integer not null default 0,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '366 days')
);
create index showcase_access_words_showcase on showcase_access_words (showcase_id);
create index showcase_access_words_person on showcase_access_words (person_id);
alter table showcase_access_words enable row level security;
revoke all on showcase_access_words from public, anon, authenticated;

-- A session made from a word remembers the word, and a switch to another person keeps it, so revoking a word ends every session it
-- opened and no other (a link's session, another word's session).
alter table showcase_visit_sessions add column word_id uuid references showcase_access_words (id) on delete set null;
create index showcase_visit_sessions_word on showcase_visit_sessions (word_id) where word_id is not null;

-- Uses a word: an unknown, revoked or expired word, or one whose person is no longer a visitable made-up person of its Showcase,
-- gives no row. On success a session (at most `p_hours`, never past the word's own expiry) is made for that one person and Showcase.
-- At most 500 sessions of one Showcase live at once, so a word cannot fill the table; old sessions go.
create or replace function showcase_word_redeem(p_hash text, p_session_hash text, p_hours int)
returns table (person_id text, workspace_id uuid, showcase_id text, expires_at timestamptz, made_by text, word_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  w showcase_access_words;
  ws uuid;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into w from showcase_access_words k where k.word_hash = p_hash and k.revoked_at is null and k.expires_at > now() for update;
  if not found then return; end if;
  ws := showcase_visitable(w.person_id, w.showcase_id);
  if ws is null then return; end if;
  delete from showcase_visit_sessions s where s.expires_at < now() - interval '1 day';
  if (select count(*) from showcase_visit_sessions s where s.showcase_id = w.showcase_id and s.revoked_at is null and s.expires_at > now()) >= 500 then return; end if;
  due := least(now() + make_interval(hours => p_hours), w.expires_at);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, word_id) values (p_session_hash, w.showcase_id, w.person_id, w.made_by, due, w.id);
  update showcase_access_words set last_used_at = now(), uses = uses + 1 where id = w.id;
  return query select w.person_id, ws, w.showcase_id, due, w.made_by, w.id;
end $$;

-- The switch of ticket 4a, carrying the word over; and a session whose word is revoked or expired no longer counts.
create or replace function showcase_visit_switch(p_session_hash text, p_new_hash text, p_to text, p_hours int)
returns table (person_id text, workspace_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  s showcase_visit_sessions;
  ws uuid;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into s from showcase_visit_sessions k where k.secret_hash = p_session_hash and k.revoked_at is null and k.expires_at > now() for update;
  if not found or showcase_visitable(s.person_id, s.showcase_id) is null then return; end if;
  if s.word_id is not null and not exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()) then return; end if;
  ws := showcase_visitable(p_to, s.showcase_id);
  if ws is null then return; end if;
  update showcase_visit_sessions set revoked_at = now() where id = s.id;
  due := least(now() + make_interval(hours => p_hours), s.expires_at);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, word_id) values (p_new_hash, s.showcase_id, p_to, s.made_by, due, s.word_id);
  return query select p_to, ws, due;
end $$;

-- Who a session is (ticket 4a's check), and, for a session a word opened, only while that word is neither revoked nor expired.
create or replace function showcase_visit_check(p_session_hash text)
returns table (person_id text, showcase_id text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.person_id, s.showcase_id, s.expires_at from showcase_visit_sessions s
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now()
     and showcase_visitable(s.person_id, s.showcase_id) is not null
     and (s.word_id is null or exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()))
$$;

revoke execute on function showcase_word_redeem(text, text, int), showcase_visit_switch(text, text, text, int), showcase_visit_check(text) from public, anon, authenticated;
grant execute on function showcase_word_redeem(text, text, int), showcase_visit_switch(text, text, text, int), showcase_visit_check(text) to service_role;

-- What erasing a person does with this table (spec 0071): a word opens as one person, so it goes with them; who made it is erased.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_access_words', 'person_id', 'erased', 'row'),
  ('showcase_access_words', 'made_by', 'erased', 'row');
