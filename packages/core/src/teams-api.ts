// Microsoft's services for the Teams bot (spec 0076, ticket #1507; GLOSSARY: Connection). Every call Ziffr makes to
// Microsoft for Teams goes through here: the token of the bot's organisation, the Bot Connector's published signing
// keys and the messages the bot sends. The addresses are fixed in this file; none is ever taken from data. Only
// ZIFFR_TEAMS_API_URL, a server on this machine for tests (ignored in production), takes their place. The bot's App ID, secret and tenant ID
// are the ones in effect (spec 0025): Teams is offered exactly where they describe a bot and the site has a public https
// address.
// The secret and the tokens stay on the server: never in a page, an error or a log.
import { createHash } from "node:crypto";
import { privateMailHost } from "./mail-hosts";
import { settingsInEffect, type Settings } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { refuseWayOutInShowcaseOnly } from "./showcase-switch";

/** The one host the bot's messages go to: Microsoft Teams' Bot Connector. */
export const TEAMS_MESSAGES_HOST = "smba.trafficmanager.net";

/** What the bot asks its organisation's token for: calling the Bot Connector. */
export const TEAMS_SCOPE = "https://api.botframework.com/.default";

/** How long the signing keys are used before they are read again. */
export const TEAMS_KEYS_REFRESH_MS = 86_400_000;
/** The shortest time between two reads of the keys that a request naming an unknown key can cause. */
export const TEAMS_KEYS_UNKNOWN_MS = 3_600_000;
/** The shortest time between two attempts to read the keys, when reading them fails. */
export const TEAMS_KEYS_RETRY_MS = 60_000;

/** The bot of this Installation: its App ID, client secret and the ID of the organisation it belongs to. */
export type TeamsApp = { appId: string; secret: string; tenantId: string };

/** A call to Microsoft that did not work: a short code, and for a 429 the seconds Microsoft asks to wait. */
export class TeamsError extends Error {
  constructor(readonly code: string, readonly retryAfter: number | null = null, readonly status: number | null = null) {
    super(`Teams: ${code}`);
    this.name = "TeamsError";
  }
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a text is an App ID or tenant ID as Microsoft shows them. */
export const teamsId = (text: string): boolean => GUID.test(text);

/** The local test server that stands in for Microsoft (ZIFFR_TEAMS_API_URL), or null. Only an address on this machine
 * is taken, and never in production, where anything else listening there would be handed the bot's secret. */
export function teamsApiOverride(env: Settings = process.env): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const set = (env.ZIFFR_TEAMS_API_URL ?? "").trim().replace(/\/+$/, "");
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?(\/[a-z0-9_-]+)*$/i.test(set) ? set : null;
}

/** Whether ZIFFR_SITE_URL is an https address others can reach: Microsoft sends the bot's activities there. */
function publicSite(url: string | undefined): boolean {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" && !u.username && !u.password && !privateMailHost(u.hostname);
  } catch {
    return false;
  }
}

/** The bot these settings describe, or null when Teams is off: a valid App ID, secret and tenant
 * ID, and a public https ZIFFR_SITE_URL, all of them. Pass the settings in effect. */
export function teamsApp(env: Settings): TeamsApp | null {
  const appId = (env.ZIFFR_TEAMS_APP_ID ?? "").trim();
  const tenantId = (env.ZIFFR_TEAMS_TENANT_ID ?? "").trim();
  const secret = (env.ZIFFR_TEAMS_APP_SECRET ?? "").trim();
  if (!GUID.test(appId) || !GUID.test(tenantId) || secret.length < 8 || !publicSite(env.ZIFFR_SITE_URL)) return null;
  return { appId: appId.toLowerCase(), secret, tenantId: tenantId.toLowerCase() };
}

/** A link that opens the private chat with the app in Teams, with a message typed for the person to send. It goes to
 * Microsoft with the message in its address, which may then carry a one-time code: the same code the message itself
 * would take to Microsoft. */
export const teamsChatLink = (app: Pick<TeamsApp, "appId">, message: string): string =>
  `https://teams.microsoft.com/l/chat/0/0?users=28:${encodeURIComponent(app.appId)}&message=${encodeURIComponent(message)}`;

