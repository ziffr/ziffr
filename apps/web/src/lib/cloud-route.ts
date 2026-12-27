// The HTTP layer of the Ziffr Cloud API (spec 0029, ticket #267): every call is checked by the core first (the
// signature over time, method, path and body; replays; 60 a minute) before its handler runs. Without ZIFFR_CLOUD_KEY
// every endpoint answers a bare 404. No session, no cookies, no CORS headers, never cached; bodies at most 4 KB unless a route says more.
import { z } from "zod";
import { checkCloudCall, CLOUD_BODY_MAX, CLOUD_SIGNATURE_HEADER, cloudEnabled, CloudConflict, CloudNotFound, type CloudCaller } from "@ziffr/core/cloud-api";
import { InvalidFeatureInput, UnknownFeatureKey } from "@ziffr/core/feature-access";
import { readLimited } from "@/lib/limited-body";

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };

/** A JSON answer with the Cloud API's headers. */
export const cloudJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

const error = (status: number, code: string, message: string) => cloudJson({ error: { code, message } }, status);

/** Wraps an endpoint: the body is read once, as text, at most 4 KB (or `maxBytes`, for a route that sends a list), and the call is checked before the handler sees it. */
export function cloudRoute<C>(handler: (caller: CloudCaller, body: string, req: Request, ctx: C) => Promise<Response>, { maxBytes = CLOUD_BODY_MAX }: { maxBytes?: number } = {}) {
  return async (req: Request, ctx: C): Promise<Response> => {
    // Nothing is read for a call that cannot pass: without the key there is nothing here, without a signature no call.
    if (!cloudEnabled()) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    if (!/^t=\d{9,11},\s*v1=[0-9a-f]{64}$/.test((req.headers.get(CLOUD_SIGNATURE_HEADER) ?? "").trim())) return error(401, "unauthorized", "The signature is missing, wrong, too old or used before.");
    // Capped, counted in bytes as they arrive, whatever Content-Length says.
    const body = req.method === "GET" ? "" : await readLimited(req, maxBytes);
    if (body === null) return error(413, "too_large", "The body is larger than 4 KB.");
    const url = new URL(req.url);
    const check = await checkCloudCall({ header: req.headers.get(CLOUD_SIGNATURE_HEADER), method: req.method, path: url.pathname + url.search, body });
    if (!check.ok) {
      if (check.status === 404) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return check.status === 429 ? error(429, "rate_limited", "Too many calls; try again in a minute.") : error(401, "unauthorized", "The signature is missing, wrong, too old or used before.");
    }
    try {
      return await handler(check.caller, body, req, ctx);
    } catch (e) {
      if (e instanceof CloudConflict) return error(409, "conflict", e.message || "The Workspace is not in a state this call applies to.");
      if (e instanceof CloudNotFound) return error(404, "not_found", e.message || "No such Workspace.");
      if (e instanceof InvalidFeatureInput || e instanceof UnknownFeatureKey) return error(400, "invalid_request", e.message);
      if (e instanceof z.ZodError) return error(400, "invalid_request", e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
      console.error("Ziffr Cloud API error", e);
      return error(500, "internal", "Something went wrong.");
    }
  };
}

const PageQuery = z.object({ after: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

/** The `after` (an id) and `limit` (1 to 100, default 50) of a Cloud list call; anything else is a ZodError, which cloudRoute answers as 400. */
export function cloudPageQuery(req: Request): { after: string | null; limit: number } {
  const q = PageQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  return { after: q.after ?? null, limit: q.limit };
}

/** Parses a Cloud call's body as JSON and checks it with the schema: the 400 answer when it is not JSON, else the checked value. */
export function cloudBody<T>(body: string, schema: z.ZodType<T>): T | Response {
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return cloudJson({ error: { code: "invalid_request", message: "The body is not valid JSON." } }, 400); }
  return schema.parse(parsed);
}
