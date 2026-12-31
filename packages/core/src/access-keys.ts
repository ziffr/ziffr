// Access Keys (GLOSSARY: Access Key): created by a person for a program, bound to one Workspace, limited to scopes
// and ending on a set day. A Guest has none (a Guest creates nothing). A key acts as its creator, with the creator's current role, and can do no more than its
// scopes allow; it stops when it ends, when it is revoked, when its creator is no longer a member or while they are a Blocked User. Only a hash of
// the secret is stored; the secret is shown once.
import { endFeedProposals } from "./feed-proposal-end";
import { storedScheduledExports } from "./scheduled-exports";
import { track } from "./analytics";
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { hash, insertKey } from "./internal/key-store";
import { AFTER_YES_SCOPES, can, FEED_SCOPE, Forbidden, KEY_ONLY_SCOPES, SCOPES, type Actor, type FeedActor, type KeyActor, type Scope, type WorkspaceRoleName } from "./actor";
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { assertSeesMetrics } from "./sharing";
import { audit } from "./audit-log";
import { isPracticeWorkspace, isShowcaseWorkspace, PracticeRefused, SHOWCASE_REFUSED } from "./practice";
import { actorForGithubPass, GITHUB_PASS_PREFIX } from "./github-connect-token";

const DAY = 86_400_000;
/** The stored form of a secret: its SHA-256, never the secret (kept with the key store). */
export { hash };
const today = () => new Date().toISOString().slice(0, 10);

/** A key as its creator and the workspace's Owners and Admins see it: never the secret. */
/** `kind` is `assistant` for a connected assistant (spec 0023), whose `name` is what the assistant calls itself. */
export type AccessKeyInfo = { id: number; name: string; prefix: string; scopes: string[]; expires_on: string; revoked: boolean; last_used_at: string | null; created_by: string; kind: "program" | "assistant"; created_at: string; export_id: string | null };

/** What any key the actor makes may hold, checked the same for keys made on the Team page and for assistants
 * connected by OAuth (spec 0023): never by a key, never for a Guest, never in the demo, known scopes only, never more
 * than the role allows, and an end date within a year. */
