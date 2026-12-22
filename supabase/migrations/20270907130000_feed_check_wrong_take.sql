-- Check my setup (spec 0130): a wrong key is counted BEFORE it is compared, in one step under one lock, against both limits (the
-- person's and the Workspace's); a key that turns out to match gives its place back. So checks that run at the same time cannot
-- overrun a limit. Adds functions only; no demo rows are touched.
create function feed_check_wrong_take(p_workspace uuid, p_person text, p_person_limit integer, p_workspace_limit integer, p_window integer)
returns table (wait integer, call_id bigint)
language plpgsql security definer set search_path = public as $$
declare
  np integer; nw integer; op timestamptz; ow timestamptz; w integer := 0; new_id bigint;
begin
  -- One lock for every wrong-key count of the Workspace (the Workspace limit needs all of them), so the two counts and the note are one step.
  perform pg_advisory_xact_lock(hashtextextended('feed-check-wrong:' || p_workspace::text, 0));
  select count(*), min(at) into nw, ow from feed_check_calls where workspace_id = p_workspace and kind = 'wrong' and at > now() - make_interval(secs => p_window);
  select count(*), min(at) into np, op from feed_check_calls where workspace_id = p_workspace and kind = 'wrong' and person_id = p_person and at > now() - make_interval(secs => p_window);
  if np >= greatest(p_person_limit, 1) then w := greatest(w, ceil(extract(epoch from (op + make_interval(secs => p_window) - now())))::integer); end if;
  if nw >= greatest(p_workspace_limit, 1) then w := greatest(w, ceil(extract(epoch from (ow + make_interval(secs => p_window) - now())))::integer); end if;
  if w > 0 then return query select greatest(w, 1), null::bigint; return; end if;
  insert into feed_check_calls (workspace_id, person_id, kind) values (p_workspace, p_person, 'wrong') returning id into new_id;
  return query select 0, new_id;
end $$;
revoke all on function feed_check_wrong_take(uuid, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function feed_check_wrong_take(uuid, text, integer, integer, integer) to service_role;

-- Gives a place back: the key that was counted turned out to be one of the Feed's.
create function feed_check_wrong_give_back(p_workspace uuid, p_person text, p_call bigint) returns void
language sql security definer set search_path = public as $$
  delete from feed_check_calls where id = p_call and workspace_id = p_workspace and person_id = p_person and kind = 'wrong';
$$;
revoke all on function feed_check_wrong_give_back(uuid, text, bigint) from public, anon, authenticated;
grant execute on function feed_check_wrong_give_back(uuid, text, bigint) to service_role;
