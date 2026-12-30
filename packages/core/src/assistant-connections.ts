// Assistants connected by OAuth 2.1 (spec 0023, ADR 0011, GLOSSARY: Access Key, MCP Server): Ziffr as its own
// authorization server for the remote MCP Server. An assistant registers (RFC 7591), a signed-in person approves it
// on the consent screen, which makes an Access Key of the kind `assistant` and a one-time code, and the assistant
// trades the code for an access token (an hour) and a refresh token (until the key ends) with PKCE S256. Every rule
// that limits an Access Key holds for the connection because it is one: actorOfKey decides for both.
//
// Everything here comes from programs on the internet: each field is checked for type, size and shape, codes and
// tokens are 256 random bits stored only as SHA-256 hashes, redirect addresses match exactly (loopback ports aside,
// RFC 8252), a code works once for ten minutes, and a refresh token or code presented twice ends the connection.
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { firstConnectionNow, hasNoWorkspace, type FirstConnection } from "./assistant-first-workspace";
import { refuseNewWorkspaceInDemoOnly } from "./demo-only";
import { refuseNewWorkspaceInShowcaseOnly } from "./showcase-switch";
import { personBlocked, personBlockedIn } from "./user-block";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { NEW_WORKSPACE_SCOPES, ASSISTANT_SCOPES, Forbidden, KEY_ONLY_SCOPES, type Actor, type KeyActor, type Scope } from "./actor";
import { actorOfKey, assertKeysAllowed, checkKeyRequest, hash, KEY_ROW, revokeAccessKey } from "./access-keys";
import { DEMO_WORKSPACE_ID } from "./team";
import { audit, recordAudit } from "./audit-log";
import { trialLimitMessage } from "./trials";
import { sendingLimit } from "./sending-limit";
import { CONNECTION_CALL_FACTOR } from "./access-log";
import { endFeedProposals } from "./feed-proposal-end";

/** How long an access token works, in seconds. */
export const ACCESS_TOKEN_SECONDS = 3600;
/** How long a used refresh token is remembered, in days, so that presenting it again ends the connection. */
export const REUSE_WINDOW_DAYS = 7;
/** The end date a connection gets unless the person picks another, in days. */
export const DEFAULT_CONNECTION_DAYS = 90;
/** Registrations per network address in an hour, and for the Installation as a whole. */
export const REGISTRATIONS_PER_NETWORK = 10;
export /**
 *
 */
const REGISTRATIONS_PER_HOUR = 300;
/** Consent screens per network address in an hour, and for the Installation as a whole. */
export const AUTHORIZATIONS_PER_NETWORK = 60;
export /**
 *
 */
const AUTHORIZATIONS_PER_HOUR = 2000;

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A refusal in OAuth's words (RFC 6749, 5.2; RFC 7591, 3.2.2): `error` is the code a client acts on. */
export class OAuthError extends Error {
  constructor(readonly error: string, message: string, readonly status = 400) { super(message); }
}

