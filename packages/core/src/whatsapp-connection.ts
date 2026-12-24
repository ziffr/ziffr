// Connecting WhatsApp (spec 0075, ticket 2; GLOSSARY: Connection, Workspace, Workspace Role). Each Workspace brings its
// own Meta account: an Owner or Admin enters the app's ID and secret and a system user's token, Ziffr checks them with
// Meta, picks the number, subscribes the app to the WhatsApp account and points the account's webhook at Ziffr. Nobody
// else pays and nothing is shared between Workspaces. The app secret and the token are sealed with the Workspace Key, as
// Slack's bot token is: no loader here returns them, and no page shows them again. Until the whole spec is built, the real
// connection is offered only with ZIFFR_WHATSAPP_PREVIEW=1; otherwise WhatsApp stays simulated.
import { assertNotMadeUp } from "./made-up-person";
import { randomBytes } from "node:crypto";
import { assertCan, type Actor } from "./actor";
import { audit } from "./audit-log";
import { track } from "./analytics";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { openSecretRotating, sealSecret, secretsKey, whatsappOrganisationContext } from "./secrets";
import { isOrganisationAdmin, mayConnectChatApp, organisationOfWorkspace, whatsAppHolderOf } from "./whatsapp-organisation";
import { openRows, sealRow } from "./sealed-columns";
import { assertMayLeave } from "./practice";
import { settingsInEffect } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { callGraph, WhatsAppError } from "./whatsapp-api";
import { submitWhatsAppTemplates, templatesView, type TemplatesView } from "./whatsapp-templates";

/** Meta's page about what WhatsApp messages cost; Ziffr names no prices, which change. */
export const WHATSAPP_PRICING_URL = "https://developers.facebook.com/docs/whatsapp/pricing";
/** The sentence said wherever WhatsApp is turned on: who pays. */
import { WHATSAPP_COST_NOTICE } from "./whatsapp-cost-notice";
export { WHATSAPP_COST_NOTICE };
/** Messages a Workspace may send a calendar month until an Owner or Admin changes it. */
export const WHATSAPP_DEFAULT_CAP = 500;

/** The permissions the token needs to send and to look after the account. */
const NEEDED_SCOPES = ["whatsapp_business_messaging", "whatsapp_business_management"];

/** Whether the real connection is offered on this Installation yet (the preview switch). */
export const whatsAppPreviewOn = (env: Record<string, string | undefined> = process.env): boolean => env.ZIFFR_WHATSAPP_PREVIEW === "1";

/** What an Owner or Admin types: three values, and where Meta names no single account or number, which to use. */
export type WhatsAppConnectInput = { appId: string; appSecret: string; token: string; wabaId?: string; phoneNumberId?: string; pin?: string };

/** The result of connecting: connected, or one more thing Ziffr needs to be told, with a plain sentence for it. Nothing
 * is kept until it is connected. */
export type WhatsAppConnectResult =
  | { result: "connected"; /** Set where the number changed: people's earlier links were removed and they must link again. */ linksRemoved?: true; say?: string }
  | { result: "needs"; needs: "waba" | "number" | "pin"; say: string; numbers?: { id: string; display: string }[] };

/** One line of the checklist on the Connections page. */
export type ChecklistItem = { key: "credentials" | "number" | "webhook" | "templates" | "last_send"; label: string; state: "done" | "todo" | "waiting"; fix: string | null };

/** What a hosted Organisation's WhatsApp comes to for one person here: whether the Organisation holds a connection, whether
 * this Workspace uses it, and who may connect it or switch it on. Names no number and no secret. */
export type WhatsAppOrganisationRow = { name: string; held: boolean; usedHere: boolean; canConnect: boolean; canSwitch: boolean };

/** The connection as a page may show it, never its secrets. A Member or Guest learns only whether it is connected. */
export type WhatsAppStatus = {
  /** Whether a real connection can be made here: preview switched on, the site address public and the secrets key set. */
  available: boolean;
  canManage: boolean;
  connected: boolean;
  /** The Organisation's part (spec 0112): null for a Guest, and in the Installation's implicit Organisation. */
  organisation: WhatsAppOrganisationRow | null;
  /** Owners and Admins only below. */
  displayNumber: string | null;
  checklist: ChecklistItem[];
  /** Each template's state and whether marketing-class ones are allowed; Owners and Admins only. */
  templates: TemplatesView | null;
  monthlyCap: number | null;
  /** The address and verify token to paste into the App Dashboard, only where Meta refused the webhook override. */
  paste: { address: string; verifyToken: string } | null;
  costNotice: string;
  pricingUrl: string;
};

