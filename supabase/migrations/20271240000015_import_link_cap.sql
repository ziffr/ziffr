-- Issue #2101 (Import Link, the low findings): counting the live links of an address on a list and writing the new one is one
-- step, locked per list and address, so two requests at once cannot both pass the cap. Answers false at the cap.
create function add_release_import_link(p_id uuid, p_workspace uuid, p_list uuid, p_recipient uuid, p_exact text, p_token text, p_mode text, p_cap int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('release_import_link:' || p_list::text || ':' || p_exact, 0));
  if (select count(*) from release_import_links l where l.list_id = p_list and l.exact_hash = p_exact and l.revoked_at is null) >= p_cap then
    return false;
  end if;
  insert into release_import_links (id, workspace_id, list_id, recipient_id, exact_hash, token_hash, mode)
    values (p_id, p_workspace, p_list, p_recipient, p_exact, p_token, p_mode);
  return true;
end $$;
revoke all on function add_release_import_link(uuid, uuid, uuid, uuid, text, text, text, int) from public, anon, authenticated;
grant execute on function add_release_import_link(uuid, uuid, uuid, uuid, text, text, text, int) to service_role;
