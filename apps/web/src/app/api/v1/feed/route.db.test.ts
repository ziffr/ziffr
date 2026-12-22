// GET /api/v1/feed over HTTP (spec 0012, spec 0130): the Feed's Metrics with the figure a person set for this Feed under Who submits,
// `null` when none, and never another Feed's. The rules themselves are proven in packages/core feed-figures.db.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { addFeedToMetric, createFeed, createFeedKey, setFeedFigure } from "@ziffr/core/feeds";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { GET } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const get = (secret: string) => GET(new Request("http://ziffr.test/api/v1/feed", { headers: { authorization: `Bearer ${secret}` } }), {} as never);

async function feedOn(w: Awaited<ReturnType<typeof workspace>>, sara: string, metricId: number, name: string) {
  const { id } = await createFeed(w.actor(sara), name);
  await addFeedToMetric(w.actor(sara), metricId, id);
  const { secret } = await createFeedKey(w.actor(sara), id, { name: "k", expiresOn: inDays(30) });
  return { id, secret };
}

describe("GET /api/v1/feed: the figure", () => {
  it("is null until a person sets it, then the text, for this Feed's key only", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const m = await w.metric(sara, { sources: ["web_form", "api"] });
    const crm = await feedOn(w, sara, m.id, "CRM");
    const warehouse = await feedOn(w, sara, m.id, "Warehouse");
    const first = await (await get(crm.secret)).json();
    expect(first.metrics.items.map((i: { figure: unknown }) => i.figure)).toEqual([null]);
    await setFeedFigure(w.actor(sara), m.id, crm.id, "closed:owner=1234567");
    const res = await get(crm.secret);
    expect(res.status).toBe(200);
    expect((await res.json()).metrics.items[0]).toMatchObject({ slug: m.slug, figure: "closed:owner=1234567" });
    // Another Feed on the same Metric reads its own, which is none.
    expect((await (await get(warehouse.secret)).json()).metrics.items[0].figure).toBeNull();
  });
});