/** The bot in effect now; null when Teams is off. */
export const teamsAppNow = async (): Promise<TeamsApp | null> => teamsApp(await settingsInEffect());

/** Whether this Ziffr talks to Microsoft Teams now, by the settings in effect. */
export const teamsOn = async (): Promise<boolean> => (await teamsAppNow()) !== null;

/** Whether a Workspace's people are shown Teams and may newly choose it: where there is a bot, and always in the demo,
 * which shows it as an example and sends nothing. */
export const teamsOffered = async (workspaceId: string): Promise<boolean> => workspaceId === DEMO_WORKSPACE_ID || teamsOn();

/** Sources or ways as people may be shown them and as defaults are built: without Teams where `teams` (teamsOffered)
 * says it is not offered. What is stored is not changed. */
export const offeredWays = <T extends string>(ways: readonly T[], teams: boolean): T[] => ways.filter((w) => w !== "teams" || teams);

/** One request to Microsoft: never redirected, at most ten seconds, a JSON object back. */
async function ask(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  refuseWayOutInShowcaseOnly();
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new TeamsError("request_failed");
  }
  if (res.status === 429) {
    const wait = Number(res.headers.get("retry-after"));
    throw new TeamsError("ratelimited", Number.isFinite(wait) && wait > 0 ? Math.min(wait, 3600) : 60);
  }
  const json: unknown = await res.json().catch(() => null);
  const object = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  if (!res.ok) {
    // Only the error's code is kept: Microsoft's descriptions name organisations and apps.
    const error = object?.error;
    const code = typeof error === "string" ? error : (error as { code?: unknown } | undefined)?.code;
    throw new TeamsError(typeof code === "string" && /^[A-Za-z0-9_]{1,60}$/.test(code) ? code : `http_${res.status}`, null, res.status);
  }
  // The Bot Connector answers some calls with an empty body.
  return object ?? {};
}

let kept: { of: string; token: string; until: number } | null = null;

/** Forgets the token kept in memory (tests). */
export function forgetTeamsToken(): void {
  kept = null;
}

/** The bot's token for the Bot Connector, from its own organisation, kept in memory until shortly before it expires. */
export async function teamsToken(app: TeamsApp, now = Date.now(), env: Settings = process.env): Promise<string> {
  if (!GUID.test(app.tenantId)) throw new TeamsError("bad_tenant");
  const url = `${teamsApiOverride(env) ?? "https://login.microsoftonline.com"}/${app.tenantId}/oauth2/v2.0/token`;
  // A changed secret or app asks again at once.
  const of = createHash("sha256").update(JSON.stringify([url, app.appId, app.secret])).digest("hex");
  if (kept && kept.of === of && now < kept.until) return kept.token;
  const json = await ask(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: app.appId, client_secret: app.secret, scope: TEAMS_SCOPE }),
  });
  const token = json.access_token;
  if (typeof token !== "string" || !token) throw new TeamsError("no_token");
  const seconds = Number(json.expires_in);
  // Five minutes early, so a token never runs out on the way.
  if (Number.isFinite(seconds) && seconds > 300) kept = { of, token, until: now + (Math.min(seconds, 86_400) - 300) * 1000 };
  return token;
}

/** A Bot Connector service address as Microsoft writes it, such as https://smba.trafficmanager.net/emea/…/ . */
const SERVICE = /^https:\/\/smba\.trafficmanager\.net((?:\/[A-Za-z0-9_-]+)*)\/?$/;

/** An id as one segment of a path; null for one that is empty, too long or would walk the path. */
const segment = (id: string) => (id && id.length <= 500 && id !== "." && id !== ".." ? encodeURIComponent(id) : null);

/** Where an activity to a conversation is posted: always on the Bot Connector's host (or the local test server),
 * whatever the service address says; null for any other service address or an id that is not one. */
