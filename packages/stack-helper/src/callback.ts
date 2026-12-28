// The stack helper's return address for a Feed claim (spec 0142, ticket #3811; GLOSSARY: Feed Proposal): Ziffr's confirm
// page links to http://127.0.0.1:<port>/ziffr-feed with the one-time code. The path is Ziffr's, fixed. It listens on this
// machine only, for a limited time, and takes nothing but that one request, opened as a page. Codes stay in memory.
import { createServer, type IncomingMessage } from "node:http";

/** A code as it can be typed or carried: letters, digits and hyphens. */
export const CODE_SHAPE = /^[A-Za-z0-9 -]{20,80}$/;
// How many proposals, and codes of one proposal, are held: beyond that the oldest goes, so the list never fills up.
const MAX_HELD = 5;

/** The listener and what it has received. */
export type Callback = {
  port: number;
  readonly closed: boolean;
  /** Says which proposal is being claimed: from then on only its codes are taken. */
  claiming(proposal: number): void;
  /** The codes received for a proposal, oldest first, waiting up to `ms` for one or until `signal` ends the wait. */
  wait(proposal: number, ms: number, signal?: AbortSignal): Promise<string[]>;
  /** Forgets one code of a proposal, after Ziffr refused it. */
  drop(proposal: number, code: string): void;
  close(): void;
};

const PAGE = "<!doctype html><meta charset=utf-8><title>Ziffr stack helper</title><p>The stack helper has the code. You can close this tab.</p>";

/** Listens on a free port of 127.0.0.1 and closes itself after `ttlMs`. */
export async function listen(ttlMs: number): Promise<Callback> {
  const codes = new Map<number, string[]>();
  const waiting = new Set<() => void>();
  let only: number | undefined;
  let closed = false;
  let port = 0;
  /** The proposal and code of the confirm page's request, or nothing for any other. */
  const read = (request: IncomingMessage) => {
    // The Host first: another name pointed at this machine gets nothing read.
    if (request.headers.host !== `127.0.0.1:${port}` || request.method !== "GET") return undefined;
    // A browser says how it asks: only opening a page counts, not another site's picture or script request.
    const mode = request.headers["sec-fetch-mode"];
    if (mode !== undefined && mode !== "navigate") return undefined;
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const proposal = Number(url.searchParams.get("proposal"));
      const code = url.searchParams.get("code") ?? "";
      const right = url.pathname === "/ziffr-feed" && Number.isSafeInteger(proposal) && proposal > 0 && CODE_SHAPE.test(code) && (only === undefined || only === proposal);
      return right ? { proposal, code } : undefined;
    } catch {
      return undefined;
    }
  };
  const hold = (proposal: number, code: string) => {
    const held = (codes.get(proposal) ?? []).filter((c) => c !== code);
    if (!codes.has(proposal) && codes.size >= MAX_HELD) codes.delete(codes.keys().next().value!);
    codes.set(proposal, [...held, code].slice(-MAX_HELD));
  };
  const server = createServer((request, response) => {
    const got = read(request);
    response.writeHead(got ? 200 : 404, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", connection: "close" });
    response.end(got ? PAGE : "");
    if (!got) return;
    hold(got.proposal, got.code);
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
        done([...(codes.get(proposal) ?? [])]);
      };
      const look = () => {
        if (closed || codes.has(proposal)) finish();
      };
      const timer = setTimeout(finish, ms);
      waiting.add(look);
      signal?.addEventListener("abort", finish);
      look();
    }),
    claiming: (proposal) => void (only = proposal),
    drop: (proposal, code) => {
      const left = (codes.get(proposal) ?? []).filter((c) => c !== code);
      if (left.length) codes.set(proposal, left);
      else codes.delete(proposal);
    },
    close,
  };
}
