// "Set up a consultant" for whoever holds the server (GLOSSARY: Installation, Workspace, Access Key, Feed Key, View Link): a
// named person joins the customer's Workspace as Admin or Member with an Access Key of their own, and later loses all of it.
// Run inside the app container (consultant-setup-cli.ts); there is no HTTP route. Every change goes through the core's own
// operations as the customer's account or as the consultant, so their checks and the Audit Log apply. It never makes an
// Owner, Installation Admin or Organisation Admin, and refuses an address that already is one.
import { checkKeyRequest, createAccessKey, listAccessKeys, revokeAccessKey, revokeKeysForGuestChange } from "./access-keys";
import type { Actor, Scope } from "./actor";
import { Refused } from "./actor";
import { adminMfaSetting } from "./admin-second-factor-rules";
import { managedWorkspaces } from "./automation-setup";
import { db } from "./db";
import { revokeFeedKey } from "./feeds";
import { removeMember } from "./handover";
import { isInstallationAdmin, serverAdminAddresses } from "./installation-admins";
import { acceptInvitation, inviteByEmail, revokeInvitation, setRole } from "./invitations";
import { personByAddress } from "./person-by-address";
import { ensureSignIn } from "./usage-server-set-up";
import { revokeViewLink } from "./view-links";
import { setWebhookEnabled } from "./webhooks";

/** The name of the Access Key this command makes; a second run replaces it. */
export const CONSULTANT_KEY_NAME = "Consultant kit";

// What the consultant's kit needs, in this order (a scope that needs another follows it). One their role does not allow is left out.
const KIT_SCOPES: Scope[] = ["metrics:read", "values:submit", "metrics:write", "metrics:edit", "dashboards:read", "dashboards:write", "decks:read", "workflows:write", "workflows:people", "shares:write", "groups:write", "feeds:write", "workflows:run", "people:write", "workspace:write", "view-links:write"];

/** Who to set up or lock out. `admin` is the customer's own account, which runs the changes. */
export type ConsultantRequest = { admin: string; email: string; role?: "admin" | "member"; workspaceName?: string };

/** What setting up prints. `key.secret` is shown this once. */
export type ConsultantAdded = { workspace: { id: string; name: string }; role: "admin" | "member"; account?: { created: true }; key: { secret: string; expiresOn: string; scopes: Scope[] } };

/** What locking out prints, per Workspace. `left` names what was not ended and needs a person. */
export type ConsultantRemoved = { workspaces: { id: string; name: string; feedKeys: string[]; viewLinks: number; invitations: number; webhooks: string[]; metricsLeftOff: number }[]; left: string[] };

// The customer's account and the Workspaces it manages, oldest first.
async function customer(admin: string): Promise<{ personId: string; workspaces: { id: string; name: string; role: "owner" | "admin" }[] }> {
  if (adminMfaSetting() !== "off") throw new Refused("This Installation asks Installation Admins for a second factor, which a command cannot give.");
  const personId = await personByAddress(admin, false);
  const workspaces = await managedWorkspaces(personId);
  if (!workspaces.length) throw new Refused("That account is not an Owner or Admin of any Workspace.");
  return { personId, workspaces };
}

// The Workspace Webhooks they made or gave a new secret (so they saw it), and the people who joined by their invitations.
async function throughThem(workspaceId: string, personId: string): Promise<{ webhooks: { id: string; name: string }[]; joined: string[] }> {
  const [hooks, replaced, invited] = await Promise.all([
    db().from("webhooks").select("id, name, created_by").eq("workspace_id", workspaceId).is("owner_id", null).is("disabled_at", null),
    db().from("audit_events").select("object_id").eq("workspace_id", workspaceId).eq("actor_id", personId).eq("kind", "webhook.secret_replaced"),
    db().from("invitations").select("email, accepted_by").eq("workspace_id", workspaceId).eq("created_by", personId).not("accepted_by", "is", null).neq("accepted_by", personId),
  ]);
  if (hooks.error || replaced.error || invited.error) throw new Error("What they made could not be read.");
  const seen = new Set(replaced.data.map((e) => e.object_id as string));
  const members = invited.data.length ? await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).in("user_id", invited.data.map((i) => i.accepted_by as string)) : { data: [], error: null };
  if (members.error) throw new Error("Who joined through their invitations could not be read.");
  const still = new Set(members.data.map((m) => m.user_id as string));
  return {
    webhooks: hooks.data.filter((h) => h.created_by === personId || seen.has(h.id as string)).map((h) => ({ id: h.id as string, name: h.name as string })),
    joined: invited.data.filter((i) => still.has(i.accepted_by as string)).map((i) => (i.email as string | null) ?? "someone who used their invitation link"),
  };
}