export function teamsActivitiesUrl(to: { serviceUrl: string; conversationId: string; replyToId?: string }, env: Settings = process.env): string | null {
  const service = to.serviceUrl.length <= 300 ? SERVICE.exec(to.serviceUrl) : null;
  const conversation = segment(to.conversationId);
  const reply = to.replyToId === undefined ? "" : segment(to.replyToId);
  if (!service || !conversation || reply === null) return null;
  const base = teamsApiOverride(env) ?? `https://${TEAMS_MESSAGES_HOST}`;
  return `${base}${service[1]}/v3/conversations/${conversation}/activities${reply ? `/${reply}` : ""}`;
}

/** Posts one activity to a conversation, as an answer when `replyToId` is given. Answers the new activity's id.
 * Throws a TeamsError, also before anything is sent when the address is not the Bot Connector's. */
export async function sendTeamsActivity(app: TeamsApp, to: { serviceUrl: string; conversationId: string; replyToId?: string }, activity: Record<string, unknown>, env: Settings = process.env): Promise<{ id: string | null }> {
  const url = teamsActivitiesUrl(to, env);
  if (!url) throw new TeamsError("bad_address");
  const token = await teamsToken(app, Date.now(), env);
  const json = await ask(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(activity) });
  return { id: typeof json.id === "string" ? json.id : null };
}

/** Replaces one activity the bot sent. Throws a TeamsError, also before anything is sent when the address is not the
 * Bot Connector's. */
export async function updateTeamsActivity(app: TeamsApp, of: { serviceUrl: string; conversationId: string; activityId: string }, activity: Record<string, unknown>, env: Settings = process.env): Promise<void> {
  const url = of.activityId ? teamsActivitiesUrl({ serviceUrl: of.serviceUrl, conversationId: of.conversationId, replyToId: of.activityId }, env) : null;
  if (!url) throw new TeamsError("bad_address");
  const token = await teamsToken(app, Date.now(), env);
  await ask(url, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ ...activity, id: of.activityId }) });
}

/** Where Microsoft is asked about one member of a conversation: on the same fixed host as messages; null for any
 * other service address or an id that is not one. */
export function teamsMemberUrl(of: { serviceUrl: string; conversationId: string; userId: string }, env: Settings = process.env): string | null {
  const activities = teamsActivitiesUrl(of, env);
  const user = segment(of.userId);
  return activities && user ? activities.replace(/activities$/, `members/${user}`) : null;
}

/** A person of a conversation as Microsoft names them: their Teams id, organisation, display name and the addresses
 * that say who they are (teamsAddresses). */
export type TeamsMember = { userId: string; tenantId: string; name: string; addresses: string[] };

/** The addresses of an account that count as the person's, in lower case: the sign-in name (`userPrincipalName`), and
 * the email address only when it is on the sign-in name's domain. Security: Teams' `email` is Entra's `mail`, which an
 * organisation's administrators can set to any address, proven or not; a sign-in name is on a domain the organisation
 * proved to Microsoft. Without a sign-in name, nothing counts. */
export function teamsAddresses(email: unknown, userPrincipalName: unknown): string[] {
  const read = (a: unknown) => (typeof a === "string" && a.includes("@") && a.length <= 320 ? a.trim().toLowerCase() : null);
  const domain = (a: string) => a.slice(a.lastIndexOf("@") + 1);
  const signIn = read(userPrincipalName);
  if (!signIn) return [];
  const mail = read(email);
  return mail && domain(mail) === domain(signIn) ? [mail, signIn] : [signIn];
}

/** Asks Microsoft who a member of a conversation is. Null when Microsoft says there is no such member (or no such
 * conversation for this bot), or its answer names no person and organisation. Throws a TeamsError when it could not
 * be asked. */
export async function teamsMember(app: TeamsApp, of: { serviceUrl: string; conversationId: string; userId: string }, env: Settings = process.env): Promise<TeamsMember | null> {
  const url = teamsMemberUrl(of, env);
  if (!url) return null;
  const token = await teamsToken(app, Date.now(), env);
  let json: Record<string, unknown>;
  try {
    json = await ask(url, { headers: { authorization: `Bearer ${token}` } });
  } catch (e) {
    if (e instanceof TeamsError && (e.status === 400 || e.status === 403 || e.status === 404)) return null;
    throw e;
  }
  const { id, tenantId, name, email, userPrincipalName } = json;
  if (typeof id !== "string" || !id || id.length > 200 || typeof tenantId !== "string" || !GUID.test(tenantId)) return null;
  return { userId: id, tenantId: tenantId.toLowerCase(), name: typeof name === "string" ? name.slice(0, 200) : "", addresses: teamsAddresses(email, userPrincipalName) };
}