/** The credentials of a connection, opened. Only for the core's WhatsApp code; never handed to a page. */
export type WhatsAppCredentials = { workspaceId: string; /** The Workspace whose row holds the connection (the Organisation's, spec 0112); the asking one where it is its own. */ holderId?: string; appId: string; appSecret: string; token: string; wabaId: string; phoneNumberId: string; webhookKey: string; verifyToken: string };

function mayManage(actor: Actor) {
  assertCan(actor, "manage-members");
  // Before Meta is called: the demo never reaches a real account.
  refuseInDemo(actor);
}

/** The public https address from a site setting, without a trailing slash; null where there is none. */
export const siteOf = (site: string | undefined) => (/^https:\/\/[^\s/]+/.test(site ?? "") ? String(site).replace(/\/+$/, "") : null);
/** The address Meta posts to, for a webhook key. */
const webhookAddress = (site: string, key: string) => `${site}/api/whatsapp/updates/${key}`;
const id = (v: unknown, pattern = /^[0-9]{5,25}$/) => (typeof v === "string" && pattern.test(v) ? v : null);
/** Who may connect or disconnect: an Owner or Admin where the Installation's implicit Organisation holds WhatsApp per
 * Workspace; an Organisation Admin where a hosted Organisation holds it (the same rule as Slack). Returns the Organisation. */
export async function mayConnect(actor: Actor) {
  refuseInDemo(actor);
  return mayConnectChatApp(actor, needsOwnerOrAdmin(actor));
}
const needsOwnerOrAdmin = (actor: Actor) => (actor.role === "owner" || actor.role === "admin") && actor.workspaceId !== DEMO_WORKSPACE_ID;

async function readiness(): Promise<{ ok: true; site: string } | { ok: false; why: string }> {
  if (!whatsAppPreviewOn()) return { ok: false, why: "WhatsApp is not available yet: messages stay in the Outbox." };
  const settings = await settingsInEffect();
  const site = siteOf(settings.ZIFFR_SITE_URL);
  if (!site) return { ok: false, why: "WhatsApp needs this Ziffr to have a public https address (ZIFFR_SITE_URL), so that Meta can reach it. Whoever runs this Ziffr sets it." };
  if (!secretsKey(settings)) return { ok: false, why: "WhatsApp needs the key that seals secrets (ZIFFR_SECRETS_KEY). Whoever runs this Ziffr sets it." };
  return { ok: true, site };
}

/** Connects the Workspace's own WhatsApp for an Owner or Admin. Checks with Meta that the app, its secret and the token
 * belong together and carry the permissions, finds the account and the number (asking which where there are several),
 * registers the number with a PIN where it needs one, subscribes the app to the account and sets the webhook. Throws plain
 * words for anything refused; answers `needs` where one more value is wanted. */
