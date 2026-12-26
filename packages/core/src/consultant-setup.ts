// "Set up a consultant" for whoever holds the server (GLOSSARY: Installation, Workspace, Access Key, Feed Key, View Link): a
// named person joins the customer's Workspaces as Admin or Member with two Access Keys of their own in each (one of them
// read only), may have a further Workspace made for the customer, and later loses all of it.
// Run inside the app container (consultant-setup-cli.ts); there is no HTTP route. Every change goes through the core's own
// operations as the customer's account or as the consultant, so their checks and the Audit Log apply. It never makes an
// Owner, Installation Admin or Organisation Admin, and refuses an address that already is one.
import { checkKeyRequest, createAccessKey, listAccessKeys, revokeAccessKey, revokeKeysForGuestChange } from "./access-keys";
import type { Actor, Scope } from "./actor";
import { Refused } from "./actor";
import { adminMfaSetting } from "./admin-second-factor-rules";
import { managedWorkspaces } from "./automation-setup";
import { removeExportDestination } from "./export-destinations";
import { db } from "./db";
import { revokeFeedKey } from "./feeds";
import { removeMember } from "./handover";
import { isInstallationAdmin, serverAdminAddresses } from "./installation-admins";
import { acceptInvitation, inviteByEmail, revokeInvitation, setRole } from "./invitations";
import { createWorkspace } from "./page-data";
import { personByAddress } from "./person-by-address";
import { ensureSignIn } from "./usage-server-set-up";
import { personBlockedIn } from "./user-block";
import { revokeViewLink } from "./view-links";
import { setWebhookEnabled } from "./webhooks";

/** The name of the Access Key this command makes; a second run replaces it. */
export const CONSULTANT_KEY_NAME = "Consultant kit";

/** The name of the read-only Access Key made beside it; a second run replaces it too. */
export const CONSULTANT_READ_KEY_NAME = "Consultant kit (read only)";

// What the read-only key may do, for the kit's assistant: look at Metrics, Dashboards, Decks and Actions.
const READ_SCOPES: Scope[] = ["metrics:read", "dashboards:read", "decks:read", "actions:read"];

// What the consultant's kit needs, in this order (a scope that needs another follows it). One their role does not allow is left out.
const KIT_SCOPES: Scope[] = ["metrics:read", "values:submit", "metrics:write", "metrics:edit", "dashboards:read", "dashboards:write", "decks:read", "workflows:write", "workflows:people", "shares:write", "groups:write", "feeds:write", "workflows:run", "people:write", "workspace:write", "view-links:write"];

// A chat app connected for a Workspace or its Organisation: where the connection is kept, who its row says made it, and the
// Audit Log kind that names whoever else connected it.
const CHAT_CONNECTIONS = [
  { kind: "slack.connected", app: "Slack", table: "slack_installations", by: "installed_by" },
  { kind: "teams.connected", app: "Teams", table: "teams_connections", by: "connected_by" },
  { kind: "whatsapp.connected", app: "WhatsApp", table: "whatsapp_connections", by: "changed_by" },
];

// The live connections of this Workspace, and of its Organisation where the connection belongs to one.
async function chatConnections(workspaceId: string): Promise<{ app: string; kind: string; by: string | null }[]> {
  const ws = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single();
  if (ws.error) throw new Error("What they set up could not be read.");
  const found = await Promise.all(
    CHAT_CONNECTIONS.map(async (c) => {
      let rows = db().from(c.table).select(c.by);
      rows = c.table === "teams_connections" ? rows.eq("workspace_id", workspaceId) : rows.eq("organisation_id", ws.data.organisation_id);
      if (c.table === "slack_installations") rows = rows.is("revoked_at", null);
      const { data, error } = await rows;
      if (error) throw new Error("What they set up could not be read.");
      return (data as unknown as Record<string, string | null>[]).map((row) => ({ app: c.app, kind: c.kind, by: row[c.by] }));
    }),
  );
  return found.flat();
}

