// The Cohort Grid against the real database (GLOSSARY: Cohort Grid; spec 0117): it reads one Metric's Breakdown through the
// ordinary canvas data, so a viewer who may not see the Metric gets none of its rows.
import { afterEach, describe, expect, it } from "vitest";
import { getCanvasData } from "./access";
import { cohortFigures } from "./cohort-figures";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

describe("what a viewer is given for a Cohort Grid's Breakdown", () => {
  it("hands the start-period rows to the owner and a person with a Share, and nothing to a person without one or a Guest", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const eve = await w.person("member"); const gus = await w.person("guest");
    const m = await w.metric(sara, { period: "month" });
    const starts = ["2026-04-01", "2026-05-01", "2026-06-01"];
    for (const [i, period] of starts.entries()) {
      const obs = await w.value(m.id, period, 100);
      const rows = starts.slice(0, i + 1).map((s, j) => ({ observation_id: obs, label: s.slice(0, 7), value: 100 - 10 * (i - j), position: j, workspace_id: w.id }));
      const { error } = await db().from("breakdown_rows").insert(rows);
      expect(error).toBeNull();
    }
    await w.share(m.id, ben);
    const grid = async (p: string) => {
      const d = await getCanvasData(w.id, p);
      const metric = d.metrics.find((x) => x.id === m.id);
      return { d, metric, f: metric ? cohortFigures({ name: metric.name, span: metric.period, yearStart: 1, unit: metric.unit, byPeriod: d.breakdowns[m.id] ?? {}, today: "2026-06-20", label: (s) => s.slice(0, 7) }) : null };
    };
    const owner = await grid(sara);
    expect(owner.f && owner.f.ok && owner.f.rows.length).toBe(3);
    const shared = await grid(ben);
    expect(shared.f && shared.f.ok && shared.f.rows.length).toBe(3);
    // No Share: no Metric, no rows, and the Metric's name appears nowhere in what is handed over.
    for (const p of [eve, gus]) {
      const none = await grid(p);
      expect(none.metric).toBeUndefined();
      expect(none.d.breakdowns[m.id]).toBeUndefined();
      expect(JSON.stringify(none.d)).not.toContain(m.slug);
      expect(JSON.stringify(none.d.breakdowns)).not.toContain("2026-04");
    }
  });
});
