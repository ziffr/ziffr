// The seed and timing script of spec 0131 (GLOSSARY: Metric, Workspace): a Workspace with a tree of Hierarchy cells, and
// how long the reads behind the main pages take without and with them. It is a database test only so that it runs like
// one; it is skipped unless ZIFFR_TIMING is set, and docs/specs/0131-hierarchies.md says how to run it:
//   ZIFFR_TIMING=1 ZIFFR_TIMING_CELLS=1300 pnpm --filter @ziffr/core exec vitest run --config vitest.db.config.ts src/large-workspace.timing.db.test.ts
// Seeded without any randomness that changes a figure: the same arguments give the same Workspace.
import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { insertSealed } from "./sealed-columns";
import { allSeriesFor, getCanvasData, metricSeriesFor } from "./access";
import { alertChoices } from "./alerts";
import { metricSetupFor } from "./metric-setup";
import { whoCanBeAsked } from "./questions";
import { recordingOffers } from "./record-own-value";
import { tagSight } from "./tag-sight";
import { totalsCounting } from "./total-page";
import { endTrialNow } from "./trial-end";
import { undoOfferList } from "./undo-offer";
import { periodValueNotes } from "./value-notes";
import { registerRequestMemo } from "./workspace-row";
import { getMetric, listMetrics } from "./api";
import { keyNumbers } from "./home-key-numbers";
import { stuckWithOthers } from "./home-stuck";
import { worthALook } from "./home-worth-a-look";
import { metricListMarks } from "./metric-list-marks";
import { scheduleAroundToday } from "./schedule-now";
import { search } from "./search";
import { ordinaryTagSight } from "./tag-sight";
import { waitingForYou } from "./waiting-for-you";
import { workspace } from "./test/db-fixtures";

const ON = Boolean(process.env.ZIFFR_TIMING);
/** Hierarchy cells added to the Workspace; 4000 is 1,000 items with 4 numbers each. */
const CELLS = Number(process.env.ZIFFR_TIMING_CELLS ?? 1300);
const ORDINARY = Number(process.env.ZIFFR_TIMING_ORDINARY ?? 100);
const WEEKS = Number(process.env.ZIFFR_TIMING_WEEKS ?? 156);
const RUNS = Number(process.env.ZIFFR_TIMING_RUNS ?? 5);
const LEVELS = 12;
const NUMBERS = ["Revenue", "Orders", "Visits", "Complaints"];

/** The Monday `back` weeks before 2026-12-07, a fixed day so that two runs seed the same periods. */
const monday = (back: number) => new Date(Date.UTC(2026, 11, 7) - back * 7 * 86_400_000).toISOString().slice(0, 10);

/** The parent of item i of a tree of `items` with LEVELS levels: items 0..11 are one chain (so every level exists), the
 * rest hang under them in turn. */
const parentOf = (i: number) => (i === 0 ? -1 : i < LEVELS ? i - 1 : Math.floor((i - LEVELS) / 8) % (LEVELS - 1));

const itemPath = (i: number): string => (i === 0 ? "Group" : `${parentOf(i) <= 0 ? "" : `${parentOf(i)}.`}Item ${i}`);

async function seedMetrics(ws: string, owner: string, submitter: string, count: number, nameOf: (i: number) => string, over: Record<string, unknown>, weeks: number) {
  for (let from = 0; from < count; from += 100) {
    const n = Math.min(100, count - from);
    const made = await insertSealed("metrics", ws, Array.from({ length: n }, (_, k) => ({
      slug: `${over.period === "week" ? "cell" : "plain"}-${from + k}`, name: nameOf(from + k), description: `Seeded for timing, number ${from + k}.`,
      owner_id: owner, unit: "", format: "number", decimals: 0, submission_rule: "overwrite", polarity: "higher", sources: ["web_form"], ...over,
    })));
    const ids = made.map((m) => Number(m.id));
    const { error } = await db().from("tokens").insert(ids.map((id) => ({ code: `tk-timing-${ws.slice(0, 8)}-${id}`, metric_id: id, submitter_id: submitter })));
    expect(error).toBeNull();
    const values = ids.flatMap((id, k) => Array.from({ length: weeks }, (_, w) => ({
      metric_id: id, period_start: over.period === "week" ? monday(w) : new Date(Date.UTC(2026, 11 - w, 1)).toISOString().slice(0, 10),
      value: 100 + ((from + k) % 37) + (w % 11), submitter_id: submitter, source: "api",
    })));
    for (let at = 0; at < values.length; at += 1000) expect((await db().from("observations").insert(values.slice(at, at + 1000).map((v) => ({ ...v, workspace_id: ws })))).error).toBeNull();
  }
}