/** Who to set up or lock out. `admin` is the customer's own account, which runs the changes. */
export type ConsultantRequest = { admin: string; email: string; role?: "admin" | "member"; workspaceNames?: string[]; person?: string };

/** One Workspace of a consultant with their keys there. The secrets are shown this once. */
export type ConsultantWorkspace = { id: string; name: string; key: { secret: string; expiresOn: string; scopes: Scope[] }; readKey: { secret: string; expiresOn: string } };

/** What setting up prints. */
export type ConsultantAdded = { workspaces: ConsultantWorkspace[]; role: "admin" | "member"; account?: { created: true }; person?: string };

/** What locking out prints, per Workspace. `left` names what was not ended and needs a person; `failed` is the part of it
 * where access is still there (a membership, a key or a role that did not end), the rest is for a person to look at.
 * `noPerson` says that nobody was found, so nothing could be checked. */
export type ConsultantRemoved = { workspaces: { id: string; name: string; feedKeys: string[]; viewLinks: number; invitations: number; webhooks: string[]; exports: string[]; metricsLeftOff: number }[]; left: string[]; failed: string[]; noPerson?: true };

// The customer's account and the Workspaces it manages, oldest first.
async function customer(admin: string): Promise<{ personId: string; workspaces: { id: string; name: string; role: "owner" | "admin" }[] }> {
  if (adminMfaSetting() !== "off") throw new Refused("This Installation asks Installation Admins for a second factor, which a command cannot give.");
  const personId = await personByAddress(admin, false);
  const workspaces = await managedWorkspaces(personId);
  if (!workspaces.length) throw new Refused("That account is not an Owner or Admin of any Workspace.");
  return { personId, workspaces };
}

// Everyone who joined by their invitations, or by those of such a person, whether still a member or not.
async function invitedThrough(workspaceId: string, personId: string, ownerId: string): Promise<Map<string, string>> {
  const found = new Map<string, string>(); // person → the address they were invited at
  for (let next = [personId]; next.length; ) {
    const { data, error } = await db().from("invitations").select("email, accepted_by").eq("workspace_id", workspaceId).in("created_by", next).not("accepted_by", "is", null);
    if (error) throw new Error("Who joined through their invitations could not be read.");
    next = [];
    for (const i of data) {
      const id = i.accepted_by as string;
      if (id === personId || id === ownerId || found.has(id)) continue;
      found.set(id, (i.email as string | null) ?? "someone who used their invitation link");
      next.push(id);
    }
  }
  return found;
}

// What is named for a person to look at: who joined through them and is still a member, and what any of those left open.
async function throughThem(workspaceId: string, personId: string, ownerId: string): Promise<string[]> {
  const invited = await invitedThrough(workspaceId, personId, ownerId);
  if (!invited.size) return [];
  const ids = [...invited.keys()];
  const [members, hooks, exports, keys, links, open] = await Promise.all([
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId).in("user_id", ids),
    webhooksOf(workspaceId, ids),
    exportsOf(workspaceId, ids),
    db().from("access_keys").select("name, created_by").eq("workspace_id", workspaceId).in("created_by", ids).is("revoked_at", null).not("feed_id", "is", null),
    db().from("view_links").select("id, created_by").eq("workspace_id", workspaceId).in("created_by", ids).is("revoked_at", null),
    db().from("invitations").select("email, created_by").eq("workspace_id", workspaceId).in("created_by", ids).is("revoked_at", null).is("accepted_at", null),
  ]);
  if (members.error || keys.error || links.error || open.error) throw new Error("What came in through them could not be read.");
  const who = (id: unknown) => invited.get(id as string);
  return [
    ...members.data.map((m) => `${who(m.user_id)} joined through an invitation from them or from someone they let in. Check this person and remove them if the customer does not know them.`),
    ...hooks.map((h) => `the Webhook "${h.name}", made or given a new secret by ${who(h.by)}, is still on.`),
    ...exports.map((x) => `the Scheduled Export "${x.name}", made or given its destination by ${who(x.by)}, still sends there.`),
    ...keys.data.map((k) => `the Feed Key "${k.name}", made by ${who(k.created_by)}, still works.`),
    ...links.data.map((l) => `a View Link made by ${who(l.created_by)} still works.`),
    ...open.data.map((i) => `an invitation from ${who(i.created_by)} to ${(i.email as string | null) ?? "anyone with the link"} is still open.`),
    ...(await keptBy(workspaceId, ids, (id) => who(id))),
  ];
}

