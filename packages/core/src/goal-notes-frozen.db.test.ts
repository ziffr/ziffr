// The Goal tile's note in Snapshots and frozen View Links (spec 0122, #3238): a copy keeps the note's period and never its words, so a
// note erased for good is gone from it, a Snapshot never shows a later period's note, and a Guest reads no other person's name in it.
import { afterEach, describe, expect, it } from "vitest";
import { createDashboard, placeWidget, saveDashboardText } from "./dashboards";
import { getCanvasData } from "./access";
import { createMetric } from "./metrics";
import { share } from "./sharing";
import { deleteSnapshot, openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { deleteValueNoteForGood, periodValueNotes } from "./value-notes";
import { db } from "./db";
import { dashboardEdition } from "./dashboard-edition";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const today = { today: "2026-12-10" };

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member"); const gus = await w.person("guest");
  const owner = w.actor(sara);
  const rating = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
  const other = await createMetric(owner, { name: "Energy", kind: "rating", scalePreset: "1-5" } as never, effects);
  for (const id of [rating.id, other.id]) { await w.share(id, ann); await w.share(id, gus); }
  const code = await w.token(rating.id, ann);
  const send = (value: number, period: string, valueNote: string) => submitValue({ source: "api", sender: code, text: String(value), value: { value }, period, valueNote, workspaceId: w.id });
  const dash = await createDashboard(owner, "Mood board");
  await saveDashboardText(owner, dash, { intro: "How people felt." });
  await placeWidget(owner, dash, { type: "spec", template: "goal" as never, metricIds: [rating.id] });
  await share(owner, "dashboard", dash, ann, "viewer");
  await share(owner, "dashboard", dash, gus, "viewer");
  return { w, sara, owner, ann: w.actor(ann, "member"), gus: w.actor(gus, "guest"), rating, other, send, dash };
}

const goalOf = async (actor: Parameters<typeof openSnapshot>[0], id: number, metricId: number) => (await openSnapshot(actor, id)).data.goals?.[metricId];

describe("the Goal tile's note in a Snapshot", () => {
  it("is never stored with its words, is read live, and is gone once erased for good", async () => {
    const t = await setup();
    await t.send(3, "2026-09-01", "Slow start. Then it picked up.");
    await t.send(4, "2026-10-01", "Sara said October was fine. More later.");
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, id);
    // Nothing of the words is in the stored copy, only the note's period.
    const row = (await db().from("dashboard_snapshots").select("frozen").eq("id", id).single()).data as { frozen: unknown };
    expect(JSON.stringify(row.frozen)).not.toContain("October was fine");
    expect(await goalOf(t.owner, id, t.rating.id)).toEqual({ note: "Sara said October was fine.", period: "2026-10-01" });
    // Erased for good by the Metric's owner: the Snapshot shows none.
    const note = (await periodValueNotes(t.owner, t.rating.id, "2026-10-01"))!.current[0];
    await deleteValueNoteForGood(t.owner, note.id);
    expect((await goalOf(t.owner, id, t.rating.id))?.note).toBeNull();
    await deleteSnapshot(t.owner, id);
  });

  it("shows no note of a later period than the Snapshot's, and a Guest reads no other person's name", async () => {
    const t = await setup();
    const name = String((await db().from("profiles").select("name").eq("id", t.sara).single()).data?.name);
    await t.send(3, "2026-09-01", `${name} liked September.`);
    await t.send(4, "2026-10-01", `${name} said October was fine.`);
    // The live canvas reads the latest period's note and says which period it is.
    expect((await getCanvasData(t.w.id, t.sara)).goals?.[t.rating.id]).toEqual({ note: `${name} said October was fine.`, period: "2026-10-01" });
    const early = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-09-01" }, today);
    await showSnapshot(t.owner, early);
    expect((await goalOf(t.owner, early, t.rating.id))?.note).toBeNull();
    const late = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, late);
    const guestSees = (await goalOf(t.gus, late, t.rating.id))?.note ?? "";
    expect(guestSees).not.toContain(name);
    // The owner reads the note with the name.
    expect((await goalOf(t.owner, late, t.rating.id))?.note).toContain(name);
  });

  it("keeps the first 50 Ratings that have values, not the first 50 of all", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "Fine.");
    const canvas = await getCanvasData(t.w.id, t.sara);
    // `other` has no value: it carries no note slot, and the Rating with values does.
    expect(Object.keys(canvas.goals ?? {}).map(Number)).toEqual([t.rating.id]);
  });
});

describe("a Rating in the Front page Edition", () => {
  it("is left out of the rules that rank and count numbers, so it sets no period", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "Fine.");
    const { edition } = await dashboardEdition(t.owner, t.dash);
    expect(edition.period).toBeNull();
    expect(edition.periods).toEqual([]);
  });
});
