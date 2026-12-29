// Value Notes in Snapshots and View Links (spec 0064, ticket 9): a copy keeps them as they were, each reader gets only what
// they may see, a link sends none unless "Show notes" is on, and erase for good empties every copy.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { addSnapshotToMadeDeck, makeDeckFromDashboard, saveMadeDeck } from "./deck-write";
import { createMetric } from "./metrics";
import { share } from "./sharing";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { deleteValueNoteForGood, periodValueNotes, removeValueNote, writeValueNote } from "./value-notes";
import { createViewLink, openViewLink, setViewLinkNotes } from "./view-links";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const today = { today: "2026-12-10" };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup(template = "line") {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member");
  const owner = w.actor(sara);
  const metric = await createMetric(owner, { name: "Mood" } as never, effects);
  await w.share(metric.id, ann);
  const code = await w.token(metric.id, ann);
  const send = (value: number, period: string, valueNote: string) => submitValue({ source: "api", sender: code, text: String(value), value: { value }, period, valueNote, workspaceId: w.id });
  const dash = await createDashboard(owner, "Mood board");
  await placeWidget(owner, dash, { type: "spec", template: template as never, metricIds: [metric.id] });
  await share(owner, "dashboard", dash, ann, "viewer");
  await send(3, "2026-09-01", "September words.");
  await send(4, "2026-10-01", "October words.");
  const noteOf = async (period: string) => (await periodValueNotes(owner, metric.id, period))!.current[0]!.id;
  return { w, owner, ann: w.actor(ann, "member"), metric, dash, noteOf };
}

const words = (data: { notes?: Record<number, Record<string, { words: string }[]>> } | undefined, metricId: number) =>
  Object.values(data?.notes?.[metricId] ?? {}).flat().map((n) => n.words).sort();

describe("Value Notes in copies", () => {
  it("a Snapshot keeps them, and erasing two of them for good empties the Snapshot and the frozen link", async () => {
    const t = await setup();
    const snap = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, snap);
    const token = await createViewLink(t.owner, "dashboard", t.dash, { label: "Frozen", expires: inDays(10), frozen: true, showNotes: true });
    expect(words((await openSnapshot(t.ann, snap)).data, t.metric.id)).toEqual(["October words.", "September words."]);
    const [first, second] = [await t.noteOf("2026-09-01"), await t.noteOf("2026-10-01")];
    await removeValueNote(t.owner, first);
    // The Snapshot keeps the words and says they changed; only erasing empties them.
    expect(words((await openSnapshot(t.ann, snap)).data, t.metric.id)).toEqual(["October words.", "September words."]);
    await deleteValueNoteForGood(t.owner, first);
    await deleteValueNoteForGood(t.owner, second);
    expect(words((await openSnapshot(t.ann, snap)).data, t.metric.id)).toEqual([]);
    expect(words((await openViewLink(token))!.data, t.metric.id)).toEqual([]);
    const { data } = await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).in("id", [first, second]);
    expect(data!.map((r) => r.scrub_pending_at)).toEqual([null, null]);
  });

  it.each([true, false])("a link (frozen: %s) with Show notes off holds no note; on, it has no number and no author", async (frozen) => {
    const t = await setup();
    const token = await createViewLink(t.owner, "dashboard", t.dash, { label: "L", expires: inDays(10), frozen });
    const off = await openViewLink(token);
    expect(off!.data.notes).toBeUndefined();
    expect(JSON.stringify(off)).not.toContain("October words");
    const { data: link } = await db().from("view_links").select("id").eq("workspace_id", t.w.id).single();
    await setViewLinkNotes(t.owner, link!.id as number, true);
    const on = await openViewLink(token);
    expect(words(on!.data, t.metric.id)).toEqual(["October words.", "September words."]);
    const sent = Object.values(on!.data.notes![t.metric.id]!).flat();
    expect(sent.map((n) => [n.id, n.author, n.writtenWhenItShowed])).toEqual([[0, "", null], [0, "", null]]);
    await expect(setViewLinkNotes(t.ann, link!.id as number, false)).rejects.toThrow();
  });

  it("a made deck's table slide gets the newest note of the shown period, and only with the column switched on", async () => {
    const t = await setup("table");
    await writeValueNote(t.owner, { metricId: t.metric.id, period: "2026-10-01", words: "A newer October note." });
    const deck = await makeDeckFromDashboard(t.owner, t.dash);
    await share(t.owner, "deck", deck, t.ann.personId, "viewer");
    const off = await readDeck(t.ann, deck);
    expect(off.data.notes).toBeUndefined();
    const slide = off.deck.description.slides.find((s) => s.type === "table")!;
    await saveMadeDeck(t.owner, deck, { slides: [{ id: slide.id, notes: true }] });
    const on = await readDeck(t.ann, deck);
    expect(words(on.data, t.metric.id)).toEqual(["A newer October note."]);
    expect(Object.values(on.data.notes![t.metric.id]!).flat().map((n) => [n.id, n.author])).toEqual([[0, ""]]);
    expect(words((await readDeck(t.ann, deck, { forFile: true })).data, t.metric.id)).toEqual(["A newer October note."]);
    expect((await readDeck(t.owner, deck, { forFile: true, mailTo: "someone@example.com" })).data.notes).toBeUndefined();

    // A Snapshot slide has no such switch: no note goes with its kept numbers.
    const snap = await takeSnapshot(t.owner, t.dash, { kind: "month", start: "2026-10-01" }, today);
    await showSnapshot(t.owner, snap);
    await addSnapshotToMadeDeck(t.owner, deck, snap);
    const kept = Object.values((await readDeck(t.ann, deck)).kept ?? {});
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((k) => k.data.notes === undefined)).toBe(true);
  });

  it("a frozen link stops serving a note removed after it was made", async () => {
    const t = await setup();
    const token = await createViewLink(t.owner, "dashboard", t.dash, { label: "Frozen", expires: inDays(10), frozen: true, showNotes: true });
    await removeValueNote(t.owner, await t.noteOf("2026-09-01"));
    expect(words((await openViewLink(token))!.data, t.metric.id)).toEqual(["October words."]);
    expect(JSON.stringify(await openViewLink(token))).not.toContain("September words");
  });
});
