// Hierarchy cells (GLOSSARY: Hierarchy cell; spec 0131): ordinary reads leave a marked Metric out, asking brings it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allSeriesFor, metricSeriesFor } from "./access";
import { Forbidden, Refused } from "./actor";
import { getMetric, listMetrics } from "./api";
import { setMetricCells } from "./metric-cells";
import { search } from "./search";
import { workspace } from "./test/db-fixtures";
import { getMetrics, getOrdinaryMetrics } from "./workspace-data";

describe("Hierarchy cells in ordinary reads", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: string, member: string;
  let ids: { plain: number; cell: number; other: number; sum: number };
  const slugs = { plain: "", cell: "", other: "", sum: "" };

  const run = Date.now().toString(36);

  beforeAll(async () => {
    w = await workspace();
    owner = await w.person("owner");
    member = await w.person("member");
    const made = {
      plain: await w.metric(owner, { name: "Turnover plain", slug: `plain-${run}` }),
      cell: await w.metric(owner, { name: "Turnover cell north", slug: `north-${run}` }),
      other: await w.metric(owner, { name: "Turnover cell south", slug: `south-${run}` }),
    };
    const sum = await w.metric(owner, { name: "Turnover sum", formula: `{${made.cell.slug}} + {${made.other.slug}}` });
    ids = { plain: made.plain.id, cell: made.cell.id, other: made.other.id, sum: sum.id };
    Object.assign(slugs, { plain: made.plain.slug, cell: made.cell.slug, other: made.other.slug, sum: sum.slug });
    await w.value(made.cell.id, "2026-11-01", 4);
    await w.value(made.other.id, "2026-11-01", 6);
    await setMetricCells(w.actor(owner, "owner"), [ids.cell, ids.other], true);
  });
  afterAll(async () => { await w.cleanup(); });

  it("leaves cells out of the list, Search and the API, and keeps them in records", async () => {
    const actor = w.actor(owner, "owner");
    const only = await w.metric(owner, { name: "Turnover lonely cell" });
    await setMetricCells(actor, [only.id], true);
    expect((await getOrdinaryMetrics(w.id)).map((m) => m.id)).not.toContain(only.id);
    expect((await allSeriesFor(actor)).metrics.map((m) => m.id)).not.toContain(only.id);
    expect(JSON.stringify(await search(actor, "lonely"))).not.toContain(only.slug);
    expect((await listMetrics(actor, { limit: 100 })).items.map((m) => m.slug)).not.toContain(only.slug);
    expect((await listMetrics(actor, { limit: 100, includeCells: true })).items.map((m) => m.slug)).toContain(only.slug);
    expect((await getMetrics(w.id)).map((m) => m.id)).toContain(only.id);
  });

  it("brings a cell asked for by id, slug or what the person submits to", async () => {
    const actor = w.actor(owner, "owner");
    expect((await getOrdinaryMetrics(w.id, { ids: [ids.cell] })).map((m) => m.id)).toContain(ids.cell);
    expect((await getOrdinaryMetrics(w.id, { slugs: [slugs.cell, "a,b)"] })).map((m) => m.id)).toContain(ids.cell);
    expect((await getMetric(actor, slugs.cell)).slug).toBe(slugs.cell);
    expect((await metricSeriesFor(actor, slugs.cell)).series[slugs.cell]?.map((p) => p.value)).toContain(4);
    await w.token(ids.cell, member);
    expect((await getOrdinaryMetrics(w.id, { submits: member })).map((m) => m.id)).toContain(ids.cell);
  });

  it("brings the cells an ordinary calculated Metric is worked out from", async () => {
    const out = await allSeriesFor(w.actor(owner, "owner"));
    expect(out.metrics.map((m) => m.id)).toEqual(expect.arrayContaining([ids.sum, ids.cell, ids.other]));
    expect(out.series[slugs.sum]?.map((p) => p.value)).toContain(10);
  });

  it("is set only by an Owner or Admin, with real ids of Metrics they see", async () => {
    await expect(setMetricCells(w.actor(member, "member"), [ids.plain], true)).rejects.toThrow(Forbidden);
    await expect(setMetricCells(w.actor(owner, "owner"), [ids.plain, 999999999], true)).rejects.toThrow(Forbidden);
    await expect(setMetricCells(w.actor(owner, "owner"), ["1" as unknown as number], true)).rejects.toThrow(Refused);
    expect((await getOrdinaryMetrics(w.id)).map((m) => m.id)).toContain(ids.plain);
  });
});
