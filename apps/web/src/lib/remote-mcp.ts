// The remote MCP Server (spec 0023, GLOSSARY: MCP Server, Access Key): the server `@ziffr/mcp` builds, served at
// /mcp over MCP's Streamable HTTP transport, stateless, for assistants that reach Ziffr through the internet. Each
// request builds the server anew with an SDK client that holds the request's own credential and calls the API in
// this process (api-in-process.ts), so a tool reaches exactly what an Access Key with those scopes reaches, through
// the same checks, limit and Access Log. Nothing here reads the database.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { trackMcpCalls } from "@ziffr/core/analytics";
import { actorForKey } from "@ziffr/core/access-keys";
import { admitCall, recordCall } from "@ziffr/core/access-log";
import { Forbidden, Refused, type KeyActor } from "@ziffr/core/actor";
import { confirmFirstWorkspace, proposeFirstWorkspace, type FirstConnection } from "@ziffr/core/assistant-first-workspace";
import { assistantDoor, countAssistantRequest, countKeyRequest, firstWorkspaceDoor, resolveConnectionWorkspace, type ConnectionView } from "@ziffr/core/assistant-connections";
import { createServer, type FirstAnswer, type WorkspaceHooks } from "@ziffr/mcp";
import { Ziffr } from "@ziffr/sdk";
import { inProcessFetch } from "@/lib/api-in-process";
import { readLimited } from "@/lib/limited-body";
import { remoteMcpEnabled } from "@ziffr/core/remote-mcp-on";
import { withMcpChoice } from "@/lib/mcp-context";
import { SITE_URL } from "@/lib/sign-in";

export { remoteMcpEnabled };

/** The address assistants connect to: this Installation's /mcp. */
export const mcpUrl = () => `${SITE_URL}/mcp`;

/** The address to name to an assistant, or null where this Installation serves none. */
export const mcpAddress = (): string | null => (remoteMcpEnabled() ? mcpUrl() : null);

/** Most a request to /mcp may carry: one JSON-RPC message, or a few, with room for a long Breakdown. */
const MAX_BODY = 256 * 1024;
/** Most a single `check_setup` call may carry: a Set-up File of 1 MiB (spec 0135) and its wrapping. */
const MAX_SETUP_BODY = 1_300_000;

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

function plain(status: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: { code: status === 401 ? "unauthorized" : status === 403 ? "forbidden" : "invalid_request", message } }), { status, headers: { ...HEADERS, "content-type": "application/json; charset=utf-8", ...headers } });
}

/** The credential in `Authorization: Bearer <token>`, or null. Never from the query string. */
function bearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "");
  return m ? m[1] : null;
}

/** Whether the request's Origin, if it sent one, is Ziffr's own. Browsers send Origin; Claude.ai's servers and the
 * inspector's proxy do not. A page on another site holds no token anyway, and no CORS header is ever sent, so this
 * is the transport's guard against DNS rebinding and a second wall, not the only one. */
function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const own = new Set([new URL(req.url).origin]);
  try { own.add(new URL(SITE_URL).origin); } catch { /* a malformed setting adds nothing */ }
  return own.has(origin);
}

/** Where this resource's metadata is (RFC 9728, 3.1): the well-known address with /mcp's path. */
const resourceMetadataUrl = () => `${SITE_URL}/.well-known/oauth-protected-resource/mcp`;

/** The challenge a 401 carries (RFC 9728, 5.1): where to find out how to sign in. No `scope`, so a client asks for
 * every scope and the person picks on the consent screen, with only reading ticked. */
