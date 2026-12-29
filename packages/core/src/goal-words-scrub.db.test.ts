// Erase for good reaches every stored copy of a Goal tile's note, with and without ZIFFR_SECRETS_KEY, and a scrub that fails is never lost
// (spec 0122, #3238; GLOSSARY: Snapshot, View Link, Value Note).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDashboard, placeWidget, saveDashboardText } from "./dashboards";
import { getCanvasData } from "./access";
import { createMetric } from "./metrics";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { auditRowsOf, workspace } from "./test/db-fixtures";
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
  const token = await createViewLink(owner, "dashboard", dash, { label: "Frozen", expires: inDays(10), frozen: true, showNotes: true });
  return { w, sara, ann, code, owner, rating, dash, note, snap, token };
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
    // The stored copies still hold the words: that is what the mark is for. The View Link shows them to nobody meanwhile.
    expect(await words(t)).toEqual(["Secret words here.", null]);
    if (!key) expect(JSON.stringify((await db().from("view_links").select("frozen").eq("workspace_id", t.w.id)).data)).toContain("Secret words");
    // The owner asks again: the same erase, finished.
    await deleteValueNoteForGood(t.owner, t.note.id);
    expect(await stored(t.w.id)).not.toContain("Secret words");
    expect((await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data?.scrub_pending_at).toBeNull();
    // And through the job: fail once more, then run it.
    await db().from("value_notes").update({ scrub_pending_at: new Date().toISOString() }).eq("workspace_id", t.w.id).eq("id", t.note.id);
    expect((await finishPendingGoalScrubs(50)).failed).toBe(0);
    expect((await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", t.note.id).single()).data?.scrub_pending_at).toBeNull();
  });

  it("writes the audit line once, as soon as the words are gone: also when the scrub fails, not again on a repeat", async () => {
    const t = await setup();
    const real = db().rpc.bind(db());
    const rpc = vi.spyOn(db(), "rpc").mockImplementation(((fn: string, ...a: unknown[]) => fn === "seal_json" ? { data: null, error: { message: "down", code: "XX000" } } : (real as (...x: unknown[]) => unknown)(fn, ...a)) as never); // only the scrub fails, the audit line goes through
    await expect(deleteValueNoteForGood(t.owner, t.note.id)).rejects.toThrow();
    expect(await auditRowsOf(t.w.id, "value_note.deleted")).toHaveLength(1);
    rpc.mockRestore();
    await Promise.all([deleteValueNoteForGood(t.owner, t.note.id), deleteValueNoteForGood(t.owner, t.note.id)]);
    await deleteValueNoteForGood(t.owner, t.note.id);
    expect(await auditRowsOf(t.w.id, "value_note.deleted")).toHaveLength(1);
  });

  it("lets notes that never finish move back, so a newer erase is not starved; and stops at a time limit leaving the marks", async () => {
    const t = await setup();
    const ann = t.ann;
    const energy = await createMetric(t.owner, { name: "Energy", kind: "rating", scalePreset: "1-5" } as never, effects);
    await t.w.share(energy.id, ann);
    const code = await t.w.token(energy.id, ann);
    // Three notes of the Mood Metric (whose copies will not open) marked long ago, one of Energy (no copy) marked later.
    for (const p of ["2026-07-01", "2026-08-01", "2026-09-01"]) {
      await submitValue({ source: "api", sender: t.code, text: "3", value: { value: 3 }, period: p, valueNote: `Words of ${p}.`, workspaceId: t.w.id });
    }
    await submitValue({ source: "api", sender: code, text: "3", value: { value: 3 }, period: "2026-09-01", valueNote: "Energy words.", workspaceId: t.w.id });
    const rows = (await db().from("value_notes").select("id, metric_id").eq("workspace_id", t.w.id).is("note_id", null).in("period_start", ["2026-07-01", "2026-08-01", "2026-09-01"])).data!;
    const failing = rows.filter((r) => r.metric_id === t.rating.id).map((r) => r.id as number);
    const good = rows.find((r) => r.metric_id === energy.id)!.id as number;
    expect(failing).toHaveLength(3);
    const mark = async (id: number, at: string) => { await db().from("value_notes").update({ words: null, erased_at: at, scrub_pending_at: at }).eq("workspace_id", t.w.id).eq("id", id); };
    for (const [i, id] of failing.entries()) await mark(id, `2026-01-0${i + 1}T00:00:00Z`);
    await mark(good, "2026-02-01T00:00:00Z");
    vi.mocked(sealedWords.openFrozenData).mockReturnValue(null);
    const pending = async (id: number) => (await db().from("value_notes").select("scrub_pending_at").eq("workspace_id", t.w.id).eq("id", id).single()).data?.scrub_pending_at as string | null;
    // A run that is already out of time does nothing and leaves every mark.
    expect(await finishPendingGoalScrubs(3, { seconds: -1 })).toEqual({ finished: 0, failed: 0 });
    expect(await pending(failing[0])).toBe("2026-01-01T00:00:00+00:00");
    // The page takes only the 3 oldest: all fail, and move behind the newer note.
    expect(await finishPendingGoalScrubs(3)).toEqual({ finished: 0, failed: 3 });
    expect(await pending(good)).toBe("2026-02-01T00:00:00+00:00");
    for (const id of failing) expect(new Date((await pending(id))!).getTime()).toBeGreaterThan(Date.parse("2026-03-01"));
    expect(await finishPendingGoalScrubs(3)).toEqual({ finished: 1, failed: 2 });
    expect(await pending(good)).toBeNull();
    for (const id of failing) expect(await pending(id)).not.toBeNull();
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
    await expect(scrubErasedGoalWords(t.w.id, { goals: { [t.rating.id]: { note: "Secret words here.", period: "2026-10-01", noteId: t.note.id } } }, { table: "dashboard_snapshots", id: t.snap })).rejects.toThrow();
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
