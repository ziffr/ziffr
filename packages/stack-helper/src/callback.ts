// The stack helper's return address for a Feed claim (spec 0142, ticket #3811; GLOSSARY: Feed Proposal): Ziffr's confirm
// page links to http://127.0.0.1:<port>/ziffr-feed with the one-time code. The path is Ziffr's, fixed. It listens on this
// machine only, for a limited time, and takes nothing but that one request. The code stays in memory.
import { createServer } from "node:http";

/** A code as it can be typed or carried: letters, digits and hyphens. */
export const CODE_SHAPE = /^[A-Za-z0-9 -]{20,80}$/;
// How many proposals' codes are held before the helper knows which one it claims.
const MAX_HELD = 5;

/** The listener and what it has received. */
export type Callback = {
  port: number;
  readonly closed: boolean;
  /** The code received for a proposal, waiting up to `ms` for it or until `signal` ends the wait. */
  wait(proposal: number, ms: number, signal?: AbortSignal): Promise<string | undefined>;
  /** Forgets a proposal's code, after Ziffr refused it. */
  drop(proposal: number): void;
  close(): void;
};

const PAGE = "<!doctype html><meta charset=utf-8><title>Ziffr stack helper</title><p>The stack helper has the code. You can close this tab.</p>";

/** Listens on a free port of 127.0.0.1 and closes itself after `ttlMs`. */
export async function listen(ttlMs: number): Promise<Callback> {
  const codes = new Map<number, string>();
  const waiting = new Set<() => void>();
  let closed = false;
  let port = 0;
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const proposal = Number(url.searchParams.get("proposal"));
    const code = url.searchParams.get("code") ?? "";
    const right = request.method === "GET" && url.pathname === "/ziffr-feed" && request.headers.host === `127.0.0.1:${port}`
      && Number.isSafeInteger(proposal) && proposal > 0 && CODE_SHAPE.test(code) && (codes.has(proposal) || codes.size < MAX_HELD);
    response.writeHead(right ? 200 : 404, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", connection: "close" });
    response.end(right ? PAGE : "");
    if (!right) return;
    codes.set(proposal, code);
    for (const wake of waiting) wake();
  });
  await new Promise<void>((done, failed) => {
    server.once("error", failed);
    server.listen(0, "127.0.0.1", done);
  });
  port = (server.address() as { port: number }).port;
  server.unref();
  const close = () => {
    if (closed) return;
    closed = true;
    codes.clear();
    server.close();
    server.closeAllConnections();
    for (const wake of waiting) wake();
  };
  setTimeout(close, ttlMs).unref();
  return {
    port,
    get closed() {
      return closed;
    },
    wait: (proposal, ms, signal) => new Promise((done) => {
      const finish = () => {
        clearTimeout(timer);
        waiting.delete(look);
        signal?.removeEventListener("abort", finish);
        done(codes.get(proposal));
      };
      const look = () => {
        if (closed || codes.has(proposal)) finish();
      };
      const timer = setTimeout(finish, ms);
      waiting.add(look);
      signal?.addEventListener("abort", finish);
      look();
    }),
    drop: (proposal) => void codes.delete(proposal),
    close,
  };
}