function challenge(): Record<string, string> {
  return { "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}"` };
}

/** The person (or Access Key) a bearer credential stands for now, or none: an assistant's access token (it passes when
 * at least one key of its connection works, spec 0089), or an Access Key. `view` is the connection's shape. */
async function credentialActor(secret: string): Promise<{ actor: Awaited<ReturnType<typeof actorForKey>>; view: ConnectionView | null }> {
  if (!secret.startsWith("zat_")) return { actor: await actorForKey(secret), view: null };
  const door = await assistantDoor(secret);
  return { actor: door?.actor ?? null, view: door?.view ?? null };
}

/** The tools/call messages of a request body: all of them (the SDK takes batches up to 100, and a refusal must see
 * every message); only the counting below keeps to the first 10. */
const toolCalls = (body: unknown) => (Array.isArray(body) ? body : [body]).filter((m): m is { id?: unknown; params?: { name?: unknown; arguments?: unknown } } => (m as { method?: unknown } | null)?.method === "tools/call");
const argumentOf = (m: { params?: { arguments?: unknown } }, key: string): unknown => (m.params?.arguments && typeof m.params.arguments === "object" ? (m.params.arguments as Record<string, unknown>)[key] : undefined);

/** The refusal of a call that names a Workspace to a connection that has only one: the SDK would drop the argument
 * unseen, and an assistant would believe it had read or changed the Workspace it named. */
const NO_WORKSPACES = "This connection reaches one Workspace only, so a Workspace cannot be named. Nothing was done. Tell the user, who can connect it again with more Workspaces ticked.";

/** What the server needs to route a tool call in a connection of several Workspaces (spec 0089). */
function hooksOf(view: ConnectionView, connectionId: string): WorkspaceHooks {
  return {
    workspaces: view.workspaces,
    resolve: (given, write) => resolveConnectionWorkspace(view, given, write),
    // In this process only: the API reads it from here, so no header can name a Workspace.
    run: (workspaceId, call) => withMcpChoice({ connectionId, workspaceId }, call),
  };
}

/** The answer to a request over the limit of requests to /mcp. */
const tooMany = (wait: number) => plain(429, `Too many requests; try again in ${wait} seconds.`, { "retry-after": String(wait) });

/** Refuses an oversized request and counts it against the key's limit: it was read, so it costs a call. */
async function tooLarge(actor: KeyActor): Promise<Response> {
  const admitted = await admitCall(actor);
  if (!admitted.ok) return plain(429, `Too many calls with this key; try again in ${admitted.retryAfter} seconds.`, { "retry-after": String(admitted.retryAfter) });
  await recordCall(actor, { method: "POST", path: "/mcp", status: 413 });
  return plain(413, "The request is too large.");
}

/** What went wrong, in words the person may be told: a refusal's own, anything else kept to ourselves. */
async function firstAnswer(run: () => Promise<object>): Promise<FirstAnswer> {
  try {
    return { ok: true, data: (await run()) as Record<string, unknown> };
  } catch (e) {
    if (e instanceof Refused || e instanceof Forbidden) return { ok: false, message: e.message };
    console.error("A first Workspace call failed:", (e as Error).name);
    return { ok: false, message: "Ziffr could not do that. Try again, or ask the user to start the Workspace in Ziffr." };
  }
}

/** /mcp for a connection with no Workspace: the same tools listed, only the two that make the first Workspace do anything. The
 * API accepts its token nowhere (it has no key), so every other call fails there too. */
async function handleFirstMcp(req: Request, secret: string, c: FirstConnection): Promise<Response> {
  const text = await readLimited(req, MAX_BODY);
  if (text === null) return plain(413, "The request is too large.");
  let body: unknown;
  try { body = JSON.parse(text); } catch { return plain(400, "The body is not valid JSON."); }
  // One tool call a request: a batch could not be counted, as no key is there to count it on.
  if (toolCalls(body).length > 1) return plain(400, "Send one call at a time.");
  const hooks: WorkspaceHooks = {
    workspaces: [],
    resolve: () => ({ ok: false, message: "The user has no Workspace yet." }),
    run: (_, call) => call(),
    first: { propose: (input) => firstAnswer(() => proposeFirstWorkspace(c, input)), confirm: (id) => firstAnswer(() => confirmFirstWorkspace(c, id)) },
  };
  return serve(req, body, secret, hooks);
}

/** Builds the server for one request, with the request's own credential, and answers it. */
async function serve(req: Request, body: unknown, secret: string, hooks: WorkspaceHooks | undefined): Promise<Response> {
  const ziffr = new Ziffr({ url: SITE_URL, accessKey: secret, fetch: inProcessFetch, maxRetries: 0 });
  const server = createServer(ziffr, { workspaces: hooks });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    const res = await transport.handleRequest(req, { parsedBody: body });
    for (const [k, v] of Object.entries(HEADERS)) res.headers.set(k, v);
    return res;
  } finally {
    await server.close();
  }
}

/** Answers one request to /mcp. */
export async function handleMcp(req: Request): Promise<Response> {
  if (!remoteMcpEnabled()) return new Response("Not found.", { status: 404, headers: HEADERS });
  if (!originAllowed(req)) return plain(403, "Not from this site.");
  const secret = bearer(req);
  // Stateless: no stream to keep open between requests, and no session to end. Answered before the credential is
  // looked up; without one, the 401 below still says where to sign in.
  if (secret && req.method !== "POST") return plain(405, "Send MCP messages with POST.", { allow: "POST" });
  // Counted before the checks below, which grow with the connection's Workspaces.
  const wait = secret ? await countAssistantRequest(secret) : 0;
  if (wait) return tooMany(wait);
  // The same check the API makes on every call; the API makes it again for each tool's call.
  const { actor, view } = secret ? await credentialActor(secret) : { actor: null, view: null };
  // A connection of a person with no Workspace (spec 0134) has no key, so no Actor: it gets its own, narrow way in.
  const first = !actor && secret?.startsWith("zat_") ? await firstWorkspaceDoor(secret) : null;
  if (secret && first) return handleFirstMcp(req, secret, first);
  if (!secret || !actor) return plain(401, "Sign in to Ziffr: connect this assistant, or send an Access Key as \"Authorization: Bearer <key>\".", challenge());
  // An Access Key is counted once it is verified; an assistant's token was counted above.
  const keyWait = secret.startsWith("zat_") ? 0 : await countKeyRequest(actor);
  if (keyWait) return tooMany(keyWait);
  // Counted in bytes while it arrives, never buffered whole first (limited-body.ts).
  // The larger room is only for a credential that may check a Set-up File at all.
  const mayCheck = actor.key.scopes.includes("metrics:read") || view?.workspaces.some((w) => w.scopes.includes("metrics:read"));
  const text = await readLimited(req, mayCheck ? MAX_SETUP_BODY : MAX_BODY);
  if (text === null) return tooLarge(actor);
  let body: unknown;
  let unread = false;
  try { body = JSON.parse(text); } catch { unread = true; }
  // Only one check_setup call on its own gets the larger room.
  if (Buffer.byteLength(text) > MAX_BODY && (unread || Array.isArray(body) || toolCalls(body)[0]?.params?.name !== "check_setup")) return tooLarge(actor);
  if (unread) return plain(400, "The body is not valid JSON.");

  const multi = view?.multi === true;
  if (!multi) {
    const named = toolCalls(body).filter((m) => argumentOf(m, "workspace") !== undefined);
    if (named.length && Array.isArray(body)) return plain(400, NO_WORKSPACES);
    if (named.length) return Response.json({ jsonrpc: "2.0", id: (named[0] as { id?: unknown }).id ?? null, result: { isError: true, content: [{ type: "text", text: NO_WORKSPACES }] } }, { headers: HEADERS });
    trackMcpCalls(actor, body);
  } else {
    // Counted in the Workspace each call is for (a Workspace not named, or not the connection's, counts nowhere new).
    for (const m of toolCalls(body).slice(0, 10)) {
      const r = resolveConnectionWorkspace(view, argumentOf(m, "workspace"), false);
      trackMcpCalls({ personId: actor.personId, workspaceId: r.ok ? r.workspace.id : actor.workspaceId }, m);
    }
  }
  return serve(req, body, secret, multi && view.connectionId ? hooksOf(view, view.connectionId) : undefined);
}
