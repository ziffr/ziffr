// What a dashboard's Front page sends a browser, against the real database (GLOSSARY: Edition; spec 0074): only what its
// viewer may see and only what the page draws.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { frontPage } from "./front-page";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 74).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

const MONTHS = Array.from({ length: 15 }, (_, i) => new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10));
const LAST = MONTHS[14];

describe("a dashboard's Front page", () => {
  it("sends the viewer only what the page draws", async () => {
    const w = await workspace("Front pages");
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const sara = await w.person("owner");
    const mia = await w.person("member");
    const ben = await w.person("member");
    const nobody = await w.person("member");
    const as = { sara: w.actor(sara, "owner"), mia: w.actor(mia, "member"), nobody: w.actor(nobody, "member") };
    const withValues = async (name: string, values: number[], over: Record<string, unknown> = {}) => {
      const m = await w.metric(sara, { name, ...over });
      for (const [i, v] of values.entries()) await w.value(m.id, MONTHS[i], v, sara);
      return m;
    };
    const steady = Array.from({ length: 14 }, (_, i) => 100 + i * 2);
    const sales = await withValues("Sales", [...steady, 160], { target_min: 120 });
    const visits = await withValues("Visits", [...steady, 128]);
    // Asked of Ben, and without a value for the newest month.
    const late = await withValues("Late", steady);
    await w.token(late.id, ben);
    // Shared with nobody: on the dashboard, but Mia must learn nothing of it.
    const hidden = await withValues("Hidden number", [...steady, 900]);
    const dashboard = await createDashboard(as.sara, "Month");
    for (const m of [sales, visits, late]) await placeWidget(as.sara, dashboard, { type: "metric", id: m.id });
    await share(as.sara, "dashboard", dashboard, mia, "viewer");
    await share(as.sara, "dashboard", dashboard, ben, "viewer");
    await placeWidget(as.sara, dashboard, { type: "metric", id: hidden.id });
    expect((await db().from("shares").delete().eq("workspace_id", w.id).eq("object_type", "metric").eq("object_id", hidden.id)).error).toBeNull();

    await expect(frontPage(as.nobody, dashboard)).rejects.toBeInstanceOf(Forbidden);

    const page = await frontPage(as.mia, dashboard);
    expect(page.lead).toMatchObject({ metric: sales.id, value: { period: LAST, text: "160", sender: expect.any(String), standing: { good: true } } });
    // Twelve periods before the page's and the page's own.
    expect(page.lead!.points).toHaveLength(13);
    expect(page.briefs.flatMap((b) => b.points)).toEqual([]);
    expect(page.chartData.metrics.map((m) => m.id)).toEqual([sales.id]);
    expect(Object.keys(page.chartData.series)).toEqual([sales.slug]);
    expect(page.chartData.series[sales.slug]).toHaveLength(13);
    expect(page.awaited).toMatchObject([{ metric: late.id, offer: null, asked: [expect.any(String)] }]);
    expect((await frontPage(w.actor(ben, "member"), dashboard)).awaited[0].offer).toMatchObject({ metricId: late.id });

    // A period a browser made up shows the newest.
    for (const period of ["2031-01-01", "x", ["2025-01-01"]]) expect((await frontPage(as.mia, dashboard, { period })).label).toBe(page.label);
    const earlier = await frontPage(as.mia, dashboard, { period: page.older!.period });
    expect(earlier.newer).toMatchObject({ period: null });

    // A value waiting for Approval is not scored, wears its mark and is drawn in no chart.
    expect((await db().from("period_states").insert({ workspace_id: w.id, metric_id: sales.id, period_start: LAST, state: "approval" })).error).toBeNull();
    const held = await frontPage(as.mia, dashboard);
    const row = held.table.find((e) => e.metric === sales.id)!;
    expect(row).toMatchObject({ headline: null, notScored: "Not scored: not approved yet", value: { waiting: "unapproved" } });
    expect(row.points.map((p) => p.period)).not.toContain(LAST);
  }, 120_000);
});
