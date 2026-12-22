// GET /api/v1/metrics/{slug}/flow over HTTP (spec 0120): asking too often is the API's `rate_limited`, not a server
// fault. What the answer holds is proven in metric-flow.db.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { FLOW_PER_MINUTE } from "@ziffr/core/metric-flow";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { GET } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("GET /api/v1/metrics/{slug}/flow", () => {
  it("answers 429 rate_limited with Retry-After when a key asks too often, and another key is not held back", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ben = await w.person("member");
    const m = await w.metric(ben);
    const key = async (name: string) => (await createAccessKey(w.actor(ben, "member"), { name, scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) })).secret;
    const get = (secret: string) => GET(new Request(`http://ziffr.test/api/v1/metrics/${m.slug}/flow`, { headers: { authorization: `Bearer ${secret}` } }), { params: Promise.resolve({ slug: m.slug }) });
    const looping = await key("Loop");
    for (let i = 0; i < FLOW_PER_MINUTE; i++) expect((await get(looping)).status).toBe(200);
    const refused = await get(looping);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await refused.json()).error.code).toBe("rate_limited");
    expect((await get(await key("Other"))).status).toBe(200);
  });
});