// What React's cache is to a page render: each read kept until the next request begins.
let request = 0;
registerRequestMemo((fn) => {
  const kept = new Map<string, ReturnType<typeof fn>>();
  return (...args) => {
    const key = JSON.stringify([request, ...args]);
    if (!kept.has(key)) kept.set(key, fn(...args));
    return kept.get(key) as ReturnType<typeof fn>;
  };
});

const done: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const f of done) await f(); }, 600_000);

describe.skipIf(!ON)("timing of a large Workspace", () => {
  it("times the main pages' reads without and with Hierarchy cells", { timeout: 850_000 }, async () => {
    const w = await workspace("Large Workspace");
    done.push(w.cleanup);
    const owner = await w.person("owner");
    const lead = await w.person("admin");
    const sender = await w.person("member");
    const actor = w.actor(owner);
    await seedMetrics(w.id, owner, sender, ORDINARY, (i) => `Plain revenue ${i}`, { period: "month" }, 36);
    const { data: first } = await db().from("metrics").select("id, slug").eq("workspace_id", w.id).order("id").limit(6);
    const shown = (first ?? []).map((m) => Number(m.id));
    const slug = String(first![0].slug);

    const reads: [string, () => Promise<unknown>][] = [
      ["Home: waiting for you", () => waitingForYou(actor)],
      ["Home: key numbers", () => keyNumbers(actor)],
      ["Home: stuck with others", () => stuckWithOthers(actor)],
      ["Home: worth a look", () => worthALook(actor)],
      ["Metrics list: series", () => allSeriesFor(actor, { points: 30 })],
      ["Metrics list: marks", () => metricListMarks(actor)],
      ["Metrics list: tags", () => ordinaryTagSight(actor)],
      ["Search", () => search(actor, "revenue")],
      ["Dashboard (6 Metrics)", () => getCanvasData(w.id, owner, { seriesOf: shown })],
      ["Metric page: series", () => metricSeriesFor(actor, slug)],
      // The reads of the Metric page that each load the Workspace's Metrics, as one render makes them.
      ["Metric page: its reads", async () => {
        const id = shown[0];
        await Promise.all([metricSeriesFor(actor, slug), whoCanBeAsked(actor, id, [sender]), tagSight(actor), metricSetupFor(actor, id), totalsCounting(actor, id),
          periodValueNotes(actor, id, monday(0).slice(0, 8) + "01"), undoOfferList(actor, id), recordingOffers(actor, [id]), alertChoices(actor, id)]);
      }],
      ["Schedule", () => scheduleAroundToday(actor)],
      ["API: list Metrics", () => listMetrics(actor, { limit: 50 })],
      ["API: one Metric", () => getMetric(actor, slug)],
    ];
    const time = async () => {
      const out: number[] = [];
      for (const [, read] of reads) {
        request++; await read(); // warm
        const ms: number[] = [];
        for (let i = 0; i < RUNS; i++) { request++; const t = performance.now(); await read(); ms.push(performance.now() - t); }
        out.push(ms.sort((a, b) => a - b)[Math.floor(RUNS / 2)]);
      }
      return out;
    };

    const without = await time();
    // A code base from before the mark has no column: the cells are then ordinary Metrics, which is the "before" figure.
    const marked = !(await db().from("metrics").select("hierarchy_cell").eq("workspace_id", w.id).limit(1)).error;
    const t0 = performance.now();
    await seedMetrics(w.id, lead, sender, CELLS, (i) => `${itemPath(Math.floor(i / NUMBERS.length))} ${NUMBERS[i % NUMBERS.length]}`, { period: "week", ...(marked ? { hierarchy_cell: true } : {}) }, WEEKS);
    console.log(`seeded ${CELLS} cells with ${WEEKS} weeks each in ${Math.round((performance.now() - t0) / 1000)}s (marked as cells: ${marked})`);
    const withCells = await time();

    console.log([`| Read (median of ${RUNS}, ms) | ${ORDINARY} Metrics | plus ${CELLS} cells | change |`, "|---|---|---|---|",
      ...reads.map(([name], i) => `| ${name} | ${Math.round(without[i])} | ${Math.round(withCells[i])} | ${Math.round((withCells[i] / without[i] - 1) * 100)} % |`)].join("\n"));

    // Deleting it all through a product path, under the API's time limit (issue #3551): the Workspace ends as a trial.
    expect((await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 3_600_000).toISOString() }).eq("id", w.id)).error).toBeNull();
    const t1 = performance.now();
    await endTrialNow(actor);
    console.log(`deleted as a trial in ${((performance.now() - t1) / 1000).toFixed(1)}s`);
    expect((await db().from("workspaces").select("id").eq("id", w.id).maybeSingle()).data).toBeNull();
  });
});
