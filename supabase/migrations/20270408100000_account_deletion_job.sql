-- Deleting your account, the job (spec 0071 ticket 3; GLOSSARY: Deleted person). The request row now also counts the codes
-- sent in a day (at most five), and keeps what the job did last: when it started and, if it left the request alone, why
-- (a fixed word, never free text). `sign_out_everywhere` ends every session of one sign-in, as blocking does, and is for
-- the service role only. Nothing here has a workspace_id, so the demo guard does not apply.
alter table account_deletions
  add column codes_sent int not null default 1 check (codes_sent >= 0),
  add column codes_since timestamptz not null default now(),
  add column run_started_at timestamptz,
  add column refused text check (refused in ('owns_workspace', 'only_admin', 'failed'));

create function sign_out_everywhere(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.sessions where user_id = p_user;
  delete from auth.refresh_tokens where user_id = p_user::text;
end $$;
revoke all on function sign_out_everywhere(uuid) from public, anon, authenticated;
grant execute on function sign_out_everywhere(uuid) to service_role;
