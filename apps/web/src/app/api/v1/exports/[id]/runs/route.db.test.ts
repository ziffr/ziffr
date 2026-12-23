// The Export Run routes over HTTP (spec 0132, ticket #3517; GLOSSARY: Export Run, Access Key): the answers, the bytes and
// headers of a file, the same 404 for everything that may not be read, and that the remote MCP Server cannot reach them.
// The core's rules are proven in api-exports.db.test.ts.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import type { Scope } from "@ziffr/core/actor";
import { runScheduledExportNow } from "@ziffr/core/export-runs";
import { createScheduledExport } from "@ziffr/core/scheduled-exports";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { matchRoute } from "@/lib/api-in-process";
import { GET as LIST } from "./route";
import { GET as LATEST } from "./latest/route";
import { GET as FILE } from "./[run]/files/[name]/route";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const a = w.actor(owner);
  const metric = await w.metric(owner, { name: "Orders" });
  await w.shareWithEveryone(metric.id);
  await w.value(metric.id, "2026-01-01", 7);
  const { id } = await createScheduledExport(a, { name: "Warehouse", schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv", metricIds: [metric.id] });
  await runScheduledExportNow(a, id);
  const key = async (scopes: Scope[] = ["exports:read"]) => (await createAccessKey(a, { name: "BI", scopes, exportId: scopes.includes("exports:read") ? id : undefined, expiresOn: inDays(30) })).secret;
  const request = (path: string, secret?: string) => new Request(`http://ziffr.test/api/v1/exports/${path}`, secret ? { headers: { authorization: `Bearer ${secret}` } } : {});
  const at = <T>(params: T) => ({ params: Promise.resolve(params) });
  return { id, key, request, at };
}

describe("GET /api/v1/exports/{id}/runs", () => {
  it("lists, gives the latest and the exact bytes of a file, uncached", async () => {
    const { id, key, request, at } = await setup();
    const secret = await key();
    const list = await (await LIST(request(`${id}/runs`, secret), at({ id }))).json();
    expect(list.items).toMatchObject([{ number: 1, format: "csv", rows: 1 }]);
    expect((await (await LIST(request(`${id}/runs?after=1`, secret), at({ id }))).json()).items).toEqual([]);
    expect((await LIST(request(`${id}/runs?after=x`, secret), at({ id }))).status).toBe(400);
    const latest = await (await LATEST(request(`${id}/runs/latest`, secret), at({ id }))).json();
    // HEAD requests read no body, so more of them than there are slots must all be answered.
    for (let n = 0; n < 4; n += 1) {
      const head = await FILE(new Request(request(`${id}/runs/1/files/values.csv`, secret), { method: "HEAD" }), at({ id, run: "1", name: "values.csv" }));
      expect([head.status, head.body]).toEqual([200, null]);
    }
    const res = await FILE(request(`${id}/runs/1/files/values.csv`, secret), at({ id, run: "1", name: "values.csv" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, private");
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="values.csv"');
    expect(createHash("sha256").update(Buffer.from(await res.arrayBuffer())).digest("hex")).toBe(latest.files[0].sha256);
  });

  it("answers the same 404 for what may not be read, 403 without the scope, 401 without a key", async () => {
    const { id, key, request, at } = await setup();
    const secret = await key();
    const gone = "00000000-0000-4000-8000-000000000000";
    for (const res of [
      await LIST(request(`${gone}/runs`, secret), at({ id: gone })),
      await LATEST(request(`${gone}/runs/latest`, secret), at({ id: gone })),
      await FILE(request(`${id}/runs/2/files/values.csv`, secret), at({ id, run: "2", name: "values.csv" })),
      await FILE(request(`${id}/runs/x/files/values.csv`, secret), at({ id, run: "x", name: "values.csv" })),
      await FILE(request(`${id}/runs/1/files/other`, secret), at({ id, run: "1", name: "other" })),
    ]) {
      expect(res.status).toBe(404);
      expect((await res.json()).error.message).toBe("Not found.");
    }
    expect((await LIST(request(`${id}/runs`, await key(["metrics:read"])), at({ id }))).status).toBe(403);
    expect((await LIST(request(`${id}/runs`), at({ id }))).status).toBe(401);
  });

  it("is not reachable from the MCP Server's in-process calls", () => {
    expect(matchRoute("exports/x/runs")).toBeNull();
  });
});