/** The address of this Installation (ZIFFR_SITE_URL), which is the issuer. */
export const issuer = () => String(process.env.ZIFFR_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
/** The remote MCP Server's address, the only resource its tokens are for (RFC 8707). */
export const mcpResource = () => `${issuer()}/mcp`;

const secret = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`;
const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
const networkKey = (network: string | null) => (network ? createHash("sha256").update(`ziffr-oauth:${network.trim().toLowerCase().slice(0, 64)}`).digest("hex") : null);

/** Why a redirect address cannot be registered, or null: https, or http on the person's own computer; no fragment,
 * no user or password, at most 500 characters. */
export function redirectUriProblem(uri: unknown): string | null {
  if (typeof uri !== "string" || !uri || uri.length > 500) return "A redirect address has at most 500 characters.";
  let url: URL;
  try { url = new URL(uri); } catch { return "A redirect address must be a full address."; }
  if (uri.includes("#") || url.username || url.password) return "A redirect address has no fragment and no user or password.";
  if (url.protocol === "https:" && url.hostname) return null;
  if (url.protocol === "http:" && LOOPBACK.has(url.hostname)) return null;
  return "A redirect address must use https, or http on localhost.";
}

/** Whether an address given in a request is one the client registered: exactly, or for http on the person's own
 * computer, the same but for the port, which such programs pick when they start (RFC 8252, 7.3). */
export function redirectMatches(registered: string, given: string): boolean {
  if (registered === given) return true;
  try {
    const a = new URL(registered), b = new URL(given);
    return a.protocol === "http:" && b.protocol === "http:" && LOOPBACK.has(a.hostname) && a.hostname === b.hostname
      && a.pathname === b.pathname && a.search === b.search && !given.includes("#") && !b.username && !b.password;
  } catch {
    return false;
  }
}

/** The scopes a space-separated `scope` asks for that Ziffr knows; others (such as offline_access) are ignored. */
export function requestedScopes(scope: unknown): Scope[] {
  const words = typeof scope === "string" && scope.length <= 1000 ? scope.split(/\s+/) : [];
  // Never "values:approve": approving is a person's check, not an assistant's (ticket #427).
  return ASSISTANT_SCOPES.filter((s) => words.includes(s));
}

/** Whether a `resource` names this Installation's /mcp (RFC 8707): absent, or the same address, letter case of
 * scheme and host and a trailing slash aside. */
export function resourceMatches(resource: unknown): boolean {
  if (resource === undefined || resource === null || resource === "") return true;
  if (typeof resource !== "string" || resource.length > 500) return false;
  try {
    const a = new URL(resource), b = new URL(mcpResource());
    return !resource.includes("#") && a.origin === b.origin && a.pathname.replace(/\/+$/, "") === b.pathname && !a.search;
  } catch {
    return false;
  }
}

/** Counts a registration or a consent screen against the limits for its network address and the Installation;
 * false when over. Then tidies registrations nobody used, which may fail without stopping anything. */
export async function claimOAuthRequest(kind: "register" | "authorize", network: string | null): Promise<boolean> {
  const [perNetwork, total] = kind === "register" ? [REGISTRATIONS_PER_NETWORK, REGISTRATIONS_PER_HOUR] : [AUTHORIZATIONS_PER_NETWORK, AUTHORIZATIONS_PER_HOUR];
  const { data, error } = await db().rpc("claim_oauth_request", { p_kind: kind, p_network_key: networkKey(network), p_per_network: perNetwork, p_total: total });
  // A database that does not answer admits nothing: failing open would turn the limit off when it is needed.
  if (error) throw new OAuthError("temporarily_unavailable", "Try again in a minute.", 503);
  if (kind === "register") await db().rpc("forget_unused_oauth_clients").then(() => {}, () => {});
  return data === true;
}

/** A registered client as the consent screen and the registration answer show it. */
export type OAuthClient = { id: string; name: string; redirectUris: string[] };

/** Registers a client (RFC 7591) from its untrusted metadata. Public clients only: whatever authentication method
 * it asks for, it gets `none` and no secret, and must prove itself with PKCE. Limited per network address. */
export async function registerClient(meta: unknown, network: string | null): Promise<OAuthClient & { issuedAt: number }> {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) throw new OAuthError("invalid_client_metadata", "Send the client's metadata as a JSON object.");
  const m = meta as Record<string, unknown>;
  const uris = m.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 5) throw new OAuthError("invalid_redirect_uri", "Send one to five redirect_uris.");
  for (const u of uris) {
    const problem = redirectUriProblem(u);
    if (problem) throw new OAuthError("invalid_redirect_uri", problem);
  }
  if (m.grant_types !== undefined && (!Array.isArray(m.grant_types) || !m.grant_types.includes("authorization_code") || !m.grant_types.every((g) => g === "authorization_code" || g === "refresh_token"))) throw new OAuthError("invalid_client_metadata", "Only the grant types authorization_code and refresh_token are offered.");
  if (m.response_types !== undefined && (!Array.isArray(m.response_types) || !m.response_types.every((t) => t === "code"))) throw new OAuthError("invalid_client_metadata", "Only the response type code is offered.");
  // Shown on the consent screen as what the program says it is: printable characters only, one line.
  const raw = text(m.client_name, 1000) ?? "";
   
  const name = raw.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) || "An unnamed assistant";
  if (!(await claimOAuthRequest("register", network))) throw new OAuthError("slow_down", "Too many registrations from here; try again in an hour.", 429);
  const id = `zc_${randomBytes(16).toString("base64url")}`;
  const redirectUris = [...new Set(uris as string[])];
  const { data, error } = await db().from("oauth_clients").insert({ id, name, redirect_uris: redirectUris }).select("created_at").single();
  if (error || !data) throw new OAuthError("server_error", "The client could not be registered.", 500);
  return { id, name, redirectUris, issuedAt: Math.floor(new Date(data.created_at).getTime() / 1000) };
}

/** An authorization request (RFC 6749, 4.1.1) after checking: what the consent screen shows and approves. */
export type AuthorizationRequest = {
  client: OAuthClient; redirectUri: string; state: string | null; codeChallenge: string; scopes: Scope[]; resource: string | null;
};

/** Checks an authorization request's parameters. A wrong client or redirect address is never redirected to
 * (`redirect: false`): only a request from a known client to its own address may be sent back with an error. */
export async function checkAuthorizationRequest(params: Record<string, unknown>): Promise<AuthorizationRequest> {
  const clientId = text(params.client_id, 40);
  const fail = (error: string, message: string, redirect: boolean) => Object.assign(new OAuthError(error, message), { redirect });
  if (!clientId || !/^zc_[A-Za-z0-9_-]{22}$/.test(clientId)) throw fail("invalid_client", "This assistant is not registered with Ziffr. Connect it again from the start.", false);
  const { data: c } = await db().from("oauth_clients").select("id, name, redirect_uris").eq("id", clientId).maybeSingle();
  if (!c) throw fail("invalid_client", "This assistant is not registered with Ziffr. Connect it again from the start.", false);
  const redirectUri = text(params.redirect_uri, 500);
  if (!redirectUri || !(c.redirect_uris as string[]).some((r) => redirectMatches(r, redirectUri))) throw fail("invalid_request", "The address to return to is not one this assistant registered.", false);
  const state = params.state === undefined ? null : text(params.state, 500);
  if (params.state !== undefined && state === null) throw fail("invalid_request", "The state is too long.", false);
  if (params.response_type !== "code") throw fail("unsupported_response_type", "Only response_type=code is offered.", true);
  if (params.code_challenge_method !== "S256") throw fail("invalid_request", "PKCE with code_challenge_method=S256 is required.", true);
  const codeChallenge = text(params.code_challenge, 43);
  if (!codeChallenge || !TOKEN.test(codeChallenge)) throw fail("invalid_request", "The code_challenge must be a base64url SHA-256 (43 characters).", true);
  if (!resourceMatches(params.resource)) throw fail("invalid_target", "Tokens from Ziffr are only for its own /mcp.", true);
  return {
    client: { id: c.id, name: c.name, redirectUris: c.redirect_uris }, redirectUri, state, codeChallenge,
    scopes: requestedScopes(params.scope), resource: params.resource ? mcpResource() : null,
  };
}

/** Where to send the browser back: the request's redirect address with these parameters and the issuer (RFC 9207). */
export function redirectBack(req: Pick<AuthorizationRequest, "redirectUri" | "state">, values: Record<string, string>): string {
  const url = new URL(req.redirectUri);
  for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v);
  if (req.state !== null) url.searchParams.set("state", req.state);
  url.searchParams.set("iss", issuer());
  return url.toString();
}

/** What the person chose on the consent screen: scopes for the Workspace they were in (one key, as before), or one
 * row per ticked Workspace with its own scopes and a default (spec 0089). Everything is untrusted and checked again. */
export type ConnectionChoice =
  | { scopes: unknown; endsOn: unknown; newWorkspaceScopes?: unknown }
  | { workspaces: { id: unknown; scopes: unknown }[]; defaultId: unknown; endsOn: unknown; newWorkspaceScopes?: unknown };
/** The most Workspaces ticked at once on the consent screen. A connection grows past it: with each Workspace its
 * assistant creates (spec 0134) and each one the person adds afterwards. */
export const MAX_CONNECTION_WORKSPACES = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/** The person's role and the name in each of these Workspaces they belong to: never the demo, a Workspace still being
 * filled by an import or one an Installation Admin closed (the same Workspaces `myWorkspaces` of the app offers). */
async function personsWorkspaces(personId: string, ids: string[]): Promise<Map<string, { role: Actor["role"]; name: string }>> {
  if (!ids.length) return new Map();
  const { data } = await db().from("memberships").select("workspace_id, role, workspaces!inner(name)").eq("user_id", personId).in("workspace_id", ids)
    .neq("workspace_id", DEMO_WORKSPACE_ID).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null);
  return new Map((data ?? []).map((m) => [m.workspace_id as string, { role: m.role as Actor["role"], name: (m.workspaces as unknown as { name: string } | null)?.name ?? "" }]));
}

/** A new random key row for an assistant: its secret is never shown to anyone, an assistant's key works only with its
 * tokens. */
/** A new key's prefix and the hash of a secret nobody holds: an assistant's key is used through its tokens alone. */
export const keyParts = () => ({ prefix: randomBytes(6).toString("hex"), secret_hash: hash(secret("unused_")) });

/** The ticks for Workspaces the assistant creates (spec 0134), checked as for any key of an Owner; never the permission
 * to create itself. Untrusted. */
function checkNewWorkspaceScopes(personId: string, scopes: unknown): Scope[] {
  const checked = checkKeyRequest({ personId, workspaceId: "", role: "owner" }, scopes, tomorrow(), { assistant: true }).scopes;
  const kept = checked.filter((s) => s !== "workspaces:create");
  if (!kept.length) throw new Error("Tick at least one thing the assistant may do in a Workspace it creates.");
  return kept;
}

/** Stores the ticks shown with "Create Workspaces" (checked by the caller). */
async function saveNewWorkspaceScopes(personId: string, connectionId: string, scopes: Scope[]): Promise<void> {
  const { error } = await db().from("assistant_connections").update({ new_workspace_scopes: scopes }).eq("id", connectionId).eq("person_id", personId);
  if (error) throw new Error("That could not be saved. Try again.");
}

/** The person approves the connection on the consent screen: an Assistant Connection with one Access Key of the kind
 * `assistant` per ticked Workspace, each with scopes and an end date no wider than a key they could make there, and a
 * code for the assistant. The request is checked again from its parameters, never taken from the page; each Workspace
 * must be the person's, at most ten, and the default one of them. Answers where to send the browser. */
export async function approveConnection(actor: Actor, params: Record<string, unknown>, choice: ConnectionChoice): Promise<{ redirect: string; keyId: number; connectionId: string; keyIds: Record<string, number> }> {
  if (actor.key) throw new Forbidden("A key cannot connect assistants.");
  await assertNotMadeUp(actor, "connect an assistant");
  const req = await checkAuthorizationRequest(params);
  const asked = "workspaces" in choice ? choice.workspaces : [{ id: actor.workspaceId, scopes: choice.scopes }];
  const defaultId = "workspaces" in choice ? String(choice.defaultId ?? "") : actor.workspaceId;
  if (!Array.isArray(asked) || asked.length < 1 || asked.length > MAX_CONNECTION_WORKSPACES) throw new Error(`Pick one to ${MAX_CONNECTION_WORKSPACES} workspaces.`);
  const ids = asked.map((r) => String((r as { id?: unknown })?.id ?? ""));
  if (!ids.every((i) => UUID.test(i)) || new Set(ids).size !== ids.length) throw new Error("Pick your own workspaces, each once.");
  if (ids.includes(DEMO_WORKSPACE_ID)) throw new Error("The demo has no assistants: connect one to your own workspace.");
  if (!ids.includes(defaultId)) throw new Error("Pick one of the ticked workspaces as the default.");
  const mine = await personsWorkspaces(actor.personId, ids);
  for (const id of ids) await assertKeysAllowed(id);
  let expires = "";
  const rows = asked.map((r, i) => {
    const m = mine.get(ids[i]);
    if (!m) throw new Error("Pick your own workspaces, each once.");
    try {
      // The same checks as for any key, with the person's role in that Workspace.
      const checked = checkKeyRequest({ personId: actor.personId, workspaceId: ids[i], role: m.role }, r.scopes, choice.endsOn, { assistant: true });
      expires = checked.expires;
      return { workspace_id: ids[i], scopes: checked.scopes, ...keyParts() };
    } catch (e) {
      if (asked.length > 1 && e instanceof Error) throw Object.assign(e, { message: `${m.name}: ${e.message}` });
      throw e;
    }
  });
  // Only where the assistant may create at all; checked before anything is stored.
  const forNew = choice.newWorkspaceScopes !== undefined && rows.some((r) => r.scopes.includes("workspaces:create")) ? checkNewWorkspaceScopes(actor.personId, choice.newWorkspaceScopes) : null;
  const code = secret("");
  const { data, error } = await db().rpc("make_assistant_connection_for_workspaces", {
    p_person: actor.personId, p_client: req.client.id, p_name: req.client.name.slice(0, 80), p_expires_on: expires, p_default: defaultId, p_rows: rows,
    p_code_hash: hash(code), p_redirect_uri: req.redirectUri, p_code_challenge: req.codeChallenge, p_resource: req.resource,
  });
  const made = data as { connection_id: string; keys: { workspace_id: string; id: number }[] } | null;
  if (error || !made?.connection_id) {
    const limit = trialLimitMessage(error?.code);
    throw new Error(limit ?? "The assistant could not be connected. Try again.");
  }
  if (forNew) {
    const { error: e } = await db().from("assistant_connections").update({ new_workspace_scopes: forNew }).eq("id", made.connection_id);
    // The defaults apply where this fails, which may be more than was ticked: end the connection instead.
    if (e) { await endConnection({ connectionId: made.connection_id }); throw new Error("The assistant could not be connected. Try again."); }
  }
  // One line in each Workspace's own log, with only that Workspace's scopes: which assistant (as it named itself) and
  // where it was sent back, never the code and never another Workspace.
  for (const k of made.keys) {
    const row = rows.find((r) => r.workspace_id === k.workspace_id)!;
    await audit({ personId: actor.personId, workspaceId: k.workspace_id, role: mine.get(k.workspace_id)!.role }, { kind: "assistant.connected", object: { type: "access_key", id: k.id, name: req.client.name.slice(0, 80) }, details: { scopes: row.scopes, expires_on: expires, redirect_host: new URL(req.redirectUri).host } });
  }
  const keyIds = Object.fromEntries(made.keys.map((k) => [k.workspace_id, k.id]));
  return { redirect: redirectBack(req, { code }), keyId: keyIds[defaultId], connectionId: made.connection_id, keyIds };
}

/** Whether the consent screen may offer this person a connection without a Workspace (spec 0134, ticket #3605): offered on this
 * Installation, they have no Workspace but their practice workspace, not blocked and not made up, and a new Workspace may be made here at all. */
export async function mayConnectWithoutWorkspace(personId: string): Promise<boolean> {
  if (!AFTER_A_YES_OFFERED || !(await hasNoWorkspace(personId)) || (await personBlocked(personId))) return false;
  try {
    refuseNewWorkspaceInDemoOnly();
    refuseNewWorkspaceInShowcaseOnly();
    await assertNotMadeUp({ personId } as Actor, "connect an assistant");
  } catch {
    return false;
  }
  return true;
}

/** The person without a Workspace approves a connection that may only make their first one. It gets no key; `newWorkspaceScopes`
 * is what its key in that Workspace will hold, ticked on the screen. Everything is untrusted and checked again. */
export async function approveFirstConnection(personId: string, params: Record<string, unknown>, choice: { create: unknown; newWorkspaceScopes: unknown; endsOn: unknown }): Promise<{ redirect: string; connectionId: string }> {
  if (!(await mayConnectWithoutWorkspace(personId))) throw new Forbidden("An assistant cannot be connected without a Workspace here.");
  if (choice.create !== true) throw new Error('Tick "Create Workspaces": without a Workspace there is nothing else an assistant could do.');
  const req = await checkAuthorizationRequest(params);
  const scopes = checkNewWorkspaceScopes(personId, choice.newWorkspaceScopes);
  const { expires } = checkKeyRequest({ personId, workspaceId: "", role: "owner" }, ["workspaces:create"], choice.endsOn, { assistant: true });
  const code = secret("");
  const { data, error } = await db().rpc("make_first_assistant_connection", {
    p_person: personId, p_client: req.client.id, p_expires_on: expires, p_new_scopes: scopes,
    p_code_hash: hash(code), p_redirect_uri: req.redirectUri, p_code_challenge: req.codeChallenge, p_resource: req.resource,
  });
  if (error || !data) throw new Error("The assistant could not be connected. Try again.");
  // No Workspace yet, so no Audit Log to write to; making the first Workspace is recorded there.
  return { redirect: redirectBack(req, { code }), connectionId: data as string };
}

/** The door of /mcp for a connection without a key: null unless the token is good and the connection may still make a first Workspace. */
export async function firstWorkspaceDoor(token: string): Promise<FirstConnection | null> {
  const loaded = await loadedForToken(token);
  if (!loaded || !("connectionId" in loaded.owner) || loaded.keys.length) return null;
  return firstConnectionNow(loaded.owner.connectionId);
}

/** Whether tokens may still be issued for a connection that has no key at all: only while it may make a first Workspace. */
const keylessNow = async (l: Loaded): Promise<boolean> => "connectionId" in l.owner && !l.keys.length && Boolean(await firstConnectionNow(l.owner.connectionId));

/** The person declines: the assistant is told so, nothing is stored. */
export async function denyConnection(params: Record<string, unknown>): Promise<string> {
  return redirectBack(await checkAuthorizationRequest(params), { error: "access_denied" });
}

/** What the token endpoint answers (RFC 6749, 5.1). */
export type TokenAnswer = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };

type KeyRow = { id: number; workspace_id: string; created_by: string; scopes: string[]; expires_on: string; revoked_at: string | null; feed_id: string | null; kind: string; oauth_client_id?: string | null; connection_id?: string | null };
const grant = (message: string) => new OAuthError("invalid_grant", message);

/** What tokens and codes belong to: a connection (one key per Workspace) or a single key made before connections. */
type Owner = { keyId: number } | { connectionId: string };
const ownerOf = (row: { access_key_id: number | null; connection_id: string | null }): Owner => (row.connection_id ? { connectionId: row.connection_id } : { keyId: row.access_key_id as number });
/** An owner with its keys, loaded fresh from the database: the client, the person, the default Workspace. */
type Loaded = { owner: Owner; personId: string; clientId: string; expiresOn: string; defaultWorkspaceId: string | null; keys: KeyRow[]; /** Began with no Workspace (spec 0134). */ cameFirst?: boolean };

async function connectionKey(id: number): Promise<KeyRow | null> {
  const { data } = await db().from("access_keys").select(`${KEY_ROW}, oauth_client_id, connection_id`).eq("id", id).eq("kind", "assistant").maybeSingle();
  return data as KeyRow | null;
}

/** The owner's keys now, or null when the owner is gone or revoked. A key that has joined a connection meanwhile is
 * read as that connection. */
async function loadOwner(owner: Owner): Promise<Loaded | null> {
  let connectionId = "connectionId" in owner ? owner.connectionId : null;
  if ("keyId" in owner) {
    const key = await connectionKey(owner.keyId);
    if (!key) return null;
    if (!key.connection_id) return { owner, personId: key.created_by, clientId: key.oauth_client_id ?? "", expiresOn: key.expires_on, defaultWorkspaceId: key.workspace_id, keys: [key] };
    connectionId = key.connection_id;
  }
  const { data: c } = await db().from("assistant_connections").select("id, person_id, oauth_client_id, default_workspace_id, expires_on, revoked_at, first_attempts_since").eq("id", connectionId as string).maybeSingle();
  if (!c || c.revoked_at) return null;
  const { data: keys } = await db().from("access_keys").select(`${KEY_ROW}, oauth_client_id, connection_id`).eq("connection_id", c.id).eq("kind", "assistant").order("id");
  return { owner: { connectionId: c.id }, personId: c.person_id, clientId: c.oauth_client_id, expiresOn: c.expires_on, defaultWorkspaceId: c.default_workspace_id, keys: (keys ?? []) as KeyRow[], cameFirst: c.first_attempts_since !== null };
}

/** The first key of the owner that works by the rules of every Access Key, the default Workspace's first; with
 * `onlyDefault`, only that one. Until the per-call choice of a Workspace (spec 0089, ticket 2) an assistant acts in its
 * default Workspace alone, so a connection of several never acts somewhere the person did not name as its default. */
async function liveKey(l: Loaded, onlyDefault: boolean): Promise<{ key: KeyRow; actor: KeyActor } | null> {
  const ordered = [...l.keys].sort((x, y) => Number(y.workspace_id === l.defaultWorkspaceId) - Number(x.workspace_id === l.defaultWorkspaceId));
  for (const key of ordered) {
    if (onlyDefault && key.workspace_id !== l.defaultWorkspaceId) continue;
    const actor = await actorOfKey(key);
    if (actor && !("feed" in actor)) return { key, actor };
  }
  return null;
}

/** Ends a connection at once: every key of it is revoked and its tokens forgotten. For a code or refresh token
 * presented twice, which means someone else may hold it. A whole connection leaves one Audit Log line in each of its
 * Workspaces. */
async function endConnection(owner: Owner): Promise<void> {
  if ("keyId" in owner) {
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", owner.keyId).eq("kind", "assistant").is("revoked_at", null);
    await db().from("assistant_tokens").delete().eq("access_key_id", owner.keyId);
    await endFeedProposals({ accessKeyIds: [owner.keyId] }, "connection removed");
    return;
  }
  const { data: c } = await db().from("assistant_connections").select("person_id").eq("id", owner.connectionId).maybeSingle();
  const { data: ended } = await db().rpc("end_assistant_connection", { p_connection: owner.connectionId });
  const keys = (ended ?? []) as { id: number; workspace_id: string; name: string }[];
  await endFeedProposals({ accessKeyIds: keys.map((k) => k.id) }, "connection removed");
  for (const k of keys) {
    await recordAudit(k.workspace_id, c?.person_id ?? null, { kind: "assistant.disconnected", object: { type: "access_key", id: k.id, name: k.name }, details: { whole_connection: true } });
  }
}

/** The scopes the token answer names: the default Workspace's key's when it works, else the one that does (the union
 * would suggest rights that exist in only some Workspaces; the keys limit an assistant, not this word). */
const scopesOf = (l: Loaded, live: KeyRow): string[] => (l.keys.find((k) => k.workspace_id === l.defaultWorkspaceId && k.revoked_at === null) ?? live).scopes;

/** A new access and refresh token for a connection that still works. `scopes` are the default Workspace's. */
async function issueTokens(l: Loaded, scopes: string[]): Promise<TokenAnswer> {
  const access = secret("zat_"), refresh = secret("zrt_");
  const now = Date.now();
  const col = "keyId" in l.owner ? ["access_key_id", l.owner.keyId] as const : ["connection_id", l.owner.connectionId] as const;
  // Tidy the connection's own past: access tokens that expired, and used refresh tokens older than a week. A used one
  // is kept that long so a replay still ends the connection; an assistant refreshes hourly, so a week covers it.
  await db().from("assistant_tokens").delete().eq(col[0], col[1]).eq("kind", "access").lt("expires_at", new Date(now).toISOString());
  await db().from("assistant_tokens").delete().eq(col[0], col[1]).eq("kind", "refresh").lt("used_at", new Date(now - REUSE_WINDOW_DAYS * 86_400_000).toISOString());
  // One statement that locks the key's row, so an upgrade of a key to a connection cannot leave a token pointing at neither.
  const { error } = await db().rpc("store_assistant_tokens", {
    p_key: "keyId" in l.owner ? l.owner.keyId : null, p_connection: "connectionId" in l.owner ? l.owner.connectionId : null,
    p_rows: [
      { token_hash: hash(access), kind: "access", expires_at: new Date(now + ACCESS_TOKEN_SECONDS * 1000).toISOString() },
      { token_hash: hash(refresh), kind: "refresh", expires_at: `${l.expiresOn}T23:59:59.999Z` },
    ],
  });
  if (error) throw new OAuthError("server_error", "No token could be made.", 500);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_SECONDS, refresh_token: refresh, scope: scopes.join(" ") };
}

/** The token endpoint (RFC 6749, 3.2) for public clients: the authorization code with its PKCE verifier, or a
 * refresh token, which rotates. Refusals are `invalid_grant` whatever the reason, so nothing is told about a code
 * or token that is not the caller's. */
export async function tokenRequest(form: Record<string, unknown>): Promise<TokenAnswer> {
  const clientId = text(form.client_id, 40);
  if (!clientId) throw new OAuthError("invalid_client", "Send the client_id.", 401);
  if (!resourceMatches(form.resource)) throw new OAuthError("invalid_target", "Tokens from Ziffr are only for its own /mcp.");
  if (form.grant_type === "authorization_code") return exchangeCode(clientId, form);
  if (form.grant_type === "refresh_token") return refreshTokens(clientId, form);
  throw new OAuthError("unsupported_grant_type", "Only authorization_code and refresh_token are offered.");
}

async function exchangeCode(clientId: string, form: Record<string, unknown>): Promise<TokenAnswer> {
  const code = text(form.code, 43), verifier = text(form.code_verifier, 128), redirectUri = text(form.redirect_uri, 500);
  if (!code || !TOKEN.test(code)) throw grant("The code is not valid.");
  if (!verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new OAuthError("invalid_request", "Send the PKCE code_verifier (43 to 128 characters).");
  const codeHash = hash(code);
  const { data: row } = await db().from("oauth_codes").select("client_id, access_key_id, connection_id, redirect_uri, code_challenge, resource, expires_at, used_at").eq("code_hash", codeHash).maybeSingle();
  if (!row) throw grant("The code is not valid.");
  // A code is good once (OAuth 2.1, 4.1.3): presented again, the connection it made ends, whoever presents it.
  if (row.used_at) { await endConnection(ownerOf(row)); throw grant("The code was used already."); }
  if (row.client_id !== clientId || redirectUri !== row.redirect_uri) throw grant("The code is not valid.");
  if (new Date(row.expires_at).getTime() < Date.now()) throw grant("The code has expired.");
  const challenge = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const stored = Buffer.from(row.code_challenge);
  if (challenge.length !== stored.length || !timingSafeEqual(challenge, stored)) throw grant("The code_verifier does not match.");
  // Claimed in one statement: of two exchanges at the same moment, one gets it and the other ends the connection.
  const { data: claimed } = await db().from("oauth_codes").update({ used_at: new Date().toISOString() }).eq("code_hash", codeHash).is("used_at", null).select("code_hash");
  if (!claimed?.length) { await endConnection(ownerOf(row)); throw grant("The code was used already."); }
  const loaded = await loadOwner(ownerOf(row));
  const live = loaded ? await liveKey(loaded, false) : null;
  if (loaded && !live && (await keylessNow(loaded))) return issueTokens(loaded, ["workspaces:create"]);
  if (!loaded || !live) throw grant("This connection has ended.");
  return issueTokens(loaded, scopesOf(loaded, live.key));
}

async function refreshTokens(clientId: string, form: Record<string, unknown>): Promise<TokenAnswer> {
  const token = text(form.refresh_token, 47);
  if (!token || !/^zrt_[A-Za-z0-9_-]{43}$/.test(token)) throw grant("The refresh token is not valid.");
  const tokenHash = hash(token);
  const { data: row } = await db().from("assistant_tokens").select("access_key_id, connection_id, expires_at, used_at").eq("token_hash", tokenHash).eq("kind", "refresh").maybeSingle();
  if (!row) throw grant("The refresh token is not valid.");
  const loaded = await loadOwner(ownerOf(row));
  if (!loaded || loaded.clientId !== clientId) throw grant("The refresh token is not valid.");
  // Refresh tokens rotate (OAuth 2.1, 4.3.1): one used before is stolen or replayed, so the connection ends.
  if (row.used_at) { await endConnection(loaded.owner); throw grant("The refresh token was used already; the connection has ended."); }
  const { data: claimed } = await db().from("assistant_tokens").update({ used_at: new Date().toISOString() }).eq("token_hash", tokenHash).is("used_at", null).select("token_hash");
  if (!claimed?.length) { await endConnection(loaded.owner); throw grant("The refresh token was used already; the connection has ended."); }
  // Works while at least one key of the connection still works.
  const expired = new Date(row.expires_at).getTime() < Date.now();
  const live = expired ? null : await liveKey(loaded, false);
  if (!live && !expired && (await keylessNow(loaded))) return issueTokens(loaded, ["workspaces:create"]);
  if (!live) throw grant("This connection has ended.");
  return issueTokens(loaded, scopesOf(loaded, live.key));
}

/** Revocation (RFC 7009): either token ends the whole connection. Always succeeds, so it tells nothing about a
 * token; one presented with another client's id is left alone. */
export async function revokeToken(form: Record<string, unknown>): Promise<void> {
  const token = text(form.token, 47);
  if (!token || !/^z(at|rt)_[A-Za-z0-9_-]{43}$/.test(token)) return;
  const { data: row } = await db().from("assistant_tokens").select("access_key_id, connection_id").eq("token_hash", hash(token)).maybeSingle();
  if (!row) return;
  const loaded = await loadOwner(ownerOf(row));
  if (!loaded || (form.client_id !== undefined && form.client_id !== loaded.clientId)) return;
  await endConnection(loaded.owner);
}

/** A connection as its person sees it under Connected assistants. */
export type MyConnection = { id: number; name: string; workspaceId: string; workspaceName: string; scopes: string[]; createdAt: string; lastUsedAt: string | null; expiresOn: string };

/** The assistants the person connected that still work, in every Workspace they still belong to (never the demo).
 * Only their own: an Owner sees the Workspace's connections on its Access Keys page instead. */
export async function listMyConnections(actor: Actor): Promise<MyConnection[]> {
  if (actor.key) throw new Forbidden();
  const today = new Date().toISOString().slice(0, 10);
  const { data: memberships } = await db().from("memberships").select("workspace_id, workspaces(name)").eq("user_id", actor.personId).neq("workspace_id", DEMO_WORKSPACE_ID);
  const names = new Map((memberships ?? []).map((m) => [m.workspace_id as string, (m.workspaces as unknown as { name: string } | null)?.name ?? ""]));
  if (!names.size) return [];
  const { data } = await db().from("access_keys").select("id, name, workspace_id, scopes, created_at, last_used_at, expires_on")
    .eq("created_by", actor.personId).eq("kind", "assistant").is("revoked_at", null).gte("expires_on", today).order("id", { ascending: false });
  // Narrowed here, not in the query: a list of many ids would not fit in its address.
  return (data ?? []).filter((k) => names.has(k.workspace_id)).map((k) => ({ id: k.id, name: k.name, workspaceId: k.workspace_id, workspaceName: names.get(k.workspace_id) ?? "", scopes: k.scopes, createdAt: k.created_at, lastUsedAt: k.last_used_at, expiresOn: k.expires_on }));
}

/** One Workspace of an assistant as its person sees it: the key there, what it may do, and when it does not work, why. */
export type AssistantRow = { keyId: number; workspaceId: string; workspaceName: string; scopes: string[]; lastUsedAt: string | null; isDefault: boolean; ended: string | null };
/** An assistant as the person manages it: `connectionId` is null for one made before connections had several Workspaces
 * (a single key, which "Add a Workspace" wraps in a connection). Only the person's own keys, never another Workspace's. */
export type AssistantCard = { connectionId: string | null; name: string; createdAt: string; lastUsedAt: string | null; expiresOn: string; rows: AssistantRow[]; newWorkspaceScopes: string[] | null; /** The ticks for new Workspaces as stored, or the ones offered first: what a sheet shows before it saves them. */ newWorkspaceTicks: string[] };

/** The person's assistants, one card each with one row per Workspace they still belong to (never the demo), live keys
 * only. A row that cannot work says why in words. Only their own: nothing here comes from another person's keys. */
export async function listMyAssistantCards(actor: Actor): Promise<AssistantCard[]> {
  if (actor.key) throw new Forbidden();
  const today = new Date().toISOString().slice(0, 10);
  const { data: memberships } = await db().from("memberships").select("workspace_id, workspaces(name, closed_by_admin_at, importing_at)").eq("user_id", actor.personId).neq("workspace_id", DEMO_WORKSPACE_ID);
  const mine = new Map((memberships ?? []).map((m) => [m.workspace_id as string, (m.workspaces as unknown as { name: string; closed_by_admin_at: string | null; importing_at: string | null } | null) ?? { name: "", closed_by_admin_at: null, importing_at: null }]));
  if (!mine.size) return [];
  const { data: all } = await db().from("access_keys").select("id, name, workspace_id, scopes, created_at, last_used_at, expires_on, connection_id")
    .eq("created_by", actor.personId).eq("kind", "assistant").is("revoked_at", null).order("id", { ascending: true });
  // Narrowed here, not in the query: a list of many ids would not fit in its address.
  const keys = (all ?? []).filter((k) => mine.has(k.workspace_id));
  const connectionIds = [...new Set((keys ?? []).map((k) => k.connection_id as string | null).filter((c): c is string => Boolean(c)))];
  const { data: parents } = connectionIds.length ? await db().from("assistant_connections").select("id, default_workspace_id, new_workspace_scopes").in("id", connectionIds).eq("person_id", actor.personId).is("revoked_at", null) : { data: [] };
  const defaults = new Map((parents ?? []).map((c) => [c.id as string, c.default_workspace_id as string | null]));
  const forNew = new Map((parents ?? []).map((c) => [c.id as string, (c.new_workspace_scopes as string[] | null) ?? NEW_WORKSPACE_SCOPES]));
  const cards = new Map<string, AssistantCard>();
  for (const k of keys ?? []) {
    // A key whose parent is gone or not the person's is not shown as theirs.
    if (k.connection_id && !defaults.has(k.connection_id)) continue;
    const w = mine.get(k.workspace_id)!;
    const id = k.connection_id ?? `key:${k.id}`;
    const card: AssistantCard = cards.get(id) ?? { connectionId: k.connection_id ?? null, name: k.name, createdAt: k.created_at, lastUsedAt: null, expiresOn: k.expires_on, rows: [], newWorkspaceScopes: null, newWorkspaceTicks: forNew.get(k.connection_id ?? "") ?? NEW_WORKSPACE_SCOPES };
    const ended = k.expires_on < today ? "Ended: its end date has passed." : w.closed_by_admin_at || w.importing_at ? "This workspace is closed for now." : null;
    if (k.connection_id && (k.scopes as string[]).includes("workspaces:create")) card.newWorkspaceScopes = forNew.get(k.connection_id) ?? NEW_WORKSPACE_SCOPES;
    card.rows.push({ keyId: k.id, workspaceId: k.workspace_id, workspaceName: w.name, scopes: k.scopes, lastUsedAt: k.last_used_at, isDefault: defaults.get(k.connection_id ?? "") === k.workspace_id, ended });
    if (k.last_used_at && (!card.lastUsedAt || k.last_used_at > card.lastUsedAt)) card.lastUsedAt = k.last_used_at;
    cards.set(id, card);
  }
  // Newest connection first; inside it the default first, then by name.
  return [...cards.values()].reverse().map((c) => ({ ...c, rows: c.rows.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.workspaceName.localeCompare(b.workspaceName)) }));
}

/** Disconnects one of the person's own assistants, in whichever of their Workspaces it is: revoked as its key, its
 * tokens forgotten, audited there. Removing the default Workspace passes the default to the one other, or is refused
 * when there are several. Anything else (another person's, a program's key, unknown) is refused alike. */
export async function disconnectMine(actor: Actor, keyId: number): Promise<void> {
  if (actor.key) throw new Forbidden();
  const { data: key } = await db().from("access_keys").select("workspace_id, connection_id").eq("id", Number(keyId)).eq("created_by", actor.personId).eq("kind", "assistant").maybeSingle();
  if (!key) throw new Forbidden();
  const { data: m } = await db().from("memberships").select("role").eq("workspace_id", key.workspace_id).eq("user_id", actor.personId).maybeSingle();
  if (!m) throw new Forbidden();
  // Taking the default Workspace away must not leave the connection without one: with one key left that one becomes
  // the default, with several the person chooses (the assistant never guesses where to act).
  if (key.connection_id) {
    const { data: conn } = await db().from("assistant_connections").select("default_workspace_id").eq("id", key.connection_id).maybeSingle();
    if (conn?.default_workspace_id === key.workspace_id) {
      const { data: others } = await db().from("access_keys").select("workspace_id").eq("connection_id", key.connection_id).is("revoked_at", null).neq("id", Number(keyId));
      if ((others?.length ?? 0) > 1) throw new Error("Choose another default Workspace first.");
      // Before the revoke, which would empty the default; if that key cannot act, the default stays empty as before.
      if (others?.length === 1) await db().rpc("set_connection_default", { p_connection: key.connection_id, p_person: actor.personId, p_workspace: others[0].workspace_id });
    }
  }
  await revokeAccessKey({ personId: actor.personId, workspaceId: key.workspace_id, role: m.role as Actor["role"] }, Number(keyId));
}

/** The connection (or single legacy key) an access token belongs to, loaded now, or null when the token is unknown or
 * expired. Nothing about whether its keys work is decided here. */
async function loadedForToken(token: string): Promise<Loaded | null> {
  if (!/^zat_[A-Za-z0-9_-]{43}$/.test(String(token ?? ""))) return null;
  const { data: row } = await db().from("assistant_tokens").select("access_key_id, connection_id, expires_at").eq("token_hash", hash(token)).eq("kind", "access").maybeSingle();
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return null;
  return loadOwner(ownerOf(row));
}

/** Whatever the key row holds, an assistant never acts with the scopes only a program's key may hold (#427, #434). */
const withoutKeyOnly = (actor: KeyActor): KeyActor => ({ ...actor, key: { ...actor.key, scopes: actor.key.scopes.filter((s) => !KEY_ONLY_SCOPES.includes(s as Scope)) } });

/** The Workspace of a connection a call is made in: the connection it belongs to and the Workspace's id. */
export type ConnectionChoiceOfCall = { connectionId: string; workspaceId: string };

/** The Actor an assistant's access token acts as, or null when it is unknown, expired, or its connection no longer
 * works by the rules of every Access Key (revoked, ended, the person left, the demo, a trial that ended). With a
 * `choice` (the Workspace one tool call named, spec 0089) it is the person in THAT Workspace, through that Workspace's
 * own key of the very connection the token belongs to, checked now; without one it is the default Workspace's key
 * alone. A choice that does not fit the token's connection grants nothing. */
export async function actorForAssistantToken(token: string, choice?: ConnectionChoiceOfCall): Promise<KeyActor | null> {
  const loaded = await loadedForToken(token);
  if (!loaded) return null;
  if (choice) {
    if (!("connectionId" in loaded.owner) || loaded.owner.connectionId !== choice.connectionId) return null;
    const key = loaded.keys.find((k) => k.workspace_id === choice.workspaceId);
    const actor = key ? await actorOfKey(key) : null;
    return actor && !("feed" in actor) ? withoutKeyOnly(actor) : null;
  }
  // The default Workspace's key alone: a call that names no Workspace never acts somewhere the person did not make the default.
  const live = await liveKey(loaded, true);
  return live ? withoutKeyOnly(live.actor) : null;
}

/** One Workspace of a connection as the assistant may be told about it. */
export type ConnectionWorkspace = {
  id: string; name: string; role: Actor["role"] | null; scopes: string[]; working: boolean; reason: string | null; isDefault: boolean;
};
/** What a connection looks like now: `multi` is its SHAPE (two or more ticked Workspaces, working or not), which alone
 * decides what tools an assistant is shown, never how many keys still work. */
export type ConnectionView = { connectionId: string | null; multi: boolean; defaultWorkspaceId: string | null; workspaces: ConnectionWorkspace[] };
/** The door of /mcp for an access token: an Actor for the request and the connection's shape. */
export type AssistantDoor = { actor: KeyActor; view: ConnectionView };

/** A list cut into runs of at most `size`. */
const chunks = <T>(all: T[], size: number): T[][] => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));

/** Why a key does not work, in a plain class (never more: it tells nothing of other Workspaces). */
async function whyNot(k: KeyRow): Promise<string> {
  if (k.revoked_at) return "removed from this assistant";
  if (k.expires_on < new Date().toISOString().slice(0, 10)) return "ended";
  const { data: m } = await db().from("memberships").select("role").eq("workspace_id", k.workspace_id).eq("user_id", k.created_by).maybeSingle();
  return m ? "not available now" : "no longer a member";
}

/** How many /mcp requests a connection or an Access Key may make in a minute, as a multiple of what a connection's keys
 * may call together: a stateless client may send its handshake and tool list again with every tool call. */
export const REQUESTS_PER_CALL = 2;

/** Counts one request to /mcp apart from the Access Log, so a tool call costs its key nothing more there:
 * 0 when it may go on, else the seconds to wait. */
async function claimRequest(subject: { p_token_hash: string } | { p_key_id: number }): Promise<number> {
  const limit = (await sendingLimit("callsPerKey")) * CONNECTION_CALL_FACTOR * REQUESTS_PER_CALL;
  const { data, error } = await db().rpc("claim_assistant_request", { ...subject, p_limit: limit });
  // A database that does not answer admits nothing.
  if (error || typeof data !== "number") throw new Error("Ziffr could not count this request. Try again in a moment.");
  return data;
}

/** Counts a request for the connection an access token belongs to, before anything else is looked up. An unknown or
 * expired token counts nothing (the door refuses it). */
export async function countAssistantRequest(token: string): Promise<number> {
  if (!/^zat_[A-Za-z0-9_-]{43}$/.test(String(token ?? ""))) return 0;
  return claimRequest({ p_token_hash: hash(token) });
}

/** Counts a request made with an Access Key the caller has already verified. */
export async function countKeyRequest(actor: KeyActor): Promise<number> {
  return claimRequest({ p_key_id: Number(actor.key.id) });
}

/** The door of /mcp for an assistant's access token: it lets the request in when at least ONE key of the connection
 * works, with the default's Actor if that works, else another live key's. Null when the token is unknown or expired, or
 * no key works (the connection is over: the assistant signs in again). The Actor of a tool call is chosen later, per
 * call (`actorForAssistantToken` with a choice); this one only stands for the request. */
export async function assistantDoor(token: string): Promise<AssistantDoor | null> {
  const loaded = await loadedForToken(token);
  if (!loaded) return null;
  const connectionId = "connectionId" in loaded.owner ? loaded.owner.connectionId : null;
  const wsIds = [...new Set(loaded.keys.map((k) => k.workspace_id))];
  // A connection that may create Workspaces, or made the person's first one, always gets the several-Workspace tools, so the
  // tool list does not change halfway and a new one can be named at once (spec 0134).
  const creates = loaded.keys.some((k) => !k.revoked_at && k.scopes.includes("workspaces:create"));
  if (!connectionId || (wsIds.length < 2 && !creates && !loaded.cameFirst)) {
    const live = await liveKey(loaded, false);
    if (!live) return null;
    return { actor: withoutKeyOnly(live.actor), view: { connectionId, multi: false, defaultWorkspaceId: loaded.defaultWorkspaceId, workspaces: [] } };
  }
  const names = await Promise.all(chunks(wsIds, 100).map((ids) => db().from("workspaces").select("id, name").in("id", ids)));
  const nameOf = new Map(names.flatMap((n) => n.data ?? []).map((w) => [w.id as string, w.name as string]));
  const workspaces: ConnectionWorkspace[] = [];
  let door: KeyActor | null = null;
  // Looking is not using: no key is marked as used by this check, only by the call that follows.
  // A few at a time: a connection may hold many Workspaces, and this runs on every request.
  const looked: { k: KeyRow; live: KeyActor | null; reason: string | null }[] = [];
  for (const some of chunks(loaded.keys, 10)) {
    looked.push(...(await Promise.all(some.map(async (k) => {
      const a = await actorOfKey(k, { touch: false });
      const live = a && !("feed" in a) ? withoutKeyOnly(a) : null;
      return { k, live, reason: live ? null : await whyNot(k) };
    }))));
  }
  for (const { k, live, reason } of looked) {
    if (live && (!door || k.workspace_id === loaded.defaultWorkspaceId)) door = live;
    workspaces.push({
      id: k.workspace_id, name: reason === "no longer a member" ? "(a workspace you left)" : nameOf.get(k.workspace_id) ?? "", role: live?.role ?? null,
      scopes: live ? live.key.scopes : k.scopes.filter((s) => !KEY_ONLY_SCOPES.includes(s as Scope)), working: Boolean(live), reason, isDefault: k.workspace_id === loaded.defaultWorkspaceId && !k.revoked_at,
    });
  }
  if (!door) return null;
  return { actor: door, view: { connectionId, multi: true, defaultWorkspaceId: loaded.defaultWorkspaceId, workspaces } };
}

/** A scope that only reads. Anything else changes something. */
const reads = (s: string) => s.endsWith(":read");
/** The Workspaces a call may change something in: working, with at least one scope that is not a reading one. */
export const writableWorkspaces = (v: ConnectionView) => v.workspaces.filter((w) => w.working && w.scopes.some((s) => !reads(s)));

const CANNOT = "This connection cannot use that Workspace.";
const listing = (ws: ConnectionWorkspace[]) => ws.map((w) => `- ${JSON.stringify(w.name)} (${w.id})`).join("\n");

/** What a tool call's `workspace` argument means (spec 0089). A read may name a Workspace by id, or by its exact name
 * (any letter case) when exactly one of the connection's Workspaces has it, and without one uses the default; a write
 * names its Workspace by ID, always, even when only one is writable, and never falls back to the default. A Workspace
 * the connection does not have, or has no working key for, is refused with one answer for every cause, and is never
 * replaced by the default. Only the connection's own Workspaces are ever looked at: nothing is learnt about any other. */
export function resolveConnectionWorkspace(view: ConnectionView, given: unknown, write: boolean): { ok: true; workspace: { id: string; name: string } } | { ok: false; message: string } {
  const refuse = (message: string) => ({ ok: false as const, message });
  const working = view.workspaces.filter((w) => w.working);
  const choose = (w: ConnectionWorkspace | undefined) => (w && w.working ? { ok: true as const, workspace: { id: w.id, name: w.name } } : refuse(CANNOT));
  if (given === undefined || given === null) {
    if (write) {
      const can = writableWorkspaces(view);
      return refuse(`Nothing was changed. A change must name its Workspace by id (the argument "workspace"); it is never made in the default. ${can.length ? `Ask the user which one, then send its id. Workspaces this connection may change:\n${listing(can)}` : "This connection may not change anything in any of its Workspaces."}`);
    }
    const d = view.workspaces.find((w) => w.id === view.defaultWorkspaceId);
    if (d && d.working) return choose(d);
    return refuse(`No Workspace was named and this connection has no default now. Ask the user which one, then send its id as "workspace". Workspaces:\n${working.length ? listing(working) : "none works now"}`);
  }
  if (typeof given !== "string" || !given.trim() || given.length > 200) return refuse(CANNOT);
  const word = given.trim();
  if (UUID.test(word.toLowerCase())) return choose(view.workspaces.find((w) => w.id === word.toLowerCase()));
  if (write) return refuse(`Nothing was changed. A change names its Workspace by id, not by name: names are set by other people and can change. Use the id from list_workspaces.${writableWorkspaces(view).length ? `\nWorkspaces this connection may change:\n${listing(writableWorkspaces(view))}` : ""}`);
  const same = view.workspaces.filter((w) => w.name.toLowerCase() === word.toLowerCase());
  if (same.length > 1) return refuse(`More than one of this connection's Workspaces is called that. Name one by id:\n${listing(same)}`);
  return choose(same[0]);
}

