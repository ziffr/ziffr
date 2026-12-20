// The WhatsApp Cloud API through Meta's Graph API (spec 0075; GLOSSARY: Connection). Every call Ziffr makes to Meta goes
// through here, to https://graph.facebook.com at a pinned version, or to ZIFFR_WHATSAPP_API_URL for tests, never to an
// address taken from data: the path is made of segments that are checked one by one. Meta's own words in an error are
// not kept: they may name people, numbers or settings. Ziffr says in plain words what to fix instead.
import { refuseWayOutInShowcaseOnly } from "./showcase-switch";

/** The Graph API version Ziffr talks to; check Meta's current one before changing it. */
export const GRAPH_VERSION = "v27.0";

/** A Graph call that did not work: Meta's error code and sub-code where it gave them, the HTTP status (0 when Meta did
 * not answer) and plain words naming what to fix. */
export class WhatsAppError extends Error {
  constructor(readonly plain: string, readonly status: number, readonly code: number | null = null, readonly subcode: number | null = null) {
    super(plain);
    this.name = "WhatsAppError";
  }
}

/** Where the Graph API is: ZIFFR_WHATSAPP_API_URL when it is https (or a server on this machine, for tests), else Meta's,
 * at the pinned version. A token must not travel in clear text, so any other value is ignored. */
export function graphBase(env: Record<string, string | undefined> = process.env): string {
  const set = (env.ZIFFR_WHATSAPP_API_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[a-z0-9._-]+)*$/i.test(set) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/[a-z0-9._-]+)*$/i.test(set)) return set;
  return `https://graph.facebook.com/${GRAPH_VERSION}`;
}

/** Plain words for one of Meta's errors, naming what to fix. */
export function plainGraphError(status: number, code: number | null, subcode: number | null = null): string {
  if (status === 0) return "Meta did not answer. Try again in a moment.";
  if (code === 190 || status === 401 || code === 102 || code === 463 || code === 467) return "Meta refused the access token. Make a new token for the system user and enter it again.";
  if (code === 10 || code === 200 || code === 299 || code === 3 || status === 403) return "Meta says this token may not do that. Give the system user the WhatsApp account and full control of the app, with the permissions whatsapp_business_management and whatsapp_business_messaging.";
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80007 || status === 429) return "Meta asks Ziffr to slow down. Try again in a few minutes.";
  if (code !== null && [133005, 133006, 133008, 133009].includes(code)) return "Meta did not accept the six-digit PIN. Use the PIN this number already has, or set a new one if it has none.";
  if (code === 100 || status === 400 || status === 404) return "Meta did not accept one of the values. Check the App ID, the WhatsApp Business Account ID and the number.";
  return `Meta refused the request${code !== null ? ` (code ${code}${subcode !== null ? `, ${subcode}` : ""})` : ""}. Try again in a moment.`;
}

/** What one Graph call may carry: a token (sent as a header, never in the address), query fields and a JSON body. */
export type GraphOptions = { token?: string; query?: Record<string, string | undefined>; body?: Record<string, unknown> };

/** Calls the Graph API. `path` is a list of segments (an id, `phone_numbers`, `subscribed_apps`), each of letters, digits
 * and underscores only, so that nothing from outside can change where the call goes. Waits at most ten seconds and
 * throws a WhatsAppError, with plain words, for anything but success. */
export async function callGraph(method: "GET" | "POST" | "DELETE", path: string[], options: GraphOptions = {}): Promise<Record<string, unknown>> {
  refuseWayOutInShowcaseOnly();
  if (!path.length || path.some((s) => !/^[A-Za-z0-9_]{1,64}$/.test(s))) throw new WhatsAppError("That is not an address Ziffr may call.", 0);
  const url = new URL(`${graphBase()}/${path.join("/")}`);
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { ...(options.token ? { authorization: `Bearer ${options.token}` } : {}), ...(options.body ? { "content-type": "application/json" } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new WhatsAppError(plainGraphError(0, null), 0);
  }
  let json: Record<string, unknown> = {};
  try { json = (await res.json()) as Record<string, unknown>; } catch { /* an empty or unreadable answer */ }
  if (!res.ok) {
    const e = (json.error ?? {}) as { code?: unknown; error_subcode?: unknown };
    const code = typeof e.code === "number" ? e.code : null;
    const subcode = typeof e.error_subcode === "number" ? e.error_subcode : null;
    throw new WhatsAppError(plainGraphError(res.status, code, subcode), res.status, code, subcode);
  }
  return json;
}
