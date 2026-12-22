// WhatsApp held by the Organisation (spec 0112, ticket 6; GLOSSARY: Chat Connection, Organisation, Workspace). The Meta app
// and the number belong to the Organisation: one connection, kept in the row of the Workspace that made it, and every
// Workspace of the Organisation that switched WhatsApp on (workspaces.whatsapp_used_at) uses it. The Installation's
// implicit Organisation keeps one connection per Workspace, as before. An Organisation is a roster and a rule-setter,
// never a reader: nothing here returns a number, a Metric or a person's Current Workspace.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { organisationActor } from "./organisations";
import { practiceHome, practicesUsing } from "./practice-homes";
import { DEMO_WORKSPACE_ID } from "./team";

/** The Organisation a Workspace belongs to, as far as a chat app needs it. */
export type ChatOrganisation = { id: string; name: string; implicit: boolean };

/** The Organisation of a Workspace, or null where there is none. */
export async function organisationOfWorkspace(workspaceId: string): Promise<ChatOrganisation | null> {
  const { data: w } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
  if (!w?.organisation_id) return null;
  const { data: o } = await db().from("organisations").select("id, name, implicit").eq("id", w.organisation_id).maybeSingle();
  return o ? { id: o.id as string, name: String(o.name ?? ""), implicit: Boolean(o.implicit) } : null;
}

/** Whether the person administers the Organisation (an Organisation Admin; the operator for the implicit one). */
export async function isOrganisationAdmin(personId: string, organisationId: string): Promise<boolean> {
  try { await organisationActor({ personId }, organisationId); return true; } catch { return false; }
}

/** Who may connect or disconnect the Organisation's chat app: in the implicit Organisation the Workspace's Owner or Admin
 * (as ever); in a hosted one only an Organisation Admin, by a person (never a key or a guest). Returns the Organisation. */
export async function mayConnectChatApp(actor: Actor, isOwnerOrAdmin: boolean): Promise<ChatOrganisation> {
  const org = await organisationOfWorkspace(actor.workspaceId);
  if (!org) throw new Forbidden("This Workspace has no Organisation.");
  if (org.implicit) {
    if (!isOwnerOrAdmin) throw new Forbidden("Only an Owner or Admin may do that.");
    return org;
  }
  if (actor.key || actor.role === "guest") throw new Forbidden("Only an Organisation Admin may do that.");
  await organisationActor(actor, org.id);
  return org;
}

/** The Workspace whose whatsapp_connections row serves this Workspace; null where none. In the implicit Organisation its
 * own row; in a hosted one the Organisation's single row, and only where this Workspace switched WhatsApp on. Only the
 * Workspace id, never a secret. */
export async function whatsAppHolderOf(workspaceId: string): Promise<string | null> {
  if (workspaceId === DEMO_WORKSPACE_ID) return null;
  // A Practice Workspace (spec 0063) borrows the connection of the real Workspace of its person, while its way is on.
  const home = await practiceHome(workspaceId, "whatsapp");
  if (home) return whatsAppHolderOf(home);
  const { data: w } = await db().from("workspaces").select("organisation_id, whatsapp_used_at").eq("id", workspaceId).maybeSingle();
  if (!w?.organisation_id) return null;
  const { data: o } = await db().from("organisations").select("implicit").eq("id", w.organisation_id).maybeSingle();
  if (o?.implicit) {
    const { data: own } = await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", workspaceId).maybeSingle();
    return own ? workspaceId : null;
  }
  if (!w.whatsapp_used_at) return null;
  const { data: rows } = await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", w.organisation_id).limit(2);
  return rows?.length === 1 ? (rows[0].workspace_id as string) : null;
}

/** The Workspaces of the Organisation of the connection held by `holder` that use it now: where an inbound message may go. */
export async function workspacesUsingWhatsApp(holder: string): Promise<string[]> {
  const { data: c } = await db().from("whatsapp_connections").select("organisation_id").eq("workspace_id", holder).maybeSingle();
  if (!c) return [];
  const { data: o } = await db().from("organisations").select("implicit").eq("id", c.organisation_id).maybeSingle();
  let ids: string[];
  if (o?.implicit) ids = [holder];
  else {
    const { data } = await db().from("workspaces").select("id").eq("organisation_id", c.organisation_id).not("whatsapp_used_at", "is", null);
    ids = (data ?? []).map((r) => r.id as string);
  }
  // The Practice Workspaces that borrow this connection, while their WhatsApp way is switched on.
  return [...ids, ...(await practicesUsing("whatsapp", ids))];
}
