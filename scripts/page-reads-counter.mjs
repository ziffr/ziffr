// Counts what each page asks the database, for scripts/page-reads.mjs. Loaded before the built app, never part of it:
// NODE_OPTIONS="--import <this file>" with ZIFFR_PAGE_READS_FILE set. One line per request of Home, a Metric page or a
// dashboard, and of nothing else (the address of a View Link or a sign-in is a secret): its path and how often it asked for
// what (the table and the names of its filters, never a value). Search words and the like are left out of the path.
import { AsyncLocalStorage } from "node:async_hooks";
import { appendFileSync } from "node:fs";
import http from "node:http";

/** The address as it is written down: only the pages the check opens, with only the two parameters it uses; null for all others. */
function counted(address) {
  if (!URL.canParse(address, "http://app")) return null;
  const url = new URL(address, "http://app");
  if (!/^\/($|metrics(\/|$)|dashboards(\/|$))/.test(url.pathname)) return null;
  const kept = ["tab", "all"].filter((k) => url.searchParams.has(k)).map((k) => `${k}=${encodeURIComponent(url.searchParams.get(k))}`);
  return url.pathname + (kept.length ? `?${kept.join("&")}` : "");
}

/** Whether this is the process reading the stored Installation Settings again, all of them at once, because its copy is a
 * few seconds old (packages/core/src/settings-in-effect.ts). Whichever request comes first then pays for it, so it says
 * something about the clock, not the page, and counting it put a page at its limit over it now and then. A page's own
 * question about one setting (`name=eq.…`) is counted. */
const settingsRefresh = (url) => url.pathname.endsWith("/installation_settings") && (url.searchParams.get("name") ?? "").startsWith("in.");

const file = process.env.ZIFFR_PAGE_READS_FILE;
if (file) {
  const request = new AsyncLocalStorage();
  const realFetch = globalThis.fetch;
  globalThis.fetch = function countedFetch(input, init) {
    const reads = request.getStore();
    const url = reads && new URL(typeof input === "string" ? input : (input?.url ?? String(input)));
    if (reads && !settingsRefresh(url)) {
      const what = `${url.pathname.replace("/rest/v1/", "")} by ${[...url.searchParams.keys()].filter((k) => k !== "select" && k !== "order").join(", ") || "nothing"}`;
      reads.set(what, (reads.get(what) ?? 0) + 1);
    }
    return realFetch(input, init);
  };
  const realEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function countedEmit(event, req, res) {
    const path = event === "request" ? counted(req.url) : null;
    if (!path) return realEmit.apply(this, arguments);
    const reads = new Map();
    res.on("close", () => {
      const all = [...reads].sort((a, b) => b[1] - a[1]);
      appendFileSync(file, JSON.stringify({ path, status: res.statusCode, reads: all.reduce((sum, [, n]) => sum + n, 0), most: all.slice(0, 15) }) + "\n", { mode: 0o600 });
    });
    return request.run(reads, () => realEmit.apply(this, arguments));
  };
}