export function checkKeyRequest(actor: Actor, wanted: unknown, expiresOn: unknown, opts: { assistant?: boolean } = {}): { scopes: Scope[]; expires: string } {
  if (actor.key) throw new Forbidden("A key cannot make keys.");
  if (actor.role === "guest") throw new Forbidden("A Guest creates nothing, so no Access Keys or connected assistants.");
  const scopes = [...new Set(Array.isArray(wanted) ? wanted : [])] as Scope[];
  if (!scopes.length || !scopes.every((s) => SCOPES.includes(s))) throw new Error("Pick what the key may do.");
  // A key that fetches a Scheduled Export does nothing else (spec 0132): it is handed to other systems and suppliers.
  if (scopes.includes("exports:read") && scopes.length > 1) throw new Forbidden("A key that fetches a Scheduled Export does nothing else. Make another key for the rest.");
  // A repository's key (spec 0005) offers Starter Kits and nothing else: it sits in another system's secrets.
  if (scopes.includes("kits:offer") && scopes.length > 1) throw new Forbidden("A key that offers Starter Kits does nothing else. Make another key for the rest.");
  // Approving is a person's check: an assistant's connection never holds it, whatever the request says (ticket #427).
  if (opts.assistant && scopes.some((s) => KEY_ONLY_SCOPES.includes(s))) throw new Forbidden("An assistant cannot be allowed to approve values, manage View Links or read usage figures, name who approves, share, manage groups or invite people.");
  // Acting after a yes (spec 0134) is for an assistant's connection, and only once it is offered.
  // Creating Workspaces alone is also a program's key's (POST /api/v1/workspaces).
  if (scopes.some((s) => AFTER_YES_SCOPES.includes(s)) && !(AFTER_A_YES_OFFERED && (opts.assistant || scopes.filter((s) => AFTER_YES_SCOPES.includes(s)).every((s) => s === "workspaces:create")))) throw new Forbidden("This key cannot be allowed to act after a yes.");
  if (scopes.includes("workspace:write") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins change Workspace settings, so only their keys and assistants can.");
  if (scopes.includes("people:invite") && !can(actor, "manage-members")) throw new Forbidden("Your role cannot invite people, so neither can an assistant of yours.");
  if (scopes.includes("shares:confirm") && !can(actor, "share")) throw new Forbidden("Your role cannot share, so neither can an assistant of yours.");
  if (scopes.includes("addresses:new") && !can(actor, "share")) throw new Forbidden("Your role cannot share, so neither can an assistant of yours.");
  if (scopes.includes("addresses:new") && !scopes.some((s) => s === "shares:confirm" || s === "figures:send" || s === "decks:send")) throw new Error("Sending to new addresses needs Share after my yes, Send figures after my yes or Send decks too.");
  // A key never does what its creator's role does not allow (spec 0003); the role is checked again on every call.
  if (scopes.includes("metrics:write") && !can(actor, "create")) throw new Forbidden("Your role cannot create Metrics, so neither can a key of yours.");
  if (scopes.includes("metrics:edit") && !can(actor, "create")) throw new Forbidden("Your role cannot change Metrics, so neither can a key of yours.");
  if (scopes.includes("dashboards:write") && !can(actor, "create")) throw new Forbidden("Your role cannot build dashboards, so neither can a key of yours.");
  if (scopes.includes("decks:write") && !can(actor, "create")) throw new Forbidden("Your role cannot make decks, so neither can a key of yours.");
  if (scopes.includes("analyses:write") && !can(actor, "create")) throw new Forbidden("Your role cannot save analyses, so neither can a key of yours.");
  if (scopes.includes("shares:write") && !can(actor, "share")) throw new Forbidden("Your role cannot share, so neither can a key of yours.");
  if (scopes.includes("shares:propose") && !can(actor, "share")) throw new Forbidden("Your role cannot share, so neither can a key of yours.");
  if (scopes.includes("view-links:write") && !can(actor, "share")) throw new Forbidden("Your role cannot share, so neither can a key of yours.");
  if (scopes.includes("usage:read") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can make a key that reads usage figures.");
  if (scopes.includes("exports:read") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can make a key that fetches a Scheduled Export.");
  if (scopes.includes("kits:offer") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can make a key that offers Starter Kits.");
  if (scopes.includes("feeds:write") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can make a key that creates, renames or deletes Feeds.");
  if (scopes.includes("feeds:propose") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can have Feeds proposed, so only their keys and assistants can.");
  if (scopes.includes("workflows:run") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can make a key that runs Workflows now.");
  if (scopes.includes("tags:write") && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins can make a key that renames or merges Tags.");
  if (scopes.includes("workflows:write") && !can(actor, "create")) throw new Forbidden("Your role cannot build Workflows, so neither can a key of yours.");
  if (scopes.includes("workflows:people") && !scopes.includes("workflows:write")) throw new Error("Naming who approves needs Build workflows too.");
  if (scopes.includes("groups:write") && !can(actor, "manage-groups")) throw new Forbidden("Your role cannot manage groups, so neither can a key of yours.");
  if (scopes.includes("people:write") && !can(actor, "manage-members")) throw new Forbidden("Your role cannot invite or remove people, so neither can a key of yours.");
  const latest = new Date(Date.now() + 365 * DAY).toISOString().slice(0, 10);
  const expires = String(expiresOn ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || expires <= today() || expires > latest) throw new Error("Pick an end date within a year.");
  return { scopes, expires };
}

/** Why a Workspace takes no key, connected assistant or Feed Key, or null where it may. A Showcase Workspace: a secret
 * that works from outside is a way out of it (the database refuses them too). A Practice Workspace has no API, MCP or
 * Feed use (spec 0129). The words name no Workspace, so they read the same whatever it is called. */
async function keysRefusal(workspaceId: string): Promise<string | null> {
  if (await isShowcaseWorkspace(workspaceId)) return SHOWCASE_REFUSED;
  if (await isPracticeWorkspace(workspaceId)) return "This Workspace is for trying Ziffr (a Nordwind Workspace), so it has no Access Keys, Tokens or connected assistants: nothing in it is reached from outside Ziffr.";
  return null;
}

/** Whether a Workspace may be offered where a person picks one for a key or a connected assistant. */
export async function keysAllowed(workspaceId: string): Promise<boolean> {
  return (await keysRefusal(workspaceId)) === null;
}

/** Refuses a key, a connected assistant or a Feed Key where `keysAllowed` is false. */
export async function assertKeysAllowed(workspaceId: string): Promise<void> {
  const why = await keysRefusal(workspaceId);
  if (why) throw new PracticeRefused(why);
}

/** The one Scheduled Export a key with exports:read names, looked up in this Workspace only. */
async function namedExport(workspaceId: string, id: unknown): Promise<string> {
  const [found] = typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? await storedScheduledExports(workspaceId, id) : [];
  if (!found) throw new Error("Pick the Scheduled Export the key may fetch.");
  return found.id;
}

/** Creates a key for the actor (a signed-in person, never another key), working through the end of a day (UTC)
 * within a year. Returns the secret, which is shown this once. */
export async function createAccessKey(actor: Actor, input: { name: string; scopes: Scope[]; expiresOn: string; exportId?: string }): Promise<{ id: number; secret: string }> {
  const { scopes, expires } = checkKeyRequest(actor, input.scopes, input.expiresOn);
  await assertKeysAllowed(actor.workspaceId);
  const exportId = scopes.includes("exports:read") ? await namedExport(actor.workspaceId, input.exportId) : undefined;
  const name = String(input.name ?? "").trim().slice(0, 80) || "Unnamed key";
  const key = await insertKey({ workspace_id: actor.workspaceId, created_by: actor.personId, name, scopes, expires_on: expires, export_id: exportId });
  // The name, scopes and end only: never the secret, its hash or its prefix.
  await audit(actor, { kind: "access_key.created", object: { type: "access_key", id: key.id, name }, details: { scopes, expires_on: key.expires_on, ...(exportId ? { export_id: exportId } : {}) } });
  track(actor, "access_key_created", { scopes: scopes.length });
  return { id: key.id, secret: key.secret };
}


/** The keys the actor may see: their own, or every key of the workspace for Owners and Admins (who see a key and its
 * Access Log, but only Owners may revoke another person's key). */
export async function listAccessKeys(actor: Actor): Promise<AccessKeyInfo[]> {
  if (actor.key) throw new Forbidden();
  // A Feed's keys are the Feed's, listed with it (feeds.ts), not as anyone's own.
  let q = db().from("access_keys").select("id, name, prefix, scopes, expires_on, revoked_at, last_used_at, created_by, kind, created_at, export_id").eq("workspace_id", actor.workspaceId).is("feed_id", null).order("id", { ascending: false });
  if (actor.role !== "owner" && actor.role !== "admin") q = q.eq("created_by", actor.personId);
  const { data, error } = await q;
  // An empty list would read as "no keys": a caller that revokes would then revoke nothing and report success.
  if (error) throw new Error("The Access Keys could not be read.");
  return (data ?? []).map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, expires_on: k.expires_on, revoked: Boolean(k.revoked_at), last_used_at: k.last_used_at, created_by: k.created_by, kind: k.kind, created_at: k.created_at, export_id: k.export_id }));
}

/** Revokes a key: its creator may, and the workspace's Owners may revoke any. A connected assistant's key is
 * disconnected the same way (spec 0023): its tokens are forgotten too, and the Audit Log says it was disconnected. */
export async function revokeAccessKey(actor: Actor, id: number) {
  if (actor.key) throw new Forbidden("A key cannot revoke keys.");
  let q = db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", actor.workspaceId).is("revoked_at", null).is("feed_id", null);
  if (actor.role !== "owner") q = q.eq("created_by", actor.personId);
  const { data } = await q.select("id, name, created_by, kind, connection_id");
  if (!data?.length) throw new Forbidden();
  await closeRevoked(actor, data[0]);
}

type RevokedKey = { id: number; name: string; created_by: string; kind: string; connection_id: string | null };

/** What follows a key's revocation in the actor's Workspace: an assistant's tokens and connection, and the Audit Log. */
async function closeRevoked(actor: Actor, key: RevokedKey) {
  const assistant = key.kind === "assistant";
  await endFeedProposals({ accessKeyIds: [key.id] }, "connection removed");
  if (assistant) await db().from("assistant_tokens").delete().eq("access_key_id", key.id);
  // One Workspace of a connection ends alone; if it was the default, the default empties (the connection does not guess).
  if (key.connection_id) await db().from("assistant_connections").update({ default_workspace_id: null }).eq("id", key.connection_id).eq("default_workspace_id", actor.workspaceId);
  // The last live key of a connection ends the connection itself: its row closes and its refresh tokens are forgotten,
  // so a Workspace added later cannot revive an old token.
  if (key.connection_id) {
    const { count } = await db().from("access_keys").select("id", { count: "exact", head: true }).eq("connection_id", key.connection_id).is("revoked_at", null);
    if (!count) await db().rpc("end_assistant_connection", { p_connection: key.connection_id });
  }
  await audit(actor, { kind: assistant ? "assistant.disconnected" : "access_key.revoked", object: { type: "access_key", id: key.id, name: key.name }, details: { created_by: key.created_by } });
}

/** Revokes a person's own keys and connected assistants in the actor's Workspace, for a change of role from or to Guest
 * (setRole): Owners and Admins only. Feed Keys act for their Feed, not for a person, and stay. */
export async function revokeKeysForGuestChange(actor: Actor, personId: string): Promise<void> {
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
  const { data, error } = await db().from("access_keys").update({ revoked_at: new Date().toISOString() })
    .eq("workspace_id", actor.workspaceId).eq("created_by", String(personId)).is("feed_id", null).is("revoked_at", null)
    .select("id, name, created_by, kind, connection_id");
  if (error) throw new Error("Their Access Keys could not be revoked. Try again.");
  for (const key of data ?? []) await closeRevoked(actor, key);
  await endSpreadsheetKeys(actor, personId);
}

/** The keys of the person's Spreadsheet Sources end with their Access Keys, so none comes back with a later role. */
async function endSpreadsheetKeys(actor: Actor, personId: string): Promise<void> {
  const failed = "Their spreadsheet keys could not be revoked. Try again.";
  const sources = await db().from("spreadsheet_sources").select("id").eq("workspace_id", actor.workspaceId).eq("person_id", String(personId));
  if (sources.error) throw new Error(failed);
  if (!sources.data.length) return;
  const { data, error } = await db().from("spreadsheet_keys").update({ revoked_at: new Date().toISOString() })
    .in("source_id", sources.data.map((s) => s.id)).is("revoked_at", null).select("id");
  if (error) throw new Error(failed);
  if (data.length) await audit(actor, { kind: "spreadsheet_key.revoked", object: { type: "person", id: String(personId) } });
}

/** The Actor a presented secret acts as, or null when it is unknown, wrong, revoked, ended, or its creator has left or is a Guest.
 * A Feed Key gives null here: it acts for no person (see actorForSecret). */
export async function actorForKey(secret: string): Promise<KeyActor | null> {
  const a = await actorForSecret(secret);
  return a && !("feed" in a) ? a : null;
}

/** The Actor a presented secret acts as: a person's key acts for its creator while they are a member and no Guest; a Feed Key
 * acts for its Feed while the Feed exists, whoever made the key (a Feed outlives its creator, spec 0012). Null when
 * the secret is unknown, wrong, revoked or ended, or in the demo. */
export async function actorForSecret(secret: string): Promise<KeyActor | FeedActor | null> {
  // A connected GitHub repository's pass (spec 0144) acts as its Feed Key and only so.
  if (String(secret ?? "").startsWith(GITHUB_PASS_PREFIX)) return actorForGithubPass(secret);
  const m = /^zk_([0-9a-f]{12})_[A-Za-z0-9_-]{43}$/.exec(String(secret ?? ""));
  if (!m) return null;
  const { data: k } = await db().from("access_keys").select(KEY_ROW).eq("prefix", m[1]).maybeSingle();
  if (!k) return null;
  const given = Buffer.from(hash(secret), "hex");
  const stored = Buffer.from(k.secret_hash, "hex");
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) return null;
  // An assistant's key has no secret anyone was shown; it works only with its OAuth tokens (assistant-connections.ts).
  if (k.kind !== "program") return null;
  return actorOfKey(k);
}

/** What actorOfKey needs of a key's row. */
export const KEY_ROW = "id, workspace_id, created_by, secret_hash, scopes, expires_on, revoked_at, feed_id, kind";

/** The Actor a found key acts as, or null: the rules every key follows, whatever credential presented it (a secret,
 * or an assistant's token, spec 0023). Records that it was used. */
export async function actorOfKey(k: { id: number; workspace_id: string; created_by: string; scopes: string[]; expires_on: string; revoked_at: string | null; feed_id: string | null }, opts: { touch?: boolean } = {}): Promise<KeyActor | FeedActor | null> {
  if (k.revoked_at || k.expires_on < today()) return null;
  // The demo has no Access Keys (its made-up people are anyone's); one that got there anyway does nothing.
  if (k.workspace_id === DEMO_WORKSPACE_ID) return null;
  // A Practice Workspace is not reached by a key, an assistant or the API either (spec 0129): a key made there before does nothing.
  if (await isPracticeWorkspace(k.workspace_id)) return null;
  // A trial that has ended takes nothing more, also before its keys are revoked by the cleanup (spec 0021).
  if (await trialEnded(k.workspace_id)) return null;
  if (k.feed_id) {
    const { data: feed } = await db().from("feeds").select("person_id").eq("person_id", k.feed_id).eq("workspace_id", k.workspace_id).is("deleted_at", null).maybeSingle();
    // Exactly the one scope, whatever the row says: a Feed Key never reads.
    if (!feed || k.scopes.length !== 1 || k.scopes[0] !== FEED_SCOPE) return null;
    await db().from("access_keys").update({ last_used_at: new Date().toISOString() }).eq("id", k.id);
    return { feedId: feed.person_id, workspaceId: k.workspace_id, feed: true, key: { id: String(k.id), scopes: [FEED_SCOPE] } };
  }
  const { data: membership } = await db().from("memberships").select("role").eq("workspace_id", k.workspace_id).eq("user_id", k.created_by).maybeSingle();
  // A Guest has no keys: one made before they became a Guest does nothing.
  if (!membership || membership.role === "guest") return null;
  // Blocking a User also revokes their keys for good (user-block-ends.ts); this stops a key the moment they are blocked, before that has run.
  if (await personBlockedIn(k.created_by, k.workspace_id)) return null;
  // A look that only asks whether the key works (the Workspace list of an assistant) is not a use.
  if (opts.touch !== false) await db().from("access_keys").update({ last_used_at: new Date().toISOString() }).eq("id", k.id);
  return { personId: k.created_by, workspaceId: k.workspace_id, role: membership.role as WorkspaceRoleName, key: { id: String(k.id), scopes: k.scopes } };
}

/** The names of the Access Keys that submitted values to a Metric, by key id, for someone who sees the Metric: its
 * history names the program a value came from (spec 0002). Only the name: nothing else of a key leaves here. */
export async function submittingKeyNames(actor: Actor, metricId: number): Promise<Record<number, string>> {
  await assertSeesMetrics(actor, [metricId]);
  const { data: obs } = await db().from("observations").select("access_key_id").eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).not("access_key_id", "is", null);
  const ids = [...new Set((obs ?? []).map((o) => Number(o.access_key_id)))];
  if (!ids.length) return {};
  const { data } = await db().from("access_keys").select("id, name").eq("workspace_id", actor.workspaceId).in("id", ids);
  return Object.fromEntries((data ?? []).map((k) => [k.id, k.name]));
}
