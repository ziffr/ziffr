// A target's Ziffr, through its public API (spec 0142, ticket #3813; GLOSSARY: Access Key, Workspace). The address and the
// key come from the helper's settings only. Redirects are not followed, so a key is never sent anywhere else.
import { send } from "./net.js";
import type { Target } from "./settings.js";

/** What Ziffr refused, in its own words. */
export class ZiffrRefused extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Calls to one Ziffr. Paths start after `/api/v1`. */
export type ZiffrApi = {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  /** Every row of a paged list. */
  all<T>(path: string): Promise<T[]>;
};

const MAX_WAIT_SECONDS = 65;

/** The API of a target's Ziffr. */
export function ziffr(target: Target, pause: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms))): ZiffrApi {
  const { ziffrUrl, ziffrApiKey, name } = target;
  if (!ziffrUrl || !ziffrApiKey) throw new Error(`The target "${name}" needs both the Ziffr address and a Ziffr Access Key in the helper's settings (ziffrUrl, ziffrApiKey).`);

  async function call<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const { status, text, retryAfter } = await send(`${ziffrUrl}/api/v1${path}`, {
        method,
        headers: { authorization: `Bearer ${ziffrApiKey}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      // Too many requests: nothing was done, so it is safe to send again.
      if (status === 429 && attempt < 5) {
        await pause(Math.min(retryAfter ?? 2 ** attempt, MAX_WAIT_SECONDS) * 1000);
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      if (status < 200 || status >= 300) {
        const said = (json as { error?: { message?: unknown } } | undefined)?.error?.message;
        const hint = status === 401 ? " Check the Ziffr Access Key in the helper's settings." : "";
        throw new ZiffrRefused(status, `${typeof said === "string" ? said.slice(0, 400) : `Ziffr of "${name}" answered ${status}.`}${hint}`);
      }
      if (json === undefined) throw new Error(`Ziffr of "${name}" did not answer with JSON. Check its address in the helper's settings.`);
      return json as T;
    }
  }

  return {
    get: (path) => call("GET", path),
    post: (path, body) => call("POST", path, body),
    patch: (path, body) => call("PATCH", path, body),
    all: async <T>(path: string) => {
      const rows: T[] = [];
      let cursor: string | null | undefined;
      for (let page = 0; page < 100; page++) {
        const answer: { items: T[]; next_cursor?: string | null } = await call("GET", `${path}${path.includes("?") ? "&" : "?"}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        rows.push(...answer.items);
        cursor = answer.next_cursor;
        if (!cursor) return rows;
      }
      throw new Error(`Ziffr of "${name}" has more than 10,000 rows at ${path.split("?")[0]}: nothing was compared.`);
    },
  };
}