export async function connectWhatsApp(actor: Actor, input: WhatsAppConnectInput): Promise<WhatsAppConnectResult> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  const org = await mayConnect(actor);
  // A Practice Workspace (spec 0063) connects no outside account.
  await assertMayLeave(actor.workspaceId, "whatsapp", { setup: true });
  const ready = await readiness();
  if (!ready.ok) throw new Error(ready.why);
  const appId = id(input?.appId);
  const appSecret = typeof input?.appSecret === "string" && /^[A-Za-z0-9]{16,80}$/.test(input.appSecret.trim()) ? input.appSecret.trim() : null;
  const token = typeof input?.token === "string" && /^[A-Za-z0-9_-]{20,1000}$/.test(input.token.trim()) ? input.token.trim() : null;
  if (!appId) throw new Error("The App ID is the number shown at the top of your app in the App Dashboard.");
  if (!appSecret) throw new Error("The app secret is a string of letters and digits under App settings, Basic, in the App Dashboard.");
  if (!token) throw new Error("The access token is the long string made for the system user.");
  const wabaGiven = input.wabaId ? id(input.wabaId) : null;
  if (input.wabaId && !wabaGiven) throw new Error("The WhatsApp Business Account ID is a number.");
  const numberGiven = input.phoneNumberId ? id(input.phoneNumberId) : null;
  if (input.phoneNumberId && !numberGiven) throw new Error("The number's ID is a number, not the phone number itself.");
  const pin = input.pin ? (/^[0-9]{6}$/.test(input.pin) ? input.pin : null) : null;
  if (input.pin && !pin) throw new Error("The PIN is six digits.");

  // 1. The three values belong together and carry the permissions: Meta says so about the token, asked with the app's own.
  let checked: Record<string, unknown>;
  try {
    checked = await callGraph("GET", ["debug_token"], { token: `${appId}|${appSecret}`, query: { input_token: token } });
  } catch (e) {
    if (e instanceof WhatsAppError && (e.code === 190 || e.code === 100 || e.status === 400)) throw new Error("The App ID, the app secret and the token do not belong together. Check each against the App Dashboard.");
    throw asPlain(e);
  }
  const data = (checked.data ?? {}) as { app_id?: unknown; is_valid?: unknown; scopes?: unknown; granular_scopes?: unknown };
  if (data.is_valid !== true || String(data.app_id) !== appId) throw new Error("The App ID, the app secret and the token do not belong together. Check each against the App Dashboard.");
  const scopes = Array.isArray(data.scopes) ? data.scopes.map(String) : [];
  const missing = NEEDED_SCOPES.filter((s) => !scopes.includes(s));
  if (missing.length) throw new Error(`The token is missing ${missing.join(" and ")}. Make a new token for the system user with all three permissions: business_management, whatsapp_business_messaging and whatsapp_business_management.`);

  // 2. The WhatsApp Business Account: the one Meta names for the token, or the one the person gave when Meta names several or none.
  const named = new Set<string>();
  if (Array.isArray(data.granular_scopes)) {
    for (const g of data.granular_scopes as { scope?: unknown; target_ids?: unknown }[]) {
      if (g?.scope === "whatsapp_business_management" && Array.isArray(g.target_ids)) for (const t of g.target_ids) { const v = id(String(t)); if (v) named.add(v); }
    }
  }
  let wabaId = wabaGiven;
  if (wabaId && named.size && !named.has(wabaId)) throw new Error("The token does not give access to that WhatsApp Business Account. Give the system user that account in Business Settings.");
  if (!wabaId && named.size === 1) wabaId = [...named][0];
  if (!wabaId) return { result: "needs", needs: "waba", say: "Meta did not name the WhatsApp Business Account for this token. Enter its ID: it is shown in the App Dashboard under WhatsApp, API setup." };

  // 3. The number.
  let list: { id: string; display: string; status: string }[];
  try {
    const r = await callGraph("GET", [wabaId, "phone_numbers"], { token, query: { fields: "id,display_phone_number,status" } });
    list = (Array.isArray(r.data) ? (r.data as { id?: unknown; display_phone_number?: unknown; status?: unknown }[]) : [])
      .flatMap((n) => { const nid = id(String(n?.id)); return nid ? [{ id: nid, display: String(n.display_phone_number ?? "").replace(/[^\d+() -]/g, "").slice(0, 40), status: String(n.status ?? "") }] : []; });
  } catch (e) { throw asPlain(e); }
  if (!list.length) throw new Error("That WhatsApp account has no phone number yet. Add one in the App Dashboard and verify it by code, then connect again.");
  const number = numberGiven ? list.find((n) => n.id === numberGiven) : list.length === 1 ? list[0] : undefined;
  if (numberGiven && !number) throw new Error("That number does not belong to the WhatsApp account.");
  if (!number) return { result: "needs", needs: "number", say: "That account has several numbers. Choose the one Ziffr should use.", numbers: list.map(({ id: i, display }) => ({ id: i, display })) };

  // One Organisation per app and per number on an Installation: an app has one webhook, and a message must name one
  // Organisation. A hosted Organisation holds one connection, kept in one Workspace's row; the implicit one a row per Workspace.
  const { data: held } = org.implicit ? { data: null } : await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", org.id).limit(1);
  const target = held?.[0]?.workspace_id ? String(held[0].workspace_id) : actor.workspaceId;
  const [{ data: appTaken }, { data: numberTaken }] = await Promise.all([
    db().from("whatsapp_connections").select("workspace_id").eq("app_id", appId).neq("workspace_id", target).limit(1),
    db().from("whatsapp_connections").select("workspace_id").eq("phone_number_id", number.id).neq("workspace_id", target).limit(1),
  ]);
  const another = org.implicit ? "another Workspace here. An app can serve one Workspace" : "another Organisation. An app can serve one Organisation";
  if (appTaken?.length) throw new Error(`That app is already connected to ${another}.`);
  if (numberTaken?.length) throw new Error(`That number is already connected to ${org.implicit ? "another Workspace here. A number can serve one Workspace" : "another Organisation. A number can serve one Organisation"}.`);

  // 4. A number not registered with Cloud API yet is registered with the PIN the person sets.
  if (number.status !== "CONNECTED") {
    if (!pin) return { result: "needs", needs: "pin", say: "This number is not registered for messaging yet. Set a six-digit PIN to register it. Keep it: Meta asks for it if the number is ever registered again." };
    try { await callGraph("POST", [number.id, "register"], { token, body: { messaging_product: "whatsapp", pin } }); } catch (e) { throw asPlain(e); }
  }

  // 5. Subscribe the app to the account and point the account's webhook at Ziffr (a webhook override: the app's own is untouched).
  const webhookKey = randomBytes(32).toString("base64url");
  const verifyToken = randomBytes(32).toString("base64url");
  const before = await whatsAppCredentials(target).catch(() => null);
  let webhookState: "set" | "paste" = "set";
  try {
    await callGraph("POST", [wabaId, "subscribed_apps"], { token, body: { override_callback_uri: webhookAddress(ready.site, webhookKey), verify_token: verifyToken } });
  } catch (e) {
    // A refused token ends here; anything else leaves the person to paste the address into the App Dashboard.
    if (e instanceof WhatsAppError && (e.code === 190 || e.status === 401)) throw asPlain(e);
    webhookState = "paste";
  }

  const fields = {
    workspace_id: target, app_id: appId, waba_id: wabaId, phone_number_id: number.id, display_number: number.display,
    webhook_key: webhookKey, verify_token: verifyToken, webhook_state: webhookState,
    status: "connected", last_error: null, last_checked_at: new Date().toISOString(), changed_by: actor.personId, changed_at: new Date().toISOString(),
  };
  // A hosted Organisation's secrets are sealed under the Organisation, so they outlive the Workspace that made the row;
  // the implicit one's under the Workspace Key, as ever.
  const sealed = org.implicit
    ? await sealRow("whatsapp_connections", target, { ...fields, app_secret: appSecret, token })
    : { ...fields, organisation_id: org.id, secrets_sealed_by: "organisation", app_secret: sealSecret(appSecret, whatsappOrganisationContext(org.id, "app_secret")), token: sealSecret(token, whatsappOrganisationContext(org.id, "token")) };
  const { error } = await db().from("whatsapp_connections").upsert(sealed, { onConflict: "workspace_id" });
  if (error?.code === "23505") throw new Error("That app or number is already connected to another Organisation or Workspace here.");
  if (error) throw new Error("WhatsApp could not be connected. Try again in a moment.");
  // The Workspace it was connected from uses it from now on; every other Workspace of the Organisation switches it on itself.
  await db().from("workspaces").update({ whatsapp_used_at: new Date().toISOString() }).eq("id", actor.workspaceId).is("whatsapp_used_at", null);
  // People's links belong to the number they wrote to: another number (or account) now means they must link again, and
  // no code, confirmation or window of the old one counts. The same number again keeps them (a reconnection).
  const relink = await dropLinksOfOtherNumbers(org.implicit ? [actor.workspaceId] : await workspacesOf(org.id), number.id);
  // An account connected before and a different one now: its subscription goes, so nothing of the old one points at Ziffr.
  if (before && before.wabaId !== wabaId) await unsubscribe(before);
  await audit(actor, { kind: "whatsapp.connected", object: { type: "workspace", id: actor.workspaceId } });
  // The templates go to Meta now; whatever Meta refuses shows on the checklist as what to fix and never fails the connection.
  try { await submitWhatsAppTemplates({ workspaceId: actor.workspaceId, appId, appSecret, token, wabaId, phoneNumberId: number.id, webhookKey, verifyToken }); } catch { /* shown on the checklist; Submit again */ }
  track(actor, "connector_connected", { kind: "whatsapp" });
  return relink ? { result: "connected", linksRemoved: true, say: "This is a different number, so people's earlier WhatsApp links were removed. Everyone links again with a new code." } : { result: "connected" };
}

