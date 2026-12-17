// Erase for good reaches every stored copy of a Goal tile's note, with and without ZIFFR_SECRETS_KEY, and a scrub that fails is never lost
// (spec 0122, #3238; GLOSSARY: Snapshot, View Link, Value Note).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDashboard, placeWidget, saveDashboardText } from "./dashboards";
import { getCanvasData } from "./access";
import { createMetric } from "./metrics";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { deleteValueNoteForGood, periodValueNotes } from "./value-notes";
import { createViewLink, openViewLink } from "./view-links";
import { db } from "./db";
import * as sealedWords from "./sealed-words";
import { finishPendingGoalScrubs, scrubErasedGoalWords } from "./goal-words-scrub";

vi.mock("./sealed-words", async (orig) => ({ ...(await orig<typeof import("./sealed-words")>()), openFrozenData: vi.fn((await orig<typeof import("./sealed-words")>()).openFrozenData) }));
const cleanups: (() => Promise<void>)[] = [];
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const today = { today: "2026-12-10" };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const KEY = Buffer.alloc(32, 9).toString("base64");
const saved = process.env.ZIFFR_SECRETS_KEY;

afterEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(sealedWords.openFrozenData).mockImplementation(((await vi.importActual<typeof import("./sealed-words")>("./sealed-words")).openFrozenData) as never);
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member");
  const owner = w.actor(sara);
  const rating = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
  await w.share(rating.id, ann);
  const code = await w.token(rating.id, ann);
  const dash = await createDashboard(owner, "Mood board");
  await saveDashboardText(owner, dash, { intro: "How people felt." });
  await placeWidget(owner, dash, { type: "spec", template: "goal" as never, metricIds: [rating.id] });
  await submitValue({ source: "api", sender: code, text: "4", value: { value: 4 }, period: "2026-10-01", valueNote: "Secret words here. More later.", workspaceId: w.id });
  const note = (await periodValueNotes(owner, rating.id, "2026-10-01"))!.current[0];
  const snap = await takeSnapshot(owner, dash, { kind: "month", start: "2026-10-01" }, today);
  await showSnapshot(owner, snap);
  const token = await createViewLink(owner, "dashboard", dash, { label: "Frozen", expires: inDays(10), frozen: true });
  return { w, sara, owner, rating, dash, note, snap, token };
}

const stored = async (ws: string) => JSON.stringify([(await db().from("dashboard_snapshots").select("frozen").eq("workspace_id", ws)).data, (await db().from("view_links").select("frozen").eq("workspace_id", ws)).data]);
// Opened as the core reads it, so the check does not depend on the sealing.
const words = async (t: Awaited<ReturnType<typeof setup>>) => [(await openSnapshot(t.owner, t.snap)).data.goals?.[t.rating.id]?.note ?? null, (await openViewLink(t.token))?.data.goals?.[t.rating.id]?.note ?? null];

