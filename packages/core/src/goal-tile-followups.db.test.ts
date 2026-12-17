// Follow-ups to the Goal tile (spec 0122, #3238; GLOSSARY: Goal tile, Rating, Snapshot, Deck, Dashboard Template, Pack Draft), against the
// database: a Goal tile of a Snapshot makes no deck slide, a Rating's tile is not told to a person who cannot see the Rating, and the live
// notes are read for many Ratings without losing an entry.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { liveGoalNotes, GOAL_NOTE_LOOKUPS } from "./access";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { keptForm } from "./deck-kept-slides";
import { makeMadeDeckFromSnapshot } from "./deck-write";
import { createMetric } from "./metrics";
import { packDraftOptions } from "./pack-draft-items";
import { share } from "./sharing";
import { openSnapshot, shownForReader, showSnapshot, takeSnapshot } from "./snapshots";
import { dashboardTemplateDraft } from "./templates";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<unknown>)[] = [];
const saved = { drafts: process.env.ZIFFR_PACK_DRAFTS, key: process.env.ZIFFR_SECRETS_KEY };
beforeEach(() => { process.env.ZIFFR_PACK_DRAFTS = "1"; process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved.key === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved.key;
  if (saved.drafts === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = saved.drafts;
}, 120_000);
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };

/** Sara's dashboard with a number widget and a Goal tile of a Rating Sara alone sees; Ben is an Editor of the dashboard. */
async function setup() {
  const w = await workspace("Goal follow-ups");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner"); const ben = await w.person("member");
  const owner = w.actor(sara);
  const rev = await w.metric(sara, { name: "Revenue" });
  await w.value(rev.id, "2026-10-01", 100);
  const rating = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
  await w.share(rev.id, ben);
  const dash = await createDashboard(owner, "Mood board");
  await placeWidget(owner, dash, { type: "metric", id: rev.id });
  await placeWidget(owner, dash, { type: "spec", template: "goal" as never, title: "Secret tile", metricIds: [rating.id] });
  await share(owner, "dashboard", dash, ben, "editor");
  return { w, owner, ben: w.actor(ben, "member"), rev, rating, dash };
}

describe("a Goal tile in a Snapshot", () => {
  it("makes no deck slide: it has no form, and the deck gets only the number widget", async () => {
    const t = await setup();
    const snap = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, { today: "2026-12-10" });
    await showSnapshot(t.owner, snap);
    const shown = await shownForReader(t.owner, snap);
    if (!shown || shown === "deleted") throw new Error("not shown");
    const goal = shown.widgets.find((x) => x.template === "goal")!;
    expect(goal).toBeTruthy();
    expect(keptForm(shown, goal)).toBeNull();
    const deckId = await makeMadeDeckFromSnapshot(t.owner, snap);
    const doc = (await db().from("decks").select("document").eq("id", deckId).single()).data!.document as { slides: { type: string; snapshot?: { part: number } }[] };
    const parts = doc.slides.flatMap((x) => (x.type === "snapshot" && x.snapshot ? [x.snapshot.part] : []));
    expect(parts).not.toContain(goal.id);
    expect(parts.length).toBeGreaterThan(0);
  });
});

describe("a Goal tile in a Dashboard Template draft", () => {
  // A dashboard's Editor sees every Metric on it (the share lends them), so the sight check on a Goal tile's Rating is a second line:
  // it must still ask, because the tile's title goes back in `leftOut` and into the Pack Draft's notes.
  it("is told as left out to who sees its Rating, and its dashboard is offered to a Pack Draft", async () => {
    const t = await setup();
    expect((await dashboardTemplateDraft(t.owner, t.dash)).leftOut).toContain("Secret tile");
    expect((await packDraftOptions(t.owner)).dashboards.map((d) => d.id)).toContain(t.dash);
    expect((await dashboardTemplateDraft(t.ben, t.dash)).leftOut).toContain("Secret tile");
  });
});

describe("the live Goal notes", () => {
  it("keeps every entry, spends no lookup on one without a period, and returns each one's period", async () => {
    const t = await setup();
    const many: Record<number, { note: string | null; period?: string }> = {};
    for (let i = 1; i <= GOAL_NOTE_LOOKUPS + 20; i++) many[900000 + i] = { note: null, period: "2026-10-01" };
    many[1] = { note: null };
    const out = await liveGoalNotes(t.owner, many);
    expect(Object.keys(out).length).toBe(GOAL_NOTE_LOOKUPS + 21);
    expect(out[900001]).toEqual({ note: null, period: "2026-10-01" });
    expect(out[1]).toEqual({ note: null });
  });

  it("is skipped by a caller that discards it", async () => {
    const t = await setup();
    const snap = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, { today: "2026-12-10" });
    const s = await openSnapshot(t.owner, snap, { liveNotes: false });
    expect(Object.values(s.data.goals ?? {}).every((g) => g.note === null)).toBe(true);
  });
});