/** Removes the Workspace's links, link codes and so owed confirmations that were made under another number than the one
 * now connected; true when any link went. A link without a number (made before it was kept) counts as another. */
async function dropLinksOfOtherNumbers(workspaceIds: string[], phoneNumberId: string): Promise<boolean> {
  const other = `phone_number_id.is.null,phone_number_id.neq.${phoneNumberId}`; // phoneNumberId is digits only (checked above)
  const { data } = await db().from("whatsapp_links").delete().in("workspace_id", workspaceIds).or(other).select("workspace_id");
  const gone = [...new Set((data ?? []).map((r) => r.workspace_id as string))];
  if (gone.length) await db().from("whatsapp_link_codes").delete().in("workspace_id", gone);
  return !!data?.length;
}

/** The Workspaces of an Organisation: ids only. */
async function workspacesOf(organisationId: string): Promise<string[]> {
  const { data } = await db().from("workspaces").select("id").eq("organisation_id", organisationId);
  return (data ?? []).map((r) => r.id as string);
}

/** Disconnects WhatsApp for an Owner or Admin: the sealed credentials are deleted and the app is unsubscribed from the
 * account where Meta still lets Ziffr (a failure is ignored). People's links are kept for a reconnection of the same number. */
export async function disconnectWhatsApp(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  const org = await mayConnect(actor);
  // A hosted Organisation's connection is one row, wherever it is kept; the implicit one's is this Workspace's own.
  const holder = org.implicit ? actor.workspaceId : (await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", org.id).limit(1)).data?.[0]?.workspace_id as string | undefined;
  if (!holder) return;
  // Credentials that cannot be opened any more (the Workspace Key is gone) are deleted all the same.
  const creds = await whatsAppCredentials(holder).catch(() => null) ?? (await openHeld(holder));
  if (creds) await unsubscribe(creds);
  const { data } = await db().from("whatsapp_connections").delete().eq("workspace_id", holder).select("workspace_id");
  if (data?.length) await audit(actor, { kind: "whatsapp.disconnected", object: { type: "workspace", id: actor.workspaceId } });
}

/** The credentials of a row by its holder Workspace, used where that Workspace has not switched WhatsApp on itself. */
const openHeld = (holder: string): Promise<WhatsAppCredentials | null> => openCredentials(holder, holder).catch(() => null);

/** Ends a Workspace's WhatsApp for the core alone (a trial that ends): the app is unsubscribed at Meta where it still
 * lets Ziffr (best effort), then the connection, every link and every waiting code are deleted. */
export async function endWhatsAppConnection(workspaceId: string): Promise<void> {
  const org = await organisationOfWorkspace(workspaceId);
  if (org && !org.implicit) {
    // A hosted Organisation's connection is not this Workspace's to end: the Workspace stops using it, its links and codes
    // go, and the row moves to a Workspace that still uses it (or goes with the last one).
    const { data: me } = await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", workspaceId).maybeSingle();
    const results = await Promise.all([
      db().from("workspaces").update({ whatsapp_used_at: null }).eq("id", workspaceId),
      db().from("whatsapp_link_codes").delete().eq("workspace_id", workspaceId),
      db().from("whatsapp_links").delete().eq("workspace_id", workspaceId),
    ]);
    if (results.some((r) => r.error)) throw new Error("WhatsApp could not be disconnected.");
    if (!me) return;
    if (await moveToNextWorkspace(workspaceId, org.id)) return;
    const creds = await openHeld(workspaceId);
    if (creds) await unsubscribe(creds);
    const { error } = await db().from("whatsapp_connections").delete().eq("workspace_id", workspaceId);
    if (error) throw new Error("WhatsApp could not be disconnected.");
    return;
  }
  const creds = await whatsAppCredentials(workspaceId).catch(() => null);
  if (creds) await unsubscribe(creds);
  const results = await Promise.all(["whatsapp_link_codes", "whatsapp_links", "whatsapp_connections"].map((t) => db().from(t).delete().eq("workspace_id", workspaceId)));
  if (results.some((r) => r.error)) throw new Error("WhatsApp could not be disconnected.");
}

/** Hands the Organisation's connection, held by this Workspace's row, to another Workspace of it that uses WhatsApp, in one
 * database step. False when there is no such Workspace, or when the move cannot be made (the secrets will not re-seal under
 * the Organisation, say): the caller then ends the connection, so a deletion or an ended trial is never held up by a
 * connection that cannot be handed on. Only the error's name and message are logged, never a secret. */
async function moveToNextWorkspace(workspaceId: string, organisationId: string): Promise<boolean> {
  const { data: next } = await db().from("workspaces").select("id").eq("organisation_id", organisationId).neq("id", workspaceId).not("whatsapp_used_at", "is", null).limit(1);
  if (!next?.length) return false;
  try {
    await openHeld(workspaceId);
    const { data, error } = await db().rpc("move_whatsapp_connection", { p_from: workspaceId, p_to: next[0].id });
    if (error || data !== true) throw new Error("WhatsApp could not be handed to another Workspace.");
    return true;
  } catch (e) {
    console.error("WhatsApp: the connection could not be handed on, so it ends:", e instanceof Error ? `${e.name}: ${e.message}` : "unknown error");
    return false;
  }
}

/** Before a hosted Workspace goes: the Organisation's WhatsApp it holds moves to another Workspace that uses it. Returns the
 * credentials to end the connection with once the Workspace is really gone, or null when nothing is left to end. */
export async function handOverOrganisationWhatsApp(workspaceId: string): Promise<WhatsAppCredentials | null> {
  const org = await organisationOfWorkspace(workspaceId);
  if (!org || org.implicit) return null;
  const { data: me } = await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", workspaceId).maybeSingle();
  if (!me || (await moveToNextWorkspace(workspaceId, org.id))) return null;
  return openHeld(workspaceId);
}

/** After that Workspace is gone with no other to take the connection: Meta stops sending to Ziffr. Never throws. */
export async function endOrganisationWhatsAppAfter(creds: WhatsAppCredentials | null): Promise<void> {
  if (creds) await unsubscribe(creds).catch(() => console.error("WhatsApp: the webhook could not be removed at Meta"));
}

/** Switches the Organisation's WhatsApp on or off for the actor's Workspace, for an Owner or Admin of it (spec 0112, the
 * same rule as Slack's switch). Switching on needs a connection the Organisation holds. Where WhatsApp is held per
 * Workspace (the Installation's implicit Organisation) there is nothing to switch. */
export async function useWhatsAppHere(actor: Actor, on: boolean): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  const org = await organisationOfWorkspace(actor.workspaceId);
  if (!org || org.implicit) throw new Error("WhatsApp is connected for this Workspace on its own: use Connect or Disconnect.");
  if (on) {
    await assertMayLeave(actor.workspaceId, "whatsapp", { setup: true });
    const { data } = await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", org.id).limit(1);
    if (!data?.length) throw new Error("Your Organisation has not connected WhatsApp yet: ask an Organisation Admin.");
  }
  const { error } = await db().from("workspaces").update({ whatsapp_used_at: on ? new Date().toISOString() : null }).eq("id", actor.workspaceId);
  if (error) throw new Error("WhatsApp could not be switched. Try again in a moment.");
  await audit(actor, { kind: on ? "whatsapp.enabled" : "whatsapp.disabled", object: { type: "workspace", id: actor.workspaceId } });
  if (on) {
    // This Workspace's own templates go to Meta now; what Meta refuses shows on the checklist and never fails the switch.
    // The rows belong to the holding Workspace, so only an Organisation Admin's switch writes them (others: an Admin submits later).
    const creds = !actor.key && (await isOrganisationAdmin(actor.personId, org.id)) ? await whatsAppCredentials(actor.workspaceId).catch(() => null) : null;
    if (creds) await submitWhatsAppTemplates(creds).catch(() => undefined);
  }
}