// What follows changes a connection after it was made (spec 0089). Each is the signed-in person's own act, and
// no assistant can widen or add anything: a function that takes an Actor with a key refuses it, as every function
// that makes or changes a key does. The person must be the connection's own, and each Workspace is checked again.

/** The person's own live connection `id`, or a refusal that says nothing about connections that are not theirs. */
async function ownConnection(actor: Actor, connectionId: unknown): Promise<{ id: string; expires_on: string; oauth_client_id: string; default_workspace_id: string | null }> {
  if (actor.key) throw new Forbidden();
  const id = String(connectionId ?? "");
  const { data } = UUID.test(id) ? await db().from("assistant_connections").select("id, expires_on, oauth_client_id, default_workspace_id").eq("id", id).eq("person_id", actor.personId).is("revoked_at", null).maybeSingle() : { data: null };
  if (!data) throw new Forbidden();
  // Defence in depth: a connection with no live key is over, whatever its own row says.
  const { count } = await db().from("access_keys").select("id", { count: "exact", head: true }).eq("connection_id", data.id).is("revoked_at", null);
  if (!count) throw new Forbidden();
  return data;
}

/** Wraps an assistant connection made before connections had several Workspaces in a parent row, in place and without
 * losing its tokens (one SQL function that locks its key). Only for the person's own live key. Answers the
 * connection's id; for a key that already has one, that one. */
