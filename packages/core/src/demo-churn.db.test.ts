// The demo's Churn rate follows the support tickets of two months before (issue 2493; GLOSSARY: Demo Mode): the months the history does not
// write itself are set by migration 20271246000000, run by `prototype_seed_history`, the function every seeder of the demo calls.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";

/** A demo Metric's values by month. */
async function monthly(slug: string): Promise<Map<string, number>> {
  const metric = (await db().from("metrics").select("id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("slug", slug).single().throwOnError()).data!.id;
  const rows = (await db().from("observations").select("period_start, value").eq("metric_id", metric).order("created_at").order("id").throwOnError()).data!;
  return new Map(rows.map((r) => [String(r.period_start), Number(r.value)]));
}

/** `month` moved back by two months. */
function twoBefore(month: string): string {
  const d = new Date(`${month}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 2);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"].map((m) => `${m}-01`);

beforeAll(async () => {
  expect((await db().rpc("demo_reset", { min_gap: "0 seconds" })).error).toBeNull();
  expect((await db().rpc("prototype_seed_history")).error).toBeNull();
}, 120_000);

describe("the demo's Churn rate", () => {
  it("follows the tickets of two months before in the last thirteen months, but for the landing example", async () => {
    const [churn, tickets] = [await monthly("churn-rate"), await monthly("support-tickets")];
    for (const month of MONTHS) {
      // The same line as the history's, within the wobble (0.15 at most) and the rounding to one decimal.
      const line = 3 + 0.012 * (tickets.get(twoBefore(month))! - 330);
      expect(Math.abs(churn.get(month)! - line), month).toBeLessThanOrEqual(0.2);
    }
    expect(churn.get("2026-03-01")).toBe(3.1);
  });

  it("stays the same when the history is seeded again", async () => {
    const before = await monthly("churn-rate");
    expect((await db().rpc("prototype_seed_history")).error).toBeNull();
    expect(await monthly("churn-rate")).toEqual(before);
  });
});