/** Sets how many WhatsApp messages the Workspace may send a calendar month, for an Owner or Admin. Zero stops them. */
export async function setWhatsAppCap(actor: Actor, cap: number): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  // The cap is a property of the connection, which a hosted Organisation holds: only its Admin changes it.
  await mayConnect(actor);
  if (!Number.isInteger(cap) || cap < 0 || cap > 100_000) throw new Error("The cap is a whole number of messages from 0 to 100000 a month.");
  const holder = await whatsAppHolderOf(actor.workspaceId);
  if (!holder) throw new Error("WhatsApp is not connected.");
  const { data, error } = await db().from("whatsapp_connections").update({ monthly_cap: cap, changed_by: actor.personId, changed_at: new Date().toISOString() }).eq("workspace_id", holder).select("workspace_id");
  if (error) throw new Error("The cap could not be saved. Try again in a moment.");
  if (!data?.length) throw new Error("WhatsApp is not connected.");
  await audit(actor, { kind: "whatsapp.cap_changed", object: { type: "workspace", id: actor.workspaceId }, details: { cap } });
}

/** The connection's checklist for the Connections page: credentials, number, webhook, templates and last send, each done or
 * with what to fix. Never a secret. Everyone learns whether it is connected; only Owners and Admins learn the rest. */
