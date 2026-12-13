// The suggestions route (GLOSSARY: Showcase Key, Showcase Partner) with real requests against the local database: a key that is not a
// Partner's own standard key gets nothing, so does a server without a usable file, and only checked fields leave. All entries are made-up fixtures.
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeShowcaseKey } from "@ziffr/core/showcase-keys";
import { KPI_FILE_SETTING } from "@ziffr/core/showcase-kpis";
import { showcasePartners } from "@ziffr/core/test/showcase-fixtures";
import { GET } from "./route";

const entry = (name: string, more: Record<string, unknown> = {}) => ({ industry: "retail", useType: "project", function: "sales", name, unit: "count", goodDirection: "up", calculated: false, formula: "", source: "seed", agreed: 0, accepted: 0, changed: 0, ...more });
const ENTRIES = [
  entry("fakekpi one", { secretNote: "fakenote" }),
  entry("fakekpi two", { function: "finance" }),
  entry("fakekpi too few", { source: "interviews", agreed: 2 }),
  entry("fakekpi elsewhere", { industry: "energy" }),
  entry("fakekpi broken", { agreed: "many" }),
];
const QUERY = "industry=retail&useType=project";
const NO_USE_TYPE = "industry=retail";
const get = (secret: string, query = QUERY) => GET(new Request(`http://ziffr.test/api/showcase/v1/kpis?${query}`, { headers: { authorization: `Bearer ${secret}`, "x-forwarded-for": "198.51.100.11" } }), undefined);
const names = async (res: Response) => ((await res.json()) as { kpis: { name: string }[] }).kpis.map((k) => k.name);
const dir = mkdtempSync(join(tmpdir(), "kpis-"));
const file = (name: string, content: string) => { const p = join(dir, name); writeFileSync(p, content); return p; };
const good = file("kpis.json", JSON.stringify({ version: 1, entries: ENTRIES }));
let fx: Awaited<ReturnType<typeof showcasePartners>>;
const hops = process.env.ZIFFR_PROXY_HOPS;

beforeAll(async () => {
  process.env.ZIFFR_PROXY_HOPS = "1";
  fx = await showcasePartners();
});
afterAll(async () => {
  await fx.setSetting(KPI_FILE_SETTING, null);
  await fx.cleanup();
  if (hops === undefined) delete process.env.ZIFFR_PROXY_HOPS; else process.env.ZIFFR_PROXY_HOPS = hops;
});

describe("GET /api/showcase/v1/kpis", () => {
  it("answers a Partner's own key with the fitting entries, checked fields only", async () => {
    await fx.setSetting(KPI_FILE_SETTING, good);
    const key = await makeShowcaseKey(fx.A.admin, { name: "kpis" });
    const res = await get(key.secret);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.clone().text();
    expect(await names(res)).toEqual(["fakekpi one", "fakekpi two"]);
    expect(text).not.toContain("fakenote");
    expect(await names(await get(key.secret, `${QUERY}&function=finance`))).toEqual(["fakekpi two"]);
    expect((await get(key.secret, NO_USE_TYPE)).status).toBe(400);
    expect((await get(key.secret, `${QUERY}&function=nope`)).status).toBe(400);
  });

  it("gives a key that is not a Partner's own, or no key, nothing", async () => {
    await fx.setSetting(KPI_FILE_SETTING, good);
    const pipeline = await makeShowcaseKey(fx.A.admin, { name: "kpis-ci" });
    await fx.makeEphemeral(pipeline.id);
    expect(await (await get(pipeline.secret)).json()).toEqual({ kpis: [] });
    const wrong = await get(["zsk", "fakekey00000", "x".repeat(43)].join("_"));
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).not.toContain("fakekpi");
  });

  it("answers an empty list, with no reason, for no file and for one it cannot use", async () => {
    const key = await makeShowcaseKey(fx.A.admin, { name: "kpis-none" });
    const link = join(dir, "link.json");
    symlinkSync(good, link);
    for (const value of [null, join(dir, "nothing.json"), file("bad.json", "not json"), link]) {
      await fx.setSetting(KPI_FILE_SETTING, value);
      const res = await get(key.secret);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ kpis: [] });
    }
  });
});