// What someone set up that stays on after they leave and is not ended here, since the Workspace may rely on it.
async function keptBy(workspaceId: string, ids: string[], who: (id: unknown) => string | undefined): Promise<string[]> {
  const [contacts, lists, model, offers, chats] = await Promise.all([
    db().from("contacts").select("created_by").eq("workspace_id", workspaceId).in("created_by", ids),
    db().from("release_lists").select("id, owner_id").eq("workspace_id", workspaceId).in("owner_id", ids).is("ended_at", null),
    db().from("workspace_model_keys").select("set_by").eq("workspace_id", workspaceId).in("set_by", ids),
    db().from("offers").select("created_by").eq("source_workspace_id", workspaceId).in("created_by", ids).is("withdrawn_at", null),
    db().from("audit_events").select("actor_id, kind").eq("workspace_id", workspaceId).in("actor_id", ids).in("kind", CHAT_CONNECTIONS.map((c) => c.kind)),
  ]);
  if (contacts.error || lists.error || model.error || offers.error || chats.error) throw new Error("What they set up could not be read.");
  const by = (rows: unknown[]) => [...new Set(rows.map(who))].join(", ");
  const out: string[] = [];
  if (contacts.data.length) out.push(`${contacts.data.length} Contact(s) added by ${by(contacts.data.map((c) => c.created_by))} can still be asked for values and sent things. Check them under People.`);
  if (lists.data.length) out.push(`${lists.data.length} Release List(s) of ${by(lists.data.map((l) => l.owner_id))} stay readable by their recipients.`);
  if (model.data.length) out.push(`the model key Ask Ziffr uses was set by ${by(model.data.map((m) => m.set_by))}. Replace or remove it.`);
  if (offers.data.length) out.push(`${offers.data.length} Offer(s) to other Workspaces made by ${by(offers.data.map((o) => o.created_by))} are still live.`);
  const live = await chatConnections(workspaceId);
  for (const c of CHAT_CONNECTIONS) {
    const mine = live.filter((r) => r.app === c.app);
    if (!mine.length) continue; // Never connected, or disconnected since.
    const connector = mine.find((r) => r.by && ids.includes(r.by))?.by ?? chats.data.find((e) => e.kind === c.kind)?.actor_id;
    if (connector) out.push(`${c.app} was connected by ${who(connector)}. Check that it is the customer's own, or disconnect it.`);
  }
  return out;
}

// The Feed Keys, View Links and open invitations they made that still work.
async function madeBy(workspaceId: string, personId: string) {
  const [feedKeys, links, invites] = await Promise.all([
    db().from("access_keys").select("id, name").eq("workspace_id", workspaceId).eq("created_by", personId).is("revoked_at", null).not("feed_id", "is", null),
    db().from("view_links").select("id").eq("workspace_id", workspaceId).eq("created_by", personId).is("revoked_at", null),
    db().from("invitations").select("id").eq("workspace_id", workspaceId).eq("created_by", personId).is("revoked_at", null).is("accepted_at", null),
  ]);
  if (feedKeys.error || links.error || invites.error) throw new Error("What they made could not be read.");
  return { feedKeys: feedKeys.data, links: links.data, invites: invites.data };
}