// A consultant is never someone with power over the Installation or the Organisation, and never the customer themselves.
async function assertMayBeConsultant(email: string, personId: string, ownerId: string): Promise<void> {
  if (personId === ownerId || serverAdminAddresses().includes(email) || (await isInstallationAdmin({ personId }))) throw new Refused("That address is an Installation Admin or the customer's own account.");
  const [org, owner] = await Promise.all([
    db().from("organisation_admins").select("organisation_id").eq("person_id", personId).limit(1),
    db().from("memberships").select("workspace_id").eq("user_id", personId).eq("role", "owner").limit(1),
  ]);
  if (org.error || owner.error) throw new Error("Their roles could not be read.");
  if (org.data.length || owner.data.length) throw new Refused("That address is an Owner or Organisation Admin here, so it cannot be a consultant.");
}

const roleIn = async (workspaceId: string, personId: string) => {
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  if (error) throw new Error("Their membership could not be read.");
  return data?.role as string | undefined;
};

/** Makes the consultant's account, membership and Access Key in the Workspace named by id or name (else the customer's
 * oldest one; a name that does not match exactly one is refused).
 * Safe to run again: the key made before is revoked and a new one is made. */
export async function addConsultant(req: ConsultantRequest): Promise<ConsultantAdded> {
  const role = req.role ?? "admin";
  if (role !== "admin" && role !== "member") throw new Refused("The role is admin or member.");
  const { personId: ownerId, workspaces } = await customer(req.admin);
  const wanted = req.workspaceName?.trim();
  const matching = wanted ? workspaces.filter((w) => w.id === wanted || w.name === wanted) : workspaces.slice(0, 1);
  if (matching.length !== 1) throw new Refused(matching.length ? "Several Workspaces have that name. Give the Workspace's id." : "The account manages no Workspace with that name or id.");
  const [ws] = matching;
  const email = req.email.trim().toLowerCase();
  const personId = await personByAddress(email, true);
  await assertMayBeConsultant(email, personId, ownerId);
  const owner: Actor = { personId: ownerId, workspaceId: ws.id, role: ws.role };
  const added: { account?: { created: true } } = {};
  await ensureSignIn(personId, email, added);
  const current = await roleIn(ws.id, personId);
  if (!current) {
    const { token } = await inviteByEmail(owner, { email, role }, undefined, false);
    await acceptInvitation({ personId, verifiedEmail: email }, token);
  } else if (current !== role) await setRole(owner, personId, role);

  const consultant: Actor = { personId, workspaceId: ws.id, role };
  for (const k of await listAccessKeys(consultant)) {
    if (k.created_by === personId && !k.revoked && k.name === CONSULTANT_KEY_NAME) await revokeAccessKey(consultant, k.id);
  }
  const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
  const scopes: Scope[] = [];
  for (const s of KIT_SCOPES) {
    try {
      checkKeyRequest(consultant, [...scopes, s], expiresOn);
      scopes.push(s);
    } catch {
      // Their role does not allow it.
    }
  }
  const { secret } = await createAccessKey(consultant, { name: CONSULTANT_KEY_NAME, scopes, expiresOn });
  return { workspace: { id: ws.id, name: ws.name }, role, ...added, key: { secret, expiresOn, scopes } };
}

/** Ends the consultant's place in every Workspace the customer manages: their Access Keys and connected assistants, the
 * Feed Keys, View Links and open invitations they made, their Workspace Webhooks (switched off), then the membership, with
 * what they own going to the customer. A Workspace they are the Owner of, and people who joined by their invitations, are
 * left for a person and named. Safe to run again. */