export async function getWhatsAppStatus(actor: Actor): Promise<WhatsAppStatus> {
  const canManage = needsOwnerOrAdmin(actor);
  const available = actor.workspaceId !== DEMO_WORKSPACE_ID && (await readiness()).ok;
  const base: WhatsAppStatus = { available, canManage, connected: false, organisation: null, displayNumber: null, checklist: [], templates: null, monthlyCap: null, paste: null, costNotice: WHATSAPP_COST_NOTICE, pricingUrl: WHATSAPP_PRICING_URL };
  if (actor.workspaceId === DEMO_WORKSPACE_ID) return base;
  // A hosted Organisation's part: a Guest learns nothing of the Organisation; everyone else whether it holds a connection.
  const org = await organisationOfWorkspace(actor.workspaceId);
  let organisation: WhatsAppOrganisationRow | null = null;
  if (org && !org.implicit && actor.role !== "guest" && !actor.key) {
    const { data: row } = await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", org.id).limit(1);
    const { data: w } = await db().from("workspaces").select("whatsapp_used_at").eq("id", actor.workspaceId).maybeSingle();
    organisation = { name: org.name, held: Boolean(row?.length), usedHere: Boolean(w?.whatsapp_used_at), canConnect: !actor.viaKey && (await isOrganisationAdmin(actor.personId, org.id)), canSwitch: canManage };
  }
  const withOrg = { ...base, organisation };
  // In a hosted Organisation the address, the verify token and Meta's errors are the Organisation Admin's: a Workspace Admin
  // who is not one learns whether it works, not how it is wired.
  const hosted = Boolean(org && !org.implicit);
  const showWiring = !hosted || Boolean(organisation?.canConnect);
  const holder = await whatsAppHolderOf(actor.workspaceId);
  if (!holder) return withOrg;
  const { data } = await db().from("whatsapp_connections").select("display_number, webhook_key, verify_token, webhook_state, monthly_cap, status, last_error, last_sent_at, last_send_error").eq("workspace_id", holder).maybeSingle();
  if (!data) return withOrg;
  if (!canManage) return { ...withOrg, connected: true };
  const site = siteOf((await settingsInEffect()).ZIFFR_SITE_URL);
  const templates = await templatesView(actor.workspaceId, showWiring); // Meta's refusal text is wiring: only an Organisation Admin sees it in a hosted Organisation
  const attention = data.status === "needs_attention";
  const checklist: ChecklistItem[] = [
    { key: "credentials", label: "Meta accepts the app and the token", state: attention ? "todo" : "done", fix: attention ? (showWiring ? String(data.last_error ?? "Meta no longer accepts the token. Make a new one and connect again.") : "Meta no longer accepts the token. Ask an Organisation Admin to connect again.") : null },
    { key: "number", label: `Number ${data.display_number || "chosen"}`, state: "done", fix: null },
    data.webhook_state === "set"
      ? { key: "webhook", label: "Meta sends answers to Ziffr", state: "done", fix: null }
      : { key: "webhook", label: "Meta sends answers to Ziffr", state: "todo", fix: showWiring ? "Meta did not take the address. Paste the address and verify token below into the App Dashboard, under WhatsApp, Configuration." : "Meta did not take the address. Ask an Organisation Admin." },
    templates.item,
    data.last_send_error ? { key: "last_send", label: "Last message sent", state: "todo", fix: showWiring ? String(data.last_send_error) : "The last message could not be sent. Ask an Organisation Admin." }
      : data.last_sent_at ? { key: "last_send", label: "Last message sent", state: "done", fix: null } : { key: "last_send", label: "Last message sent", state: "waiting", fix: "Nothing sent yet." },
  ];
  return { ...withOrg, connected: true, displayNumber: data.display_number || null, checklist, templates: templates.view, monthlyCap: data.monthly_cap, paste: showWiring && data.webhook_state === "paste" && site ? { address: webhookAddress(site, data.webhook_key), verifyToken: data.verify_token } : null };
}

