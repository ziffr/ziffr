// Goals widgets in one request (goals-batch.ts; GLOSSARY: Goals overview, Rating, Check-in status): the batch gives each widget exactly the answer the widget's own
// function gives alone, for an Owner and for a Member who sees only some Ratings, and a Rating the Member may not see is in none of the answers.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { checkInStatus } from "./check-in-status";
import { goalsBatch, MAX_BATCH } from "./goals-batch";
import { goalsBelowTarget } from "./goals-below-target";
import { goalsChanges } from "./goals-changes";
import { goalsHeatmap } from "./goals-heatmap";
import { goalsOverview } from "./goals-overview";
import { goalsThenNow } from "./goals-then-now";
import { thenNowScaleKey } from "./goals-then-now-rollup";
import { createMetric } from "./metrics";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const owner = w.actor(sara);
  const made = [];
  for (const name of ["Delivery", "Quality", "Morale", "Secret reorganisation"]) made.push(await createMetric(owner, { name, kind: "rating", scalePreset: "1-5" } as never, effects));
  const rows = made.flatMap((m, i) => [0, 1, 2, 3, 4, 5].map((k) => ({ metric_id: m.id, period_start: new Date(Date.UTC(2026, 10, 2) + k * 7 * 864e5).toISOString().slice(0, 10), value: 1 + ((i + k) % 5), submitter_id: null, source: "api", workspace_id: w.id })));
  const { error } = await db().from("observations").insert(rows);
  expect(error).toBeNull();
  for (const m of made.slice(0, 3)) await w.share(m.id, ben);
  const first = made[0] as unknown as { scale: never; polarity: never };
  return { owner, ben: w.actor(ben, "member"), made, key: thenNowScaleKey(first.scale, first.polarity)! };
}

describe("goalsBatch", () => {
  it("answers each widget as the widget's own read does, for an Owner and for a Member who sees some Ratings", async () => {
    const t = await setup();
    for (const actor of [t.owner, t.ben]) {
      const all = { ratingSource: "all" };
      const chosen = { metricIds: t.made.map((m) => m.id) };
      const asks = [
        { kind: "goals-overview", ...all }, { kind: "goals-changes", ...all }, { kind: "goals-below-target", ...all }, { kind: "goals-check-ins", ...all },
        { kind: "goals-then-now", ...all, scaleKey: t.key }, { kind: "goals-heatmap", ...all, period: "week" },
        { kind: "goals-overview", ...chosen }, { kind: "goals-changes", ...chosen }, { kind: "goals-then-now", ...chosen, scaleKey: t.key },
      ];
      const alone = await Promise.all([
        goalsOverview(actor, all), goalsChanges(actor, all), goalsBelowTarget(actor, all), checkInStatus(actor, all),
        goalsThenNow(actor, { ...all, scaleKey: t.key }), goalsHeatmap(actor, { ...all, period: "week" }),
        goalsOverview(actor, chosen), goalsChanges(actor, chosen), goalsThenNow(actor, { ...chosen, scaleKey: t.key }),
      ]);
      const batched = await goalsBatch(actor, asks);
      expect(batched).toEqual(alone.map((facts) => ({ facts })));
    }
    // The Member never sees the Rating that was not shared, in any answer.
    const seen = await goalsBatch(t.ben, [{ kind: "goals-overview", ratingSource: "all" }, { kind: "goals-heatmap", ratingSource: "all" }, { kind: "goals-then-now", ratingSource: "all", scaleKey: t.key }]);
    expect(JSON.stringify(seen)).not.toContain("Secret");
    expect(JSON.stringify(seen)).toContain("Delivery");
  });

  it("refuses an ask for something that is no Goals widget, too many asks, or an id that is no whole number, without taking the other widgets down", async () => {
    const t = await setup();
    await expect(goalsBatch(t.owner, [{ kind: "series" }])).rejects.toBeInstanceOf(Forbidden);
    await expect(goalsBatch(t.owner, [{ kind: "toString" }])).rejects.toBeInstanceOf(Forbidden);
    await expect(goalsBatch(t.owner, "all")).rejects.toBeInstanceOf(Forbidden);
    await expect(goalsBatch(t.owner, Array.from({ length: MAX_BATCH + 1 }, () => ({ kind: "goals-overview" })))).rejects.toBeInstanceOf(Forbidden);
    const [bad, good] = await goalsBatch(t.owner, [{ kind: "goals-overview", metricIds: ["1; drop"] }, { kind: "goals-overview", ratingSource: "all" }]);
    expect(bad).toEqual({ error: "refused" });
    expect(good).toHaveProperty("facts");
  });
});