// The Workspace Webhooks, still on, that any of these made or gave a new secret (so they saw it).
async function webhooksOf(workspaceId: string, ids: string[]): Promise<{ id: string; name: string; by: string }[]> {
  const [hooks, replaced] = await Promise.all([
    db().from("webhooks").select("id, name, created_by").eq("workspace_id", workspaceId).is("owner_id", null).is("disabled_at", null),
    db().from("audit_events").select("object_id, actor_id").eq("workspace_id", workspaceId).in("actor_id", ids).eq("kind", "webhook.secret_replaced"),
  ]);
  if (hooks.error || replaced.error) throw new Error("What they made could not be read.");
  const seen = new Map(replaced.data.map((e) => [e.object_id as string, e.actor_id as string]));
  return hooks.data.flatMap((h) => {
    const by = seen.get(h.id as string) ?? (ids.includes(h.created_by as string) ? (h.created_by as string) : undefined);
    return by ? [{ id: h.id as string, name: h.name as string, by }] : [];
  });
}

// The Scheduled Exports with a destination that any of these made, or whose destination or host key they set.
async function exportsOf(workspaceId: string, ids: string[]): Promise<{ id: string; name: string; by: string }[]> {
  const [exports, destinations, changed] = await Promise.all([
    db().from("scheduled_exports").select("id, name, created_by").eq("workspace_id", workspaceId),
    db().from("export_destinations").select("export_id").eq("workspace_id", workspaceId),
    db().from("audit_events").select("object_id, actor_id").eq("workspace_id", workspaceId).in("actor_id", ids).in("kind", ["scheduled_export.destination_set", "scheduled_export.host_key_confirmed"]),
  ]);
  if (exports.error || destinations.error || changed.error) throw new Error("What they made could not be read.");
  const sending = new Set(destinations.data.map((d) => d.export_id as string));
  const seen = new Map(changed.data.map((e) => [e.object_id as string, e.actor_id as string]));
  return exports.data.flatMap((x) => {
    const by = seen.get(x.id as string) ?? (ids.includes(x.created_by as string) ? (x.created_by as string) : undefined);
    return by && sending.has(x.id as string) ? [{ id: x.id as string, name: x.name as string, by }] : [];
  });
}

// What still sends or connects and cannot be traced to anyone, so a person has to look.
async function untraced(workspaceId: string): Promise<string[]> {
  const [destinations, set, live] = await Promise.all([
    db().from("export_destinations").select("export_id, updated_at, scheduled_exports(name)").eq("workspace_id", workspaceId),
    db().from("audit_events").select("object_id, at").eq("workspace_id", workspaceId).eq("kind", "scheduled_export.destination_set").not("actor_id", "is", null).order("id", { ascending: false }),
    chatConnections(workspaceId),
  ]);
  if (destinations.error || set.error) throw new Error("What still sends could not be read.");
  // Known only if somebody set the destination as it is now: a confirmed host key or an older event proves nothing. The
  // row's time is the app's clock and the event's the database's, so a minute of difference is allowed.
  const known = (exportId: string, updatedAt: string) =>
    set.data.some((e) => e.object_id === exportId && Date.parse(e.at as string) >= Date.parse(updatedAt) - 60_000);
  return [
    ...destinations.data
      .filter((d) => !known(d.export_id as string, d.updated_at as string))
      .map((d) => `who set where the Scheduled Export "${(d.scheduled_exports as unknown as { name: string }).name}" sends is not known. Check the destination.`),
    ...[...new Set(live.filter((r) => !r.by).map((r) => r.app))].map((app) => `who connected ${app} is not known. Check that it is the customer's own, or disconnect it.`),
  ];
}