export async function upgradeLegacyConnection(actor: Actor, keyId: number): Promise<string> {
  if (actor.key) throw new Forbidden();
  const { data, error } = await db().rpc("upgrade_assistant_connection", { p_key: Number(keyId), p_person: actor.personId });
  if (error || typeof data !== "string") throw new Forbidden();
  return data;
}

/** Adds one of the person's Workspaces to their connection, with scopes of its own checked for their role there.
 * `to` is a connection, or a key made before connections (which is wrapped in one first). Writes `assistant.connected`
 * in the added Workspace's Audit Log only. Answers the new key's id. */
export async function addWorkspaceToConnection(actor: Actor, to: { connectionId: string } | { keyId: number }, workspaceId: string, scopes: unknown, newWorkspaceScopes?: unknown): Promise<number> {
  if (actor.key) throw new Forbidden("A key cannot connect assistants.");
  await assertNotMadeUp(actor, "connect an assistant");
  const ws = String(workspaceId ?? "");
  const m = UUID.test(ws) ? (await personsWorkspaces(actor.personId, [ws])).get(ws) : undefined;
  if (!m) throw new Error("Pick one of your own workspaces.");
  if (await personBlockedIn(actor.personId, ws)) throw new Error("Your access to that workspace is paused. An Organisation Admin can lift the pause.");
  const inThere: Actor = { personId: actor.personId, workspaceId: ws, role: m.role };
  await assertKeysAllowed(ws);
  // The end date is the connection's; only the scopes are checked here (any valid date passes).
  const checked = checkKeyRequest(inThere, scopes, tomorrow(), { assistant: true });
  const forNew = newWorkspaceScopes !== undefined && checked.scopes.includes("workspaces:create") ? checkNewWorkspaceScopes(actor.personId, newWorkspaceScopes) : null;
  const connectionId = "keyId" in to ? await upgradeLegacyConnection(actor, to.keyId) : (await ownConnection(actor, to.connectionId)).id;
  // Before the key is there, so it never creates with ticks the person did not see.
  if (forNew) await saveNewWorkspaceScopes(actor.personId, connectionId, forNew);
  const { data: c } = await db().from("assistant_connections").select("expires_on, oauth_client_id").eq("id", connectionId).maybeSingle();
  const { data: client } = await db().from("oauth_clients").select("name").eq("id", c?.oauth_client_id ?? "").maybeSingle();
  // The key carries the assistant's name as it called itself.
  const name = (client?.name ?? "An assistant").slice(0, 80);
  const parts = keyParts();
  const { data: id, error } = await db().rpc("add_key_to_connection", { p_connection: connectionId, p_person: actor.personId, p_workspace: ws, p_name: name, p_prefix: parts.prefix, p_secret_hash: parts.secret_hash, p_scopes: checked.scopes });
  if (error || typeof id !== "number") {
    const why = error?.message ?? "";
    throw new Error(trialLimitMessage(error?.code) ?? (/already in/.test(why) ? "This assistant is already in that workspace." : "The workspace could not be added. Try again."));
  }
  await audit(inThere, { kind: "assistant.connected", object: { type: "access_key", id, name }, details: { scopes: checked.scopes, expires_on: c?.expires_on ?? null, added_later: true } });
  return id;
}