/** The credentials that serve the Workspace, with the secrets opened, for the core's WhatsApp code only; null when nothing
 * serves it (not connected, or a hosted Organisation's Workspace that has not switched it on) or they do not open (the key
 * is gone). `workspaceId` is the asking Workspace, `holderId` the one whose row holds them. */
export async function whatsAppCredentials(workspaceId: string): Promise<WhatsAppCredentials | null> {
  if (workspaceId === DEMO_WORKSPACE_ID) return null;
  const holder = await whatsAppHolderOf(workspaceId);
  return holder ? openCredentials(workspaceId, holder) : null;
}

/** Opens the row of `holder` for `workspaceId`. A secret sealed under the Organisation opens with the secrets key and the
 * Organisation as context; one still sealed with the holder's Workspace Key opens that way and, in a hosted Organisation,
 * is sealed again under the Organisation here, once, only if nobody changed it meanwhile (a failure leaves it as it is). */
export async function openCredentials(workspaceId: string, holder: string): Promise<WhatsAppCredentials | null> {
  const { data } = await db().from("whatsapp_connections").select("workspace_id, organisation_id, secrets_sealed_by, app_id, waba_id, phone_number_id, app_secret, token, webhook_key, verify_token").eq("workspace_id", holder).maybeSingle();
  if (!data) return null;
  let appSecret: string | null = null;
  let token: string | null = null;
  if (data.secrets_sealed_by === "organisation") {
    appSecret = openSecretRotating(String(data.app_secret), whatsappOrganisationContext(data.organisation_id, "app_secret"))?.plain ?? null;
    token = openSecretRotating(String(data.token), whatsappOrganisationContext(data.organisation_id, "token"))?.plain ?? null;
  } else {
    const [row] = await openRows("whatsapp_connections", holder, [data]);
    appSecret = row.app_secret ?? null;
    token = row.token ?? null;
    const { data: o } = await db().from("organisations").select("implicit").eq("id", data.organisation_id).maybeSingle();
    if (appSecret && token && o && !o.implicit && secretsKey()) {
      await db().from("whatsapp_connections").update({
        app_secret: sealSecret(appSecret, whatsappOrganisationContext(data.organisation_id, "app_secret")), token: sealSecret(token, whatsappOrganisationContext(data.organisation_id, "token")), secrets_sealed_by: "organisation",
      }).eq("workspace_id", holder).eq("secrets_sealed_by", "workspace").eq("app_secret", data.app_secret).eq("token", data.token);
    }
  }
  if (!appSecret || !token) return null;
  return { workspaceId, holderId: holder, appId: data.app_id, appSecret, token, wabaId: data.waba_id, phoneNumberId: data.phone_number_id, webhookKey: data.webhook_key, verifyToken: data.verify_token };
}

/** Takes the app off the account at Meta where it still can; a failure is ignored, Ziffr stops using it either way. */
async function unsubscribe(creds: WhatsAppCredentials): Promise<void> {
  try { await callGraph("DELETE", [creds.wabaId, "subscribed_apps"], { token: creds.token }); } catch { /* already gone, or Meta unreachable */ }
}

const asPlain = (e: unknown): Error => (e instanceof WhatsAppError ? new Error(e.plain) : e instanceof Error ? e : new Error("WhatsApp could not be reached."));