export async function removeConsultant(req: ConsultantRequest): Promise<ConsultantRemoved> {
  const { personId: ownerId, workspaces } = await customer(req.admin);
  const email = req.email.trim().toLowerCase();
  let personId: string;
  try {
    personId = await personByAddress(email, false);
  } catch (e) {
    if (e instanceof Refused && /No person/.test(e.message)) return { workspaces: [], left: [] };
    throw e;
  }
  // Whatever else they have become since they were added, their access here ends; only the customer's own account stays.
  if (personId === ownerId) throw new Refused("That address is the customer's own account.");
  const out: ConsultantRemoved = { workspaces: [], left: [] };
  for (const ws of workspaces) {
    const role = await roleIn(ws.id, personId);
    if (role === "owner") {
      out.left.push(`${ws.name}: they are its Owner, so nothing there was ended. Transfer the Workspace and run this again.`);
      continue;
    }
    const owner: Actor = { personId: ownerId, workspaceId: ws.id, role: ws.role };
    const [feedKeys, links, invites] = await Promise.all([
      db().from("access_keys").select("id, name").eq("workspace_id", ws.id).eq("created_by", personId).is("revoked_at", null).not("feed_id", "is", null),
      db().from("view_links").select("id").eq("workspace_id", ws.id).eq("created_by", personId).is("revoked_at", null),
      db().from("invitations").select("id").eq("workspace_id", ws.id).eq("created_by", personId).is("revoked_at", null).is("accepted_at", null),
    ]);
    if (feedKeys.error || links.error || invites.error) throw new Error("What they made could not be read.");
    const through = await throughThem(ws.id, personId);
    out.left.push(...through.joined.map((who) => `${ws.name}: ${who} joined through an invitation they sent. Check this person and remove them if the customer does not know them.`));
    if (!role && !feedKeys.data.length && !links.data.length && !invites.data.length && !through.webhooks.length) continue;
    const done = { id: ws.id, name: ws.name, feedKeys: [] as string[], viewLinks: 0, invitations: 0, webhooks: [] as string[], metricsLeftOff: 0 };
    const tried = async (what: string, step: () => Promise<unknown>) => {
      try {
        await step();
        return true;
      } catch (e) {
        out.left.push(`${ws.name}: ${what} (${(e as Error).message})`);
        return false;
      }
    };
    // While they are still a member, so their own View Links can be revoked as theirs.
    const consultant: Actor = { personId, workspaceId: ws.id, role: role === "member" ? "member" : "admin" };
    for (const l of links.data) {
      if (await tried("a View Link they made", () => revokeViewLink(role ? consultant : owner, l.id as number))) done.viewLinks++;
    }
    for (const i of invites.data) {
      if (await tried("an invitation they sent", () => revokeInvitation(owner, i.id as number))) done.invitations++;
    }
    for (const k of feedKeys.data) {
      if (await tried(`the Feed Key "${k.name}"`, () => revokeFeedKey(owner, k.id as number))) done.feedKeys.push(k.name as string);
    }
    for (const h of through.webhooks) {
      if (await tried(`the Webhook "${h.name}"`, () => setWebhookEnabled(owner, h.id, false))) done.webhooks.push(h.name);
    }
    await tried("their Access Keys and connected assistants", () => revokeKeysForGuestChange(owner, personId));
    if (role) await tried("their membership", async () => { done.metricsLeftOff = (await removeMember(owner, personId, ownerId)).metricsLeftOff; });
    out.workspaces.push(done);
  }
  // A Workspace of their own that the customer does not manage is none of the customer's.
  const rest = await db().from("memberships").select("workspace_id").eq("user_id", personId).neq("role", "owner");
  if (rest.error) throw new Error("Their memberships could not be read.");
  const count = rest.data.filter((m) => !workspaces.some((w) => w.id === m.workspace_id)).length;
  if (count) out.left.push(`They are still a member of ${count} Workspace(s) the customer's account does not manage.`);
  return out;
}
