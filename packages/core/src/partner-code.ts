// Noting the Partner Code on a new Organisation (GLOSSARY: Partner Code, Organisation). Hosted Ziffr only: a self-hosted
// Installation makes no Organisations at sign-up. Nothing here gives anyone a role or shows anything of a Workspace.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { installationIsHosted } from "./organisations";
import { cleanPartnerCode } from "./partner-code-shape";
import { DEMO_WORKSPACE_ID } from "./team";

/** How long after an Organisation was made its Partner Code may still be noted. Days, not minutes: a newcomer's Organisation
 * is made with their Practice Workspace, and they may try that first. */
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether the person's Organisation is still to get its first real Workspace and could carry a Partner Code then, so the
 * set-up screen may show one. Only about an Organisation they administer; a yes or no, nothing else. */
export async function partnerCodeStillOpen(actor: { personId: string }, organisationId: string): Promise<boolean> {
  const [admin, org, real, noted] = await Promise.all([
    db().from("organisation_admins").select("person_id").eq("organisation_id", organisationId).eq("person_id", actor.personId).maybeSingle(),
    db().from("organisations").select("implicit, created_at").eq("id", organisationId).maybeSingle(),
    db().from("workspaces").select("id", { count: "exact", head: true }).eq("organisation_id", organisationId).is("practice_for", null),
    db().from("organisation_partner_codes").select("organisation_id").eq("organisation_id", organisationId).maybeSingle(),
  ]);
  if (admin.error || org.error || real.error || noted.error) throw new Error("The Organisation could not be read.");
  if (!admin.data || !org.data || org.data.implicit || noted.data || real.count !== 0) return false;
  return Date.now() - Date.parse(org.data.created_at as string) <= NEW_FOR_MS;
}

/** Notes the code on the Organisation this Owner's sign-up just made: theirs to administer, not yet a week old, holding no other real
 * Workspace, with no code yet. True when stored; false for a code of the wrong shape or an Organisation that is not new. */
export async function notePartnerCode(actor: Actor, raw: unknown): Promise<boolean> {
  if (actor.key || actor.role !== "owner" || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden("Only the Workspace's Owner may do that.");
  const code = cleanPartnerCode(raw);
  if (!code || !(await installationIsHosted())) return false;
  const { data: me, error } = await db().from("memberships").select("role, workspaces(organisation_id, organisations(implicit, created_at))").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (me?.role !== "owner") throw new Forbidden("Only the Workspace's Owner may do that.");
  const ws = me.workspaces as unknown as { organisation_id: string; organisations: { implicit: boolean; created_at: string } | null } | null;
  const org = ws?.organisations;
  if (!ws || !org || org.implicit || Date.now() - Date.parse(org.created_at) > NEW_FOR_MS) return false;
  const [admin, workspaces] = await Promise.all([
    db().from("organisation_admins").select("person_id").eq("organisation_id", ws.organisation_id).eq("person_id", actor.personId).maybeSingle(),
    db().from("workspaces").select("id", { count: "exact", head: true }).eq("organisation_id", ws.organisation_id).is("practice_for", null),
  ]);
  if (admin.error || workspaces.error) throw new Error("The Organisation could not be read.");
  if (!admin.data || workspaces.count !== 1) return false;
  const { error: kept } = await db().from("organisation_partner_codes").insert({ organisation_id: ws.organisation_id, partner_code: code });
  // Already noted: the first code stands.
  if (kept?.code === "23505") return false;
  if (kept) throw new Error("The Partner Code could not be stored.");
  return true;
}