describe.each([["without ZIFFR_SECRETS_KEY", undefined], ["with ZIFFR_SECRETS_KEY", KEY]] as const)("the scrub of a note's words %s", (_name, key) => {
  beforeEach(() => { if (key) process.env.ZIFFR_SECRETS_KEY = key; else delete process.env.ZIFFR_SECRETS_KEY; });

  it("empties the Snapshot and the frozen View Link, leaving the rest as it was", async () => {
    const t = await setup();
    if (!key) expect(await stored(t.w.id)).toContain("Secret words"); // plain: the case the sealed-only rule used to refuse
    const before = (await openSnapshot(t.owner, t.snap)).data.series;
    expect(await words(t)).toEqual(["Secret words here.", "Secret words here."]);
    await deleteValueNoteForGood(t.owner, t.note.id);
    expect(await words(t)).toEqual([null, null]);
    expect((await openSnapshot(t.owner, t.snap)).data.series).toEqual(before);
    expect(await stored(t.w.id)).not.toContain("Secret words");
    const left = (await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data;
    expect(left?.scrub_pending_at).toBeNull();
  });

  it("reads a copy again and retries when it changed meanwhile, or the key set was behind", async () => {
    const t = await setup();
    const rpc = vi.spyOn(db(), "rpc");
    rpc.mockImplementationOnce((async () => ({ data: false, error: null })) as never); // the row changed meanwhile
    rpc.mockImplementationOnce((async () => ({ data: null, error: { message: "A Snapshot's numbers never change.", code: "ZF403" } })) as never); // an older seal refused
    await deleteValueNoteForGood(t.owner, t.note.id);
    expect(await stored(t.w.id)).not.toContain("Secret words");
    expect(await words(t)).toEqual([null, null]);
  });

  it("is never lost: a failed scrub leaves the note marked, asking again or the job finishes it", async () => {
    const t = await setup();
    const real = db().rpc.bind(db());
    const rpc = vi.spyOn(db(), "rpc").mockImplementation((async () => ({ data: null, error: { message: "down", code: "XX000" } })) as never);
    await expect(deleteValueNoteForGood(t.owner, t.note.id)).rejects.toThrow();
    const marked = (await db().from("value_notes").select("scrub_pending_at, erased_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data;
    expect(marked?.scrub_pending_at).not.toBeNull();
    expect(marked?.erased_at).not.toBeNull();
    rpc.mockImplementation(real as never);
    expect(await words(t)).toEqual(["Secret words here.", "Secret words here."]); // still there: that is what the mark is for
    // The owner asks again: the same erase, finished.
    await deleteValueNoteForGood(t.owner, t.note.id);
    expect(await stored(t.w.id)).not.toContain("Secret words");
    expect((await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data?.scrub_pending_at).toBeNull();
    // And through the job: fail once more, then run it.
    await db().from("value_notes").update({ scrub_pending_at: new Date().toISOString() }).eq("workspace_id", t.w.id).eq("id", t.note.id);
    expect((await finishPendingGoalScrubs(50)).failed).toBe(0);
    expect((await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data?.scrub_pending_at).toBeNull();
  });

  it("never takes a copy it cannot open for a clean one: the erase reports incomplete and stays marked", async () => {
    const t = await setup();
    // Every copy reads as unopenable, also after the keys were loaded again (a key version this process lacks).
    vi.mocked(sealedWords.openFrozenData).mockReturnValue(null);
    await expect(deleteValueNoteForGood(t.owner, t.note.id)).rejects.toThrow();
    const left = (await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data;
    expect(left?.scrub_pending_at).not.toBeNull();
  });

  it("takes away a copy it could not check, so asking again makes a clean one", async () => {
    const t = await setup();
    // The note is erased (marked, not yet scrubbed) and a copy that holds its words was just written.
    await db().from("value_notes").update({ words: null, erased_at: new Date().toISOString() }).eq("workspace_id", t.w.id).eq("id", t.note.id);
    vi.spyOn(db(), "rpc").mockImplementation((async () => ({ data: null, error: { message: "down", code: "XX000" } })) as never);
    await expect(scrubErasedGoalWords(t.w.id, { [t.rating.id]: { note: "Secret words here.", period: "2026-10-01", noteId: t.note.id } }, { table: "dashboard_snapshots", id: t.snap })).rejects.toThrow();
    expect((await db().from("dashboard_snapshots").select("id").eq("id", t.snap)).data).toEqual([]);
  });
});

describe("the live canvas", () => {
  it("never sends a Goal note's id to a page; the code that makes a copy asks for it", async () => {
    const t = await setup();
    expect((await getCanvasData(t.w.id, t.sara)).goals?.[t.rating.id]).toEqual({ note: "Secret words here.", period: expect.any(String) });
    expect((await getCanvasData(t.w.id, t.sara)).goals?.[t.rating.id]).not.toHaveProperty("noteId");
    expect((await getCanvasData(t.w.id, t.sara, { keepNoteId: true })).goals?.[t.rating.id]?.noteId).toBe(t.note.id);
  });
});