// Power over the Installation or an Organisation, which leaving a Workspace does not end.
async function powersOf(email: string, personId: string): Promise<string[]> {
  const org = await db().from("organisation_admins").select("organisation_id").eq("person_id", personId);
  if (org.error) throw new Error("Their roles could not be read.");
  const out: string[] = [];
  if (serverAdminAddresses().includes(email)) out.push("Their address is named as a server admin (ZIFFR_INSTALLATION_ADMINS). Take it out of the server's settings.");
  else if (await isInstallationAdmin({ personId })) out.push("They are still an Installation Admin. Remove that in the Installation pages.");
  if (org.data.length) out.push(`They are still an Organisation Admin of ${org.data.length} Organisation(s). Remove that in the Organisation.`);
  return out;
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

/** The Workspaces the customer's account manages, so that the one to set a consultant up in can be named beforehand. */
export async function consultantWorkspaces(admin: string): Promise<{ workspaces: { id: string; name: string }[] }> {
  return { workspaces: (await customer(admin)).workspaces.map(({ id, name }) => ({ id, name })) };
}

type Managed = Awaited<ReturnType<typeof customer>>["workspaces"][number];

// Setting up acts as the customer's account and as the consultant, so neither may be blocked in the Workspace; a check that
// cannot be made throws, so nothing goes ahead. Removing does not ask: a blocked person must still be locked out.
async function assertNotBlocked(workspaces: Managed[], ownerId: string, personId: string): Promise<void> {
  for (const ws of workspaces) {
    if (await personBlockedIn(ownerId, ws.id)) throw new Refused(`${ws.name}: the customer's account is blocked there, so nothing was set up.`);
    if (await personBlockedIn(personId, ws.id)) throw new Refused(`${ws.name}: that person is blocked there, so nothing was set up.`);
  }
}

// Puts the person into one Workspace with the role and gives them fresh keys there; those made before are revoked.
async function join(ws: Managed, ownerId: string, personId: string, email: string, role: "admin" | "member"): Promise<ConsultantWorkspace> {
  const owner: Actor = { personId: ownerId, workspaceId: ws.id, role: ws.role };
  const current = await roleIn(ws.id, personId);
  if (!current) {
    const { token } = await inviteByEmail(owner, { email, role }, undefined, false);
    await acceptInvitation({ personId, verifiedEmail: email }, token);
  } else if (current !== role) await setRole(owner, personId, role);

  const consultant: Actor = { personId, workspaceId: ws.id, role };
  for (const k of await listAccessKeys(consultant)) {
    if (k.created_by === personId && !k.revoked && (k.name === CONSULTANT_KEY_NAME || k.name === CONSULTANT_READ_KEY_NAME)) await revokeAccessKey(consultant, k.id);
  }
  const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
  const make = async (name: string, wanted: Scope[]) => {
    const scopes: Scope[] = [];
    for (const s of wanted) {
      try {
        checkKeyRequest(consultant, [...scopes, s], expiresOn);
        scopes.push(s);
      } catch {
        // Their role does not allow it.
      }
    }
    const { id, secret } = await createAccessKey(consultant, { name, scopes, expiresOn });
    return { id, secret, expiresOn, scopes };
  };
  const { id: keyId, ...key } = await make(CONSULTANT_KEY_NAME, KIT_SCOPES);
  // Both keys or neither (a trial has a limit on keys): a first key whose secret is never shown would only take up room.
  const read = await make(CONSULTANT_READ_KEY_NAME, READ_SCOPES).catch(async (e: Error) => {
    await revokeAccessKey(consultant, keyId);
    throw new Refused(`${ws.name}: the two Access Keys could not both be made, so none was kept there. ${e.message}`);
  });
  return { id: ws.id, name: ws.name, key, readKey: { secret: read.secret, expiresOn } };
}

/** Makes the consultant's account and, in every Workspace the customer's account owns, their membership and Access Keys.
 * Workspaces named by id or name limit it to those (which may be ones the account only administers); a name that does not
 * match exactly one is refused. Safe to run again: the keys made before are revoked and new ones are made. */
export async function addConsultant(req: ConsultantRequest): Promise<ConsultantAdded> {
  const role = req.role ?? "admin";
  if (role !== "admin" && role !== "member") throw new Refused("The role is admin or member.");
  const { personId: ownerId, workspaces } = await customer(req.admin);
  const wanted = (req.workspaceNames ?? []).map((n) => n.trim()).filter(Boolean);
  // All names are checked before anything is changed.
  const chosen = wanted.map((name) => {
    const matching = workspaces.filter((w) => w.id === name || w.name === name);
    if (matching.length !== 1) throw new Refused(matching.length ? `Several Workspaces are named "${name}". Give the Workspace's id.` : `The account manages no Workspace with that name or id: "${name}".`);
    return matching[0];
  });
  const targets = wanted.length ? [...new Set(chosen)] : workspaces.filter((w) => w.role === "owner");
  if (!targets.length) throw new Refused("The account owns no Workspace. Name the ones to use.");
  const email = req.email.trim().toLowerCase();
  const personId = await personByAddress(email, true);
  await assertMayBeConsultant(email, personId, ownerId);
  // All Workspaces are asked before anything is changed.
  await assertNotBlocked(targets, ownerId, personId);
  const added: { account?: { created: true } } = {};
  await ensureSignIn(personId, email, added);
  const out: ConsultantWorkspace[] = [];
  for (const ws of targets) out.push(await join(ws, ownerId, personId, email, role));
  return { workspaces: out, role, ...added, person: personId };
}

/** Makes a further Workspace with the customer's account as Owner and the consultant as Admin, with their keys there. Only
 * someone this command set up, and who is still an Admin or Member of one of the customer's Workspaces, may have one made.
 * Asked again with the same name, it gives new keys for the Workspace made before, in the role they hold there; a role is
 * never changed, and a Workspace of that name they are not an Admin or Member of is refused, so that this is no way in. */
export async function addConsultantWorkspace(req: { admin: string; email: string; name: string }): Promise<ConsultantAdded> {
  const name = String(req.name ?? "").trim().slice(0, 80);
  if (!name) throw new Refused("Give the Workspace a name.");
  const { personId: ownerId, workspaces } = await customer(req.admin);
  const email = req.email.trim().toLowerCase();
  const personId = await personByAddress(email, false);
  await assertMayBeConsultant(email, personId, ownerId);
  const theirs = new Map<string, "admin" | "member">();
  for (const ws of workspaces) {
    const role = await roleIn(ws.id, personId);
    if (role === "admin" || role === "member") theirs.set(ws.id, role);
  }
  // A membership alone says nothing (a colleague or a Guest has one too): the key this command makes does.
  const proof = theirs.size ? await db().from("access_keys").select("id").in("workspace_id", [...theirs.keys()]).eq("created_by", personId).eq("name", CONSULTANT_KEY_NAME).is("revoked_at", null).limit(1) : null;
  if (proof?.error) throw new Error("Their Access Keys could not be read.");
  if (!proof?.data.length) throw new Refused("That person is not a consultant here.");
  const same = workspaces.filter((w) => w.name === name);
  let target = same.find((w) => theirs.has(w.id));
  const role = (target && theirs.get(target.id)) || "admin";
  if (!target) {
    if (same.length) throw new Refused("A Workspace with that name exists already and they are not in it as an Admin or Member. The customer has to add them to it.");
    // Asked in every Workspace of the customer first: the new one is in an Organisation of theirs.
    await assertNotBlocked(workspaces, ownerId, personId);
    const id = await createWorkspace(ownerId, name);
    target = { id, name, role: "owner" };
  }
  await assertNotBlocked([target], ownerId, personId);
  return { workspaces: [await join(target, ownerId, personId, email, role)], role, person: personId };
}

/** Ends the consultant's place in every Workspace the customer manages: the membership first (with what they own going to
 * the customer; it ends their Access Keys, View Links and open invitations too), then their Workspace Webhooks (switched
 * off), the destinations of their Scheduled Exports (removed) and whatever else they made that still works. What the
 * Workspace may rely on (Contacts, chat connections, model key, Release Lists, Offers) is named instead. A Workspace they are the Owner of, people who joined through them (and
 * what those left open) and any Installation or Organisation role are left for a person and named. Safe to run again. */
export async function removeConsultant(req: ConsultantRequest): Promise<ConsultantRemoved> {
  const { personId: ownerId, workspaces } = await customer(req.admin);
  const email = req.email.trim().toLowerCase();
  // The id from setting up finds them also after they deleted their account or changed their address; whoever has the
  // address now is ended too.
  const given = req.person?.trim().toLowerCase();
  if (given !== undefined && !PERSON_ID.test(given)) throw new Refused("That is not a person's id.");
  let byAddress: string | undefined;
  try {
    byAddress = await personByAddress(email, false);
  } catch (e) {
    if (!(e instanceof Refused && /No person/.test(e.message))) throw e;
  }
  const out: ConsultantRemoved = { workspaces: [], left: [], failed: [] };
  // A given id that is nobody here checks nothing, which must not read as done.
  let known = given;
  if (given) {
    const { data, error } = await db().from("profiles").select("id").eq("id", given).maybeSingle();
    if (error) throw new Error("The person could not be looked up.");
    if (!data) {
      known = undefined;
      stillIn(out, "No person has the id that was given, so nothing could be checked for it. Check the id, and look at the people, Feed Keys, View Links, Webhooks and Scheduled Exports of each Workspace.");
    } else if (!(await traced(given, workspaces))) {
      out.left.push("The person with the id that was given shows no sign of having been set up in these Workspaces. Check the id.");
    }
  }
  const people = [...new Set([known, byAddress].filter((id): id is string => !!id))];
  if (!people.length) {
    if (!given) {
      out.noPerson = true;
      out.left.push("No person has that address here, so nothing could be checked. If they had an account, they may have deleted it or changed the address: look at the people, Feed Keys, View Links, Webhooks and Scheduled Exports of each Workspace.");
    }
    if (serverAdminAddresses().includes(email)) stillIn(out, "Their address is named as a server admin (ZIFFR_INSTALLATION_ADMINS). Take it out of the server's settings.");
    return out;
  }
  // Whatever else they have become since they were added, their access here ends; only the customer's own account stays.
  if (people.includes(ownerId)) throw new Refused("That address is the customer's own account.");
  for (const personId of people) await removePerson(out, email, personId, ownerId, workspaces);
  return out;
}

const PERSON_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Whether this command left a sign of the person: a membership, or a key of its name (ended or not) that they made.
async function traced(personId: string, workspaces: Managed[]): Promise<boolean> {
  const ids = workspaces.map((w) => w.id);
  const [members, keys] = await Promise.all([
    db().from("memberships").select("user_id").in("workspace_id", ids).eq("user_id", personId).limit(1),
    db().from("access_keys").select("id").in("workspace_id", ids).eq("created_by", personId).eq("name", CONSULTANT_KEY_NAME).limit(1),
  ]);
  if (members.error || keys.error) throw new Error("What they have could not be read.");
  return members.data.length > 0 || keys.data.length > 0;
}

// Something that is still a way in: it is left and it failed.
function stillIn(out: ConsultantRemoved, line: string) {
  out.left.push(line);
  out.failed.push(line);
}

async function removePerson(out: ConsultantRemoved, email: string, personId: string, ownerId: string, workspaces: Managed[]): Promise<void> {
  for (const ws of workspaces) {
    const role = await roleIn(ws.id, personId);
    if (role === "owner") {
      stillIn(out, `${ws.name}: they are its Owner, so nothing there was ended. Transfer the Workspace and run this again.`);
      continue;
    }
    const owner: Actor = { personId: ownerId, workspaceId: ws.id, role: ws.role };
    const before = await madeBy(ws.id, personId);
    const done = { id: ws.id, name: ws.name, feedKeys: [] as string[], viewLinks: 0, invitations: 0, webhooks: [] as string[], exports: [] as string[], metricsLeftOff: 0 };
    const tried = async (what: string, step: () => Promise<unknown>) => {
      try {
        await step();
        return true;
      } catch (e) {
        stillIn(out, `${ws.name}: ${what} (${(e as Error).message})`);
        return false;
      }
    };
    // Connected assistants are only ended properly while their keys are still live, so they go just before the membership.
    await tried("their Access Keys and connected assistants", () => revokeKeysForGuestChange(owner, personId));
    // The membership next: from here on they can make nothing new, so what is read after this is all there is.
    if (role) await tried("their membership", async () => { done.metricsLeftOff = (await removeMember(owner, personId, ownerId)).metricsLeftOff; });
    const after = await madeBy(ws.id, personId);
    const ended = <T extends { id: unknown }>(was: T[], now: T[]) => was.filter((x) => !now.some((y) => y.id === x.id));
    done.feedKeys = ended(before.feedKeys, after.feedKeys).map((k) => k.name as string);
    done.viewLinks = ended(before.links, after.links).length;
    done.invitations = ended(before.invites, after.invites).length;
    for (const l of after.links) {
      if (await tried("a View Link they made", () => revokeViewLink(owner, l.id as number))) done.viewLinks++;
    }
    for (const i of after.invites) {
      if (await tried("an invitation they sent", () => revokeInvitation(owner, i.id as number))) done.invitations++;
    }
    for (const k of after.feedKeys) {
      if (await tried(`the Feed Key "${k.name}"`, () => revokeFeedKey(owner, k.id as number))) done.feedKeys.push(k.name as string);
    }
    for (const x of await exportsOf(ws.id, [personId])) {
      if (await tried(`the destination of the Scheduled Export "${x.name}"`, () => removeExportDestination(owner, x.id))) done.exports.push(x.name);
    }
    // Their own chat links would otherwise stay on record for an account that is no longer here.
    for (const table of ["slack_links", "telegram_links"]) {
      await tried("their chat links", async () => {
        const { error } = await db().from(table).delete().eq("workspace_id", ws.id).eq("person_id", personId);
        if (error) throw new Error("They could not be removed.");
      });
    }
    for (const h of await webhooksOf(ws.id, [personId])) {
      if (await tried(`the Webhook "${h.name}"`, () => setWebhookEnabled(owner, h.id, false))) done.webhooks.push(h.name);
    }
    out.left.push(...(await keptBy(ws.id, [personId], () => "them")).map((line) => `${ws.name}: ${line}`));
    out.left.push(...(await throughThem(ws.id, personId, ownerId)).map((line) => `${ws.name}: ${line}`));
    out.left.push(...(await untraced(ws.id)).map((line) => `${ws.name}: ${line}`));
    if (role || done.feedKeys.length || done.viewLinks || done.invitations || done.webhooks.length || done.exports.length) out.workspaces.push(done);
  }
  for (const line of await powersOf(email, personId)) stillIn(out, line);
  // A Workspace they made themselves is theirs: nothing in it is ended, so it is named for the customer to see.
  const own = await db().from("memberships").select("workspaces(id, name)").eq("user_id", personId).eq("role", "owner");
  if (own.error) throw new Error("Their memberships could not be read.");
  for (const row of own.data) {
    const w = row.workspaces as unknown as { id: string; name: string };
    if (!workspaces.some((x) => x.id === w.id)) out.left.push(`${w.name}: they are the Owner of this Workspace, so nothing there was ended. Check with them what is in it and delete it, or transfer it to the customer and run this again.`);
  }
  const rest = await db().from("memberships").select("workspace_id").eq("user_id", personId).neq("role", "owner");
  if (rest.error) throw new Error("Their memberships could not be read.");
  const count = rest.data.filter((m) => !workspaces.some((w) => w.id === m.workspace_id)).length;
  if (count) stillIn(out, `They are still a member of ${count} Workspace(s) the customer's account does not manage.`);
}
