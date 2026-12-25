// Counts what each page asks the database, for scripts/page-reads.mjs. Loaded before the built app, never part of it:
// NODE_OPTIONS="--import <this file>" with ZIFFR_PAGE_READS_FILE set. One line per page request: its path and how often it
// asked for what (the table and the names of its filters; never a value, so the file holds nothing of anyone).
import { AsyncLocalStorage } from "node:async_hooks";
import { appendFileSync } from "node:fs";
import http from "node:http";

const file = process.env.ZIFFR_PAGE_READS_FILE;
if (file) {
  const request = new AsyncLocalStorage();
  const realFetch = globalThis.fetch;
  globalThis.fetch = function countedFetch(input, init) {
    const reads = request.getStore();
    if (reads) {
      const url = new URL(typeof input === "string" ? input : (input?.url ?? String(input)));
      const what = `${url.pathname.replace("/rest/v1/", "")} by ${[...url.searchParams.keys()].filter((k) => k !== "select" && k !== "order").join(", ") || "nothing"}`;
      reads.set(what, (reads.get(what) ?? 0) + 1);
    }
    return realFetch(input, init);
  };
  const realEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function countedEmit(event, req, res) {
    if (event !== "request" || /^\/(_next|api)\//.test(req.url)) return realEmit.apply(this, arguments);
    const reads = new Map();
    res.on("close", () => {
      const all = [...reads].sort((a, b) => b[1] - a[1]);
      appendFileSync(file, JSON.stringify({ path: req.url, status: res.statusCode, reads: all.reduce((sum, [, n]) => sum + n, 0), most: all.slice(0, 15) }) + "\n");
    });
    return request.run(reads, () => realEmit.apply(this, arguments));
  };
}