/** Changes what the connection may do in one Workspace: the person's own key there, scopes checked for their role
 * there as for any key. Only the person, signed in, may widen it. The Audit Log of that Workspace says so. */
export async function setConnectionWorkspaceScopes(actor: Actor, keyId: number, scopes: unknown, newWorkspaceScopes?: unknown): Promise<void> {
  if (actor.key) throw new Forbidden();
  const { data: key } = await db().from("access_keys").select("id, name, workspace_id, scopes, connection_id").eq("id", Number(keyId)).eq("created_by", actor.personId).eq("kind", "assistant").is("revoked_at", null).maybeSingle();
  if (!key) throw new Forbidden();
  const m = (await personsWorkspaces(actor.personId, [key.workspace_id])).get(key.workspace_id);
  if (!m) throw new Forbidden();
  const inThere: Actor = { personId: actor.personId, workspaceId: key.workspace_id, role: m.role };
  const checked = checkKeyRequest(inThere, scopes, tomorrow(), { assistant: true });
  if (newWorkspaceScopes !== undefined && checked.scopes.includes("workspaces:create")) {
    const forNew = checkNewWorkspaceScopes(actor.personId, newWorkspaceScopes);
    // A single key from before connections creates nothing until it is one.
    await saveNewWorkspaceScopes(actor.personId, key.connection_id ?? (await upgradeLegacyConnection(actor, key.id)), forNew);
  }
  const { data: done } = await db().from("access_keys").update({ scopes: checked.scopes }).eq("id", key.id).is("revoked_at", null).select("id");
  if (!done?.length) throw new Forbidden();
  await audit(inThere, { kind: "assistant.scopes_changed", object: { type: "access_key", id: key.id, name: key.name }, details: { scopes: checked.scopes, before: key.scopes } });
}

