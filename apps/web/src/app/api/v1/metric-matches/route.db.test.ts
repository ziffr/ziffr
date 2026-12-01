// POST /api/v1/metric-matches over HTTP (spec 0077, #1548): key sign-in, both scopes, the body's shape and the
// answer's. What the words find is proven in the core's metric-words.db.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "@ziffr/core/access-keys";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { POST as createMetric } from "../metrics/route";
import { POST } from "./route";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const call = (body: unknown, key?: string) => POST(new Request("http://ziffr.test/api/v1/metric-matches", {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
}), undefined);

async function setup(scopes: ("metrics:read" | "values:submit" | "metrics:write")[] = ["metrics:read", "values:submit"]) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const calories = await w.metric(ben, { name: "Calories", unit: "kcal", period: "day" });
  await w.token(calories.id, ben);
  const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Assistant", scopes, expiresOn: inDays(30) });
  return { key: secret, calories };
}

describe("POST /api/v1/metric-matches", () => {
  it("needs a key with both scopes, and says the same whatever the words", async () => {
    expect((await call({ words: ["calories"] })).status).toBe(401);
    for (const scope of ["metrics:read", "values:submit"] as const) {
      const { key } = await setup([scope]);
      const answers = await Promise.all(["calories", "nothing"].map(async (words) => { const res = await call({ words: [words] }, key); return [res.status, await res.text()]; }));
      expect(answers[0][0]).toBe(403);
      expect(answers[1]).toEqual(answers[0]);
    }
  });
  it("answers one match per set of words, in order", async () => {
    const { key, calories } = await setup();
    const res = await call({ words: ["calories", "nothing"] }, key);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ matches: [
      { words: "calories", metrics: [{ slug: calories.slug, name: "Calories", unit: "kcal", period: "day" }] },
      { words: "nothing", metrics: [] },
    ] });
  });
  it("carries the offer of a new Metric, which the call that creates Metrics takes as it is", async () => {
    const { key } = await setup(["metrics:read", "values:submit", "metrics:write"]);
    const { matches: [match] } = await (await call({ words: ["Weight"] }, key)).json();
    expect(match.offer.text).toContain("Create a new Metric “Weight”?");
    const made = await createMetric(new Request("http://ziffr.test/api/v1/metrics", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ ...match.offer.metric, decimals: 1 }),
    }), undefined);
    expect(made.status, await made.clone().text()).toBe(201);
    const { matches: [after] } = await (await call({ words: ["Weight"] }, key)).json();
    expect(after).not.toHaveProperty("offer");
    expect(after.metrics.map((m: { name: string }) => m.name)).toEqual(["Weight"]);
  });
  it("answers 400 for a body of another shape", async () => {
    const { key } = await setup();
    for (const body of [{}, { words: [] }, { words: ["x".repeat(201)] }, { words: Array(51).fill("a") }, { words: ["a"], q: "a" }])
      expect((await call(body, key)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
  });
});