/** Whether Microsoft says an account is not in a conversation, or the bot is not: only an answer of 403 or 404 says
 * so. Any other answer, and an address Ziffr does not ask at, says nothing of the kind. Throws a TeamsError when it
 * could not be asked. */
export async function teamsMemberGone(app: TeamsApp, of: { serviceUrl: string; conversationId: string; userId: string }, env: Settings = process.env): Promise<boolean> {
  const url = teamsMemberUrl(of, env);
  if (!url) return false;
  const token = await teamsToken(app, Date.now(), env);
  try {
    await ask(url, { headers: { authorization: `Bearer ${token}` } });
    return false;
  } catch (e) {
    if (e instanceof TeamsError && (e.status === 403 || e.status === 404)) return true;
    if (e instanceof TeamsError && e.status === 400) return false;
    throw e;
  }
}

/** One of the Bot Connector's signing keys: an RSA public key and the channels it may sign for. */
export type TeamsKey = { n: string; e: string; endorsements: string[] };

let keys: { from: string; at: number; byId: Map<string, TeamsKey> } | null = null;
let tried: { from: string; at: number } | null = null;
let loading: Promise<void> | null = null;

/** Forgets the signing keys kept in memory (tests). */
export function forgetTeamsKeys(): void {
  keys = null;
  tried = null;
  loading = null;
}

/** Reads the OpenID configuration and the keys it names, which must be on the same host as the configuration. */
async function loadKeys(from: string, now: number): Promise<void> {
  const config = await ask(from);
  let jwks: URL;
  try {
    jwks = new URL(String(config.jwks_uri));
  } catch {
    throw new TeamsError("bad_keys_address");
  }
  if (jwks.origin !== new URL(from).origin || jwks.username || jwks.password) throw new TeamsError("bad_keys_address");
  const answer = await ask(jwks.href);
  const byId = new Map<string, TeamsKey>();
  for (const k of Array.isArray(answer.keys) ? (answer.keys as Record<string, unknown>[]).slice(0, 200) : []) {
    if (!k || k.kty !== "RSA" || typeof k.kid !== "string" || typeof k.n !== "string" || typeof k.e !== "string") continue;
    byId.set(k.kid, { n: k.n, e: k.e, endorsements: Array.isArray(k.endorsements) ? k.endorsements.filter((x): x is string => typeof x === "string") : [] });
  }
  if (!byId.size) throw new TeamsError("no_keys");
  keys = { from, at: now, byId };
}

/** The Bot Connector's key with this id, or null. The keys are read again once a day. A request naming a key that is
 * not among them causes a new read at most once an hour, and a failed read is not repeated within a minute, so a
 * caller cannot make Ziffr fetch at will. Keys older than two days are not used. */
export async function teamsSigningKey(kid: string, now = Date.now(), env: Settings = process.env): Promise<TeamsKey | null> {
  const from = `${teamsApiOverride(env) ?? "https://login.botframework.com"}/v1/.well-known/openidconfiguration`;
  if (keys && keys.from !== from) keys = null;
  const age = keys ? now - keys.at : Infinity;
  const due = age >= TEAMS_KEYS_REFRESH_MS || (keys?.byId.has(kid) === false && age >= TEAMS_KEYS_UNKNOWN_MS);
  if (due && !(tried && tried.from === from && now - tried.at < TEAMS_KEYS_RETRY_MS)) {
    tried = { from, at: now };
    loading = loadKeys(from, now)
      .catch((e: unknown) => console.error(`Teams: the signing keys could not be read (${e instanceof TeamsError ? e.code : "error"})`))
      .finally(() => { loading = null; });
  }
  // Requests that arrive while the keys are being read wait for the same read.
  if (due && loading) await loading;
  if (!keys || now - keys.at >= 2 * TEAMS_KEYS_REFRESH_MS) return null;
  return keys.byId.get(kid) ?? null;
}
