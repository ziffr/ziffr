-- Action links (spec 0085, ticket #1845; GLOSSARY: Action link): a link in a message that lets one person answer one
-- Question or approve or send back one Approval without signing in. It is a bearer credential, so only the SHA-256 of
-- the code is kept (never the code), the link names one person and one Action, it works for a few days, and acting
-- works once. Every use is checked in the core against the live state, so nothing here decides who may do what: these
-- rows only say "this code was made for this person and this Action, and has (not) been used".
create table action_links (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  action_id int not null references actions(id) on delete cascade,
  purpose text not null check (purpose in ('question', 'approval')),
  -- The Approval step the link was made for; a link made for one step never decides another.
  step int,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  -- A short non-secret start of the hash, for support to find a row by; never part of the code.
  code_prefix text not null check (char_length(code_prefix) = 8),
  expires_at timestamptz not null,
  opened_at timestamptz,
  used_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text check (char_length(revoked_reason) <= 60),
  -- The one-time form token of the page last opened (its hash), checked when the change is made.
  form_nonce_hash text check (form_nonce_hash ~ '^[0-9a-f]{64}$'),
  created_by text references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index action_links_action on action_links (action_id);
create index action_links_person on action_links (workspace_id, person_id);
alter table action_links enable row level security;
revoke all on table action_links from public, anon, authenticated;

-- Counters for the limits: per network address (hashed) and per link, in the database so every process agrees.
create table action_link_hits (
  key text primary key check (char_length(key) <= 80),
  window_started_at timestamptz not null default now(),
  hits int not null default 1
);
create index action_link_hits_old on action_link_hits (window_started_at);
alter table action_link_hits enable row level security;
revoke all on table action_link_hits from public, anon, authenticated;

-- Counts one hit in one statement, so two at once cannot both pass; true while within the limit.
create or replace function action_link_hit(p_key text, p_limit int, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- Old counters are dropped as new ones come, a few at a time: the per-minute ones (`open:`, `act:`) after five
  -- minutes, the per-link ones (`link:`, a window of 7 days) after 8 days.
  delete from action_link_hits where key in (select key from action_link_hits
    where window_started_at < now() - (case when key like 'link:%' then interval '8 days' else interval '5 minutes' end) limit 20);
  insert into action_link_hits as h (key, window_started_at, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when h.window_started_at > now() - make_interval(secs => p_seconds) then h.hits + 1 else 1 end,
    window_started_at = case when h.window_started_at > now() - make_interval(secs => p_seconds) then h.window_started_at else now() end
  returning hits into n;
  return n <= p_limit;
end $$;
revoke all on function action_link_hit(text, int, int) from public, anon, authenticated;
grant execute on function action_link_hit(text, int, int) to service_role;

-- Takes the one act of a link: true for the one caller that holds the page's form token and finds the link unused,
-- not revoked and not expired. Two presses at once: one wins.
create or replace function use_action_link(p_id bigint, p_nonce_hash text) returns boolean
language sql security definer set search_path = public as $$
  with taken as (
    update action_links set used_at = now()
    where id = p_id and used_at is null and revoked_at is null and expires_at > now() and form_nonce_hash = p_nonce_hash
    returning 1)
  select exists (select 1 from taken);
$$;
revoke all on function use_action_link(bigint, text) from public, anon, authenticated;
grant execute on function use_action_link(bigint, text) to service_role;

-- A link whose change was refused (for example nobody approves their own value) is given back, so the page can be tried again.
create or replace function release_action_link(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update action_links set used_at = null, form_nonce_hash = null where id = p_id and revoked_at is null;
$$;
revoke all on function release_action_link(bigint) from public, anon, authenticated;
grant execute on function release_action_link(bigint) to service_role;

-- The demo's made-up people are shared by every visitor: it makes and takes no Action links. A Practice Workspace sends nothing.
select attach_demo_guard('public.action_links');
insert into demo_closed_tables (table_name, reason) values
  ('action_links', 'The demo sends no messages, and its made-up people are anyone: no Action link is made there (spec 0085).')
  on conflict (table_name) do nothing;
create trigger practice_refuses before insert or update on action_links for each row execute function practice_refuses();

-- What erasing one person does with these (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('action_links', 'person_id', 'erased', 'row'),
  ('action_links', 'created_by', 'erased', 'value');
