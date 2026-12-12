// The door of the Showcase service's admin API (/api/showcase/v1; spec 0101 decisions 11, 12, 13 and 16; GLOSSARY: Showcase Key):
// every route runs through `showcaseRoute`. Order, so that nothing outside is trusted before it is checked: the API is on (else a
// bare 404), the key is sent over TLS and is right (else ONE answer, 401), the key holds the scope, the key is within its limit
// (else 429), and only then is a body read, with a ceiling. A refusal of the core is told in its own plain words; anything else is a
// bare "went wrong", never a stack, a path or a database message. Answers carry only what the caller may see and are never cached.
import { readLimited } from "./limited-body";
import { Refused } from "@ziffr/core/actor";
import { connectingAddress } from "@ziffr/core/installation-address";
import { readApplyAsk, type ApplyAskResult } from "@ziffr/core/showcase-apply-guard";
import { admitShowcaseKeyCall } from "@ziffr/core/showcase-api";
import { ShowcaseBadDigest, ShowcaseConflict, ShowcaseSlowDown } from "@ziffr/core/showcase-upload";
import { authenticateShowcaseKey, noteShowcaseKeyWrite, showcaseKeyActor, SHOWCASE_KEY_DOES_NOT_WORK, type ShowcaseKeyAuth, type ShowcaseKeyScope } from "@ziffr/core/showcase-keys";
import { ShowcaseNotFound, type ShowcaseServiceActor } from "@ziffr/core/showcase-service";
import { ShowcaseRefused, showcaseApiIsOn } from "@ziffr/core/showcase-switch";

const HEADERS = { "cache-control": "no-store" };

/** An error answer in the shape of the whole API: `{ error: { code, message } }`. */
export function showcaseError(status: number, code: string, message: string, extra: Record<string, string> = {}): Response {
  return Response.json({ error: { code, message } }, { status, headers: { ...HEADERS, ...extra } });
}

/** The bare answer where the API is off: it is not even known to be there. */
const notFound = () => new Response(null, { status: 404, headers: HEADERS });

/** Whether the request came over TLS. Only plain HTTP in production is refused. Behind the server's own proxy the answer is the
 * rightmost entry of X-Forwarded-Proto, the one the proxy nearest Ziffr wrote; entries further left are whatever the client sent
 * and are never believed. The hop count is not used: proxies set Proto to one value, not one per hop. A missing header falls
 * back to the request's own scheme, which is plain HTTP behind a proxy, so it is refused. */
export function overTls(req: Request): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  const chain = (req.headers.get("x-forwarded-proto") ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
  const own = chain.length ? chain[chain.length - 1] : undefined;
  return (own ?? new URL(req.url).protocol.replace(":", "")) === "https";
}

export { readBytesLimited } from "./limited-body";

/** Reads a small JSON object body, with a ceiling of `maxBytes` (`tooBig` names it in the refusal); a refusal comes back as `response`. */
export async function readJsonObject(req: Request, maxBytes: number, tooBig: string): Promise<{ body: Record<string, unknown> } | { response: Response }> {
  const text = await readLimited(req, maxBytes);
  if (text === null) return { response: showcaseError(400, "body_too_big", `The request is larger than ${tooBig}.`) };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { response: showcaseError(400, "bad_json", "The request is not JSON.") };
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { response: showcaseError(400, "bad_json", "The request is an object.") };
  return { body: body as Record<string, unknown> };
}

/** Wraps a route: it runs `handler` only for a key that works, holds `scope` (or any one of several) and is within its limit. */
export function showcaseRoute<C = unknown>(scope: ShowcaseKeyScope | ShowcaseKeyScope[], handler: (actor: ShowcaseServiceActor, req: Request, ctx: C, auth: ShowcaseKeyAuth) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      if (!(await showcaseApiIsOn())) return notFound();
      const secret = /^Bearer\s+(\S{1,200})$/i.exec(req.headers.get("authorization") ?? "")?.[1];
      // A key over plain HTTP is as good as wrong: the same answer, and nothing about it is looked at.
      const auth = overTls(req) ? await authenticateShowcaseKey(secret, { address: connectingAddress(req.headers) }) : null;
      if (!auth) return showcaseError(401, "unauthorized", SHOWCASE_KEY_DOES_NOT_WORK, { "www-authenticate": "Bearer" });
      const wanted = Array.isArray(scope) ? scope : [scope];
      if (!wanted.some((w) => auth.scopes.includes(w))) return showcaseError(403, "forbidden", "This key may not do this.");
      const admitted = await admitShowcaseKeyCall(auth);
      if (!admitted.ok) return showcaseError(429, "rate_limited", `Too many calls with this key; try again in ${admitted.retryAfter} seconds.`, { "retry-after": String(admitted.retryAfter) });
      // A call with a write scope is recorded in the Installation's audit, once the key is right, holds the scope and is admitted
      // (so a flood over the rate limit writes no audit rows).
      if (!wanted.includes("showcase:read")) await noteShowcaseKeyWrite(auth);
      return await handler(showcaseKeyActor(auth), req, ctx, auth);
    } catch (e) {
      // One Showcase that is not the Partner's, or not there: the same answer.
      if (e instanceof ShowcaseNotFound) return showcaseError(404, "not_found", e.message);
      if (e instanceof ShowcaseConflict) return showcaseError(409, "conflict", e.message);
      if (e instanceof ShowcaseSlowDown) return showcaseError(429, "rate_limited", e.message, { "retry-after": "600" });
      if (e instanceof ShowcaseBadDigest) return showcaseError(400, "bad_digest", e.message);
      if (e instanceof ShowcaseRefused || e instanceof Refused) return showcaseError(403, "forbidden", e.message);
      console.error("showcase api failed", e instanceof Error ? e.name : "unknown");
      return showcaseError(500, "internal", "Something went wrong on the server.");
    }
  };
}

/** A JSON answer that is never cached. */
export const showcaseJson = (body: unknown, status = 200): Response => Response.json(body, { status, headers: HEADERS });

/** The two facts of a dry run or an upload, read from headers `x-showcase-expect-live` and `x-showcase-source` (the body is the bundle). Bad JSON or a bad number is the same one answer. */
export function askFromHeaders(req: Request): ApplyAskResult {
  const raw: Record<string, unknown> = {};
  const expect = req.headers.get("x-showcase-expect-live");
  if (expect !== null) raw.expectLive = expect === "none" ? null : /^\d{1,9}$/.test(expect) ? Number(expect) : "bad";
  const source = req.headers.get("x-showcase-source");
  if (source !== null) {
    if (source.length > 2048) return { ok: false, message: "x-showcase-source is longer than it may be." };
    try { raw.source = JSON.parse(source); } catch { return { ok: false, message: "x-showcase-source is JSON." }; }
  }
  return readApplyAsk(raw);
}

