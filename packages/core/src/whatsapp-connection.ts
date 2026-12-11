// Connecting WhatsApp (spec 0075, ticket 2; GLOSSARY: Connector, Workspace, Workspace Role). Each Workspace brings its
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
import { secretsKey } from "./secrets";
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

/** One line of the checklist on the Connectors page. */
export type ChecklistItem = { key: "credentials" | "number" | "webhook" | "templates" | "last_send"; label: string; state: "done" | "todo" | "waiting"; fix: string | null };

/** The connection as a page may show it, never its secrets. A Member or Guest learns only whether it is connected. */
export type WhatsAppStatus = {
  /** Whether a real connection can be made here: preview switched on, the site address public and the secrets key set. */
  available: boolean;
  canManage: boolean;
  connected: boolean;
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
export type WhatsAppCredentials = { workspaceId: string; appId: string; appSecret: string; token: string; wabaId: string; phoneNumberId: string; webhookKey: string; verifyToken: string };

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
  mayManage(actor);
  // A Practice Workspace (spec 0063) connects no outside account.
  await assertMayLeave(actor.workspaceId, "whatsapp");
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

  // One Workspace per app and per number on an Installation: an app has one webhook, and a message must name one Workspace.
  const [{ data: appTaken }, { data: numberTaken }] = await Promise.all([
    db().from("whatsapp_connections").select("workspace_id").eq("app_id", appId).neq("workspace_id", actor.workspaceId).limit(1),
    db().from("whatsapp_connections").select("workspace_id").eq("phone_number_id", number.id).neq("workspace_id", actor.workspaceId).limit(1),
  ]);
  if (appTaken?.length) throw new Error("That app is already connected to another Workspace here. An app can serve one Workspace.");
  if (numberTaken?.length) throw new Error("That number is already connected to another Workspace here. A number can serve one Workspace.");

  // 4. A number not registered with Cloud API yet is registered with the PIN the person sets.
  if (number.status !== "CONNECTED") {
    if (!pin) return { result: "needs", needs: "pin", say: "This number is not registered for messaging yet. Set a six-digit PIN to register it. Keep it: Meta asks for it if the number is ever registered again." };
    try { await callGraph("POST", [number.id, "register"], { token, body: { messaging_product: "whatsapp", pin } }); } catch (e) { throw asPlain(e); }
  }

  // 5. Subscribe the app to the account and point the account's webhook at Ziffr (a webhook override: the app's own is untouched).
  const webhookKey = randomBytes(32).toString("base64url");
  const verifyToken = randomBytes(32).toString("base64url");
  const before = await whatsAppCredentials(actor.workspaceId).catch(() => null);
  let webhookState: "set" | "paste" = "set";
  try {
    await callGraph("POST", [wabaId, "subscribed_apps"], { token, body: { override_callback_uri: webhookAddress(ready.site, webhookKey), verify_token: verifyToken } });
  } catch (e) {
    // A refused token ends here; anything else leaves the person to paste the address into the App Dashboard.
    if (e instanceof WhatsAppError && (e.code === 190 || e.status === 401)) throw asPlain(e);
    webhookState = "paste";
  }

  const sealed = await sealRow("whatsapp_connections", actor.workspaceId, {
    workspace_id: actor.workspaceId, app_id: appId, waba_id: wabaId, phone_number_id: number.id, display_number: number.display,
    app_secret: appSecret, token, webhook_key: webhookKey, verify_token: verifyToken, webhook_state: webhookState,
    status: "connected", last_error: null, last_checked_at: new Date().toISOString(), changed_by: actor.personId, changed_at: new Date().toISOString(),
  });
  const { error } = await db().from("whatsapp_connections").upsert(sealed, { onConflict: "workspace_id" });
  if (error?.code === "23505") throw new Error("That app or number is already connected to another Workspace here.");
  if (error) throw new Error("WhatsApp could not be connected. Try again in a moment.");
  // People's links belong to the number they wrote to: another number (or account) now means they must link again, and
  // no code, confirmation or window of the old one counts. The same number again keeps them (a reconnection).
  const relink = await dropLinksOfOtherNumbers(actor.workspaceId, number.id);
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
async function dropLinksOfOtherNumbers(workspaceId: string, phoneNumberId: string): Promise<boolean> {
  const other = `phone_number_id.is.null,phone_number_id.neq.${phoneNumberId}`; // phoneNumberId is digits only (checked above)
  const { data } = await db().from("whatsapp_links").delete().eq("workspace_id", workspaceId).or(other).select("id");
  if (data?.length) await db().from("whatsapp_link_codes").delete().eq("workspace_id", workspaceId);
  return !!data?.length;
}

/** Disconnects WhatsApp for an Owner or Admin: the sealed credentials are deleted and the app is unsubscribed from the
 * account where Meta still lets Ziffr (a failure is ignored). People's links are kept for a reconnection of the same number. */
export async function disconnectWhatsApp(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  // Credentials that cannot be opened any more (the Workspace Key is gone) are deleted all the same.
  const creds = await whatsAppCredentials(actor.workspaceId).catch(() => null);
  if (creds) await unsubscribe(creds);
  const { data } = await db().from("whatsapp_connections").delete().eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (data?.length) await audit(actor, { kind: "whatsapp.disconnected", object: { type: "workspace", id: actor.workspaceId } });
}

/** Ends a Workspace's WhatsApp for the core alone (a trial that ends): the app is unsubscribed at Meta where it still
 * lets Ziffr (best effort), then the connection, every link and every waiting code are deleted. */
export async function endWhatsAppConnection(workspaceId: string): Promise<void> {
  const creds = await whatsAppCredentials(workspaceId).catch(() => null);
  if (creds) await unsubscribe(creds);
  const results = await Promise.all(["whatsapp_link_codes", "whatsapp_links", "whatsapp_connections"].map((t) => db().from(t).delete().eq("workspace_id", workspaceId)));
  if (results.some((r) => r.error)) throw new Error("WhatsApp could not be disconnected.");
}

/** Sets how many WhatsApp messages the Workspace may send a calendar month, for an Owner or Admin. Zero stops them. */
export async function setWhatsAppCap(actor: Actor, cap: number): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  if (!Number.isInteger(cap) || cap < 0 || cap > 100_000) throw new Error("The cap is a whole number of messages from 0 to 100000 a month.");
  const { data, error } = await db().from("whatsapp_connections").update({ monthly_cap: cap, changed_by: actor.personId, changed_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (error) throw new Error("The cap could not be saved. Try again in a moment.");
  if (!data?.length) throw new Error("WhatsApp is not connected.");
  await audit(actor, { kind: "whatsapp.cap_changed", object: { type: "workspace", id: actor.workspaceId }, details: { cap } });
}

/** The connection's checklist for the Connectors page: credentials, number, webhook, templates and last send, each done or
 * with what to fix. Never a secret. Everyone learns whether it is connected; only Owners and Admins learn the rest. */
export async function getWhatsAppStatus(actor: Actor): Promise<WhatsAppStatus> {
  const canManage = needsOwnerOrAdmin(actor);
  const available = actor.workspaceId !== DEMO_WORKSPACE_ID && (await readiness()).ok;
  const base: WhatsAppStatus = { available, canManage, connected: false, displayNumber: null, checklist: [], templates: null, monthlyCap: null, paste: null, costNotice: WHATSAPP_COST_NOTICE, pricingUrl: WHATSAPP_PRICING_URL };
  if (actor.workspaceId === DEMO_WORKSPACE_ID) return base;
  const { data } = await db().from("whatsapp_connections").select("display_number, webhook_key, verify_token, webhook_state, monthly_cap, status, last_error, last_sent_at, last_send_error").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data) return base;
  if (!canManage) return { ...base, connected: true };
  const site = siteOf((await settingsInEffect()).ZIFFR_SITE_URL);
  const templates = await templatesView(actor.workspaceId);
  const attention = data.status === "needs_attention";
  const checklist: ChecklistItem[] = [
    { key: "credentials", label: "Meta accepts the app and the token", state: attention ? "todo" : "done", fix: attention ? String(data.last_error ?? "Meta no longer accepts the token. Make a new one and connect again.") : null },
    { key: "number", label: `Number ${data.display_number || "chosen"}`, state: "done", fix: null },
    data.webhook_state === "set"
      ? { key: "webhook", label: "Meta sends answers to Ziffr", state: "done", fix: null }
      : { key: "webhook", label: "Meta sends answers to Ziffr", state: "todo", fix: "Meta did not take the address. Paste the address and verify token below into the App Dashboard, under WhatsApp, Configuration." },
    templates.item,
    data.last_send_error ? { key: "last_send", label: "Last message sent", state: "todo", fix: String(data.last_send_error) }
      : data.last_sent_at ? { key: "last_send", label: "Last message sent", state: "done", fix: null } : { key: "last_send", label: "Last message sent", state: "waiting", fix: "Nothing sent yet." },
  ];
  return { ...base, connected: true, displayNumber: data.display_number || null, checklist, templates: templates.view, monthlyCap: data.monthly_cap, paste: data.webhook_state === "paste" && site ? { address: webhookAddress(site, data.webhook_key), verifyToken: data.verify_token } : null };
}

/** The Workspace's credentials with the secrets opened, for the core's WhatsApp code only; null when nothing is connected
 * or they do not open (the Workspace Key is gone). */
export async function whatsAppCredentials(workspaceId: string): Promise<WhatsAppCredentials | null> {
  if (workspaceId === DEMO_WORKSPACE_ID) return null;
  const { data } = await db().from("whatsapp_connections").select("workspace_id, app_id, waba_id, phone_number_id, app_secret, token, webhook_key, verify_token").eq("workspace_id", workspaceId).maybeSingle();
  if (!data) return null;
  const [row] = await openRows("whatsapp_connections", workspaceId, [data]);
  if (!row.app_secret || !row.token) return null;
  return { workspaceId, appId: row.app_id, appSecret: row.app_secret, token: row.token, wabaId: row.waba_id, phoneNumberId: row.phone_number_id, webhookKey: row.webhook_key, verifyToken: row.verify_token };
}

/** Takes the app off the account at Meta where it still can; a failure is ignored, Ziffr stops using it either way. */
async function unsubscribe(creds: WhatsAppCredentials): Promise<void> {
  try { await callGraph("DELETE", [creds.wabaId, "subscribed_apps"], { token: creds.token }); } catch { /* already gone, or Meta unreachable */ }
}

const asPlain = (e: unknown): Error => (e instanceof WhatsAppError ? new Error(e.plain) : e instanceof Error ? e : new Error("WhatsApp could not be reached."));
