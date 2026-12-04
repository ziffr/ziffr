-- Accepts Offers: switching it on or off in one step (spec 0088 ticket 3, #1992; GLOSSARY: Accepts Offers, Offer).
--
-- Why a function: switching it off must end every live Offer to the Workspace in the SAME transaction as the switch itself,
-- so there is never a moment where the Workspace refuses Offers while its rows still say they are live (or the reverse).
-- The Workspace row is locked first, so two Owners switching at once cannot interleave.
--
-- Answers the number of Offers ended (0 or more) when the value changed, and null when it was already as asked (nothing
-- written). Ending an Offer sets withdrawn_at, which is final: switching on again never brings a withdrawn Offer back.
-- Who may switch it, and the demo, Practice and Trial rules for switching on, are checked by the core before this runs.
-- Called by the core with the service role only.
create function set_accepts_offers(p_workspace uuid, p_on boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_now boolean;
  v_ended integer := 0;
begin
  if p_on is null then raise exception 'Switch Accepts Offers on or off'; end if;
  select accepts_offers into v_now from workspaces where id = p_workspace for update;
  if not found then raise exception 'No such Workspace'; end if;
  if v_now = p_on then return null; end if;
  update workspaces set accepts_offers = p_on where id = p_workspace;
  if not p_on then
    update offers set withdrawn_at = now() where target_workspace_id = p_workspace and withdrawn_at is null;
    get diagnostics v_ended = row_count;
  end if;
  return v_ended;
end $$;
revoke all on function set_accepts_offers(uuid, boolean) from public, anon, authenticated;
grant execute on function set_accepts_offers(uuid, boolean) to service_role;