/** Changes what the connection gets in Workspaces it creates from now on (spec 0134). Only the person, signed in; no
 * Workspace's log, since none is changed. */
export async function setNewWorkspaceScopes(actor: Actor, connectionId: string, scopes: unknown): Promise<void> {
  const c = await ownConnection(actor, connectionId);
  await saveNewWorkspaceScopes(actor.personId, c.id, checkNewWorkspaceScopes(actor.personId, scopes));
}

/** Sets the Workspace a read uses when it names none: the person's own preference, one where the connection still has
 * a working key. It writes no Workspace's log. */
export async function setConnectionDefault(actor: Actor, connectionId: string, workspaceId: string): Promise<void> {
  const c = await ownConnection(actor, connectionId);
  const ws = String(workspaceId ?? "");
  const { error } = UUID.test(ws) ? await db().rpc("set_connection_default", { p_connection: c.id, p_person: actor.personId, p_workspace: ws }) : { error: true };
  if (error) throw new Forbidden();
}

/** Disconnects the person's connection everywhere: every key revoked and every token forgotten in one step, one Audit
 * Log line in each Workspace. */
export async function disconnectEverywhere(actor: Actor, connectionId: string): Promise<void> {
  const c = await ownConnection(actor, connectionId);
  await endConnection({ connectionId: c.id });
}
