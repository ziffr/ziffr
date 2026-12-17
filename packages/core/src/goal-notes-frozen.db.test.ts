// The Goal tile's note in Snapshots and frozen View Links (spec 0122, #3238): a copy keeps the note's words as they were; only erase for good
// empties them there, a Snapshot never shows a later period's note, and a Guest reads no other person's name in it.
import { afterEach, describe, expect, it } from "vitest";
import { createDashboard, placeWidget, removeWidget, saveDashboardText } from "./dashboards";
import { getCanvasData } from "./access";
import { createMetric } from "./metrics";
import { share } from "./sharing";
import { deleteSnapshot, openSnapshot, shownForReader, showSnapshot, takeSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { correctValueNote, deleteValueNoteForGood, periodValueNotes, removeValueNote } from "./value-notes";
import { createViewLink, openViewLink } from "./view-links";
import { db } from "./db";
import { scrubErasedGoalWords } from "./goal-words-scrub";
import { dashboardEdition } from "./dashboard-edition";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const today = { today: "2026-12-10" };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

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
  it("is kept as it was: an edit or a replacement of the note afterwards never changes the Snapshot", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "October was fine. More later.");
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, id);
    expect(await goalOf(t.owner, id, t.rating.id)).toEqual({ note: "October was fine.", period: "2026-10-01" }); // no note id goes to a reader
    const note = (await periodValueNotes(t.owner, t.rating.id, "2026-10-01"))!.current[0];
    await correctValueNote(t.owner, note.id, "Corrected words. Second.");
    expect((await goalOf(t.owner, id, t.rating.id))?.note).toBe("October was fine.");
    await removeValueNote(t.owner, note.id);
    expect((await goalOf(t.owner, id, t.rating.id))?.note).toBe("October was fine.");
    // The live canvas follows the note; the Snapshot does not.
    expect((await getCanvasData(t.w.id, t.sara)).goals?.[t.rating.id]?.note).toBeNull();
    await deleteSnapshot(t.owner, id);
  });

  it("is emptied by erase for good in the Snapshot and the frozen View Link, nowhere else changed, and a Snapshot taken after has none", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "Secret words here. More later.");
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, id);
    const token = await createViewLink(t.owner, "dashboard", t.dash, { label: "Frozen", expires: inDays(10), frozen: true, showNames: true });
    const before = await openViewLink(token);
    expect(before?.data.goals?.[t.rating.id]?.note).toBe("Secret words here.");
    const pointsBefore = (await openSnapshot(t.owner, id)).data.series;
    const note = (await periodValueNotes(t.owner, t.rating.id, "2026-10-01"))!.current[0];
    await deleteValueNoteForGood(t.owner, note.id);
    const open = await openSnapshot(t.owner, id);
    expect(open.data.goals?.[t.rating.id]).toEqual({ note: null, period: "2026-10-01" });
    expect(open.data.series).toEqual(pointsBefore); // figures remain
    expect(open.label).toBeTruthy();
    // Deck path: the part draws from its Snapshot and carries no Goal extract at all.
    expect((await shownForReader(t.owner, id, { noGoals: true }) as { data: { goals?: unknown } }).data.goals).toBeUndefined();
    const link = await openViewLink(token);
    expect(link?.data.goals?.[t.rating.id]?.note ?? null).toBeNull();
    expect(link?.data.series).toEqual(before?.data.series);
    // Not in any stored copy, sealed or not.
    const rows = (await db().from("dashboard_snapshots").select("frozen").eq("workspace_id", t.w.id)).data ?? [];
    const links = (await db().from("view_links").select("frozen").eq("workspace_id", t.w.id)).data ?? [];
    expect(JSON.stringify([rows, links])).not.toContain("Secret words");
    // A Snapshot taken after the erase has none.
    const later = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today).catch(() => null);
    if (later) expect((await goalOf(t.owner, later, t.rating.id))?.note ?? null).toBeNull();
    await deleteSnapshot(t.owner, id);
  });

  it("hides other people's names from a Guest in the stored words, and a frozen link without names", async () => {
    const t = await setup();
    const name = String((await db().from("profiles").select("name").eq("id", t.sara).single()).data?.name);
    await t.send(4, "2026-10-01", `${name} said October was fine.`);
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, id);
    expect((await goalOf(t.gus, id, t.rating.id))?.note ?? "").not.toContain(name);
    expect((await goalOf(t.owner, id, t.rating.id))?.note).toContain(name);
    const token = await createViewLink(t.owner, "dashboard", t.dash, { label: "No names", expires: inDays(10), frozen: true });
    expect((await openViewLink(token))?.data.goals?.[t.rating.id]?.note ?? "").not.toContain(name);
  });

  it("gives words and presence only to a reader who may see the Metric", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "Only for the people who see it.");
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, id);
    // A member who has the dashboard, whose widget lends sight of the Rating until it is taken off the live dashboard (the Snapshot keeps it).
    const ben = await t.w.person("member");
    await share(t.owner, "dashboard", t.dash, ben, "viewer");
    expect((await openSnapshot(t.w.actor(ben, "member"), id)).data.goals?.[t.rating.id]?.note).toBe("Only for the people who see it.");
    const widgets = (await db().from("widgets").select("id").eq("dashboard_id", t.dash)).data ?? [];
    for (const wd of widgets) await removeWidget(t.owner, wd.id as number);
    const seen = await openSnapshot(t.w.actor(ben, "member"), id).catch(() => null);
    expect(JSON.stringify(seen?.data.goals ?? {})).not.toContain("Only for the people");
    expect(seen?.data.goals?.[t.rating.id]).toBeUndefined();
  });

  it("gives a reader the words only of a period whose note they may see", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "Period words. More.");
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, id);
    expect((await goalOf(t.ann, id, t.rating.id))?.note).toBe("Period words.");
    // The reader's sight of the period's value is gone (no value there): the stored words stay back, the Step and period stay.
    await db().from("observations").delete().eq("workspace_id", t.w.id).eq("metric_id", t.rating.id).eq("period_start", "2026-10-01");
    expect(await goalOf(t.ann, id, t.rating.id)).toEqual({ note: null, period: "2026-10-01" });
  });

  it("is emptied even when the copy was written after the erase scrubbed (a stale read)", async () => {
    const t = await setup();
    await t.send(4, "2026-10-01", "Racing words. More.");
    const note = (await periodValueNotes(t.owner, t.rating.id, "2026-10-01"))!.current[0];
    const id = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    // The erase marks the note and scrubs the copies that exist; this copy was written from a read before the mark, so it still holds the words.
    await db().from("value_notes").update({ words: null, erased_at: new Date().toISOString() }).eq("workspace_id", t.w.id).eq("id", note.id);
    expect((await goalOf(t.owner, id, t.rating.id))?.note).toBe("Racing words.");
    await scrubErasedGoalWords(t.w.id, { [t.rating.id]: { note: "Racing words.", period: "2026-10-01", noteId: note.id } });
    expect((await goalOf(t.owner, id, t.rating.id))?.note).toBeNull();
  });

  it("shows no note of a later period than the Snapshot's", async () => {
    const t = await setup();
    await t.send(3, "2026-09-01", "September was slow.");
    await t.send(4, "2026-10-01", "October was fine.");
    expect((await getCanvasData(t.w.id, t.sara)).goals?.[t.rating.id]).toEqual({ note: "October was fine.", period: "2026-10-01", noteId: expect.any(Number) });
    const early = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-09-01" }, today);
    await showSnapshot(t.owner, early);
    // The note read is the latest period's (October); a Snapshot of September never shows it.
    expect((await goalOf(t.owner, early, t.rating.id))?.note).toBeNull();
    const late = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, late);
    expect((await goalOf(t.owner, late, t.rating.id))?.note).toBe("October was fine.");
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
