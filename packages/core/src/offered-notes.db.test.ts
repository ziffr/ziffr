// Value Notes and Threads on an Offered Metric against the real database (spec 0100, issue #2524; GLOSSARY: Value Note, Thread, Offer,
// Offered Metric): they belong to the target Workspace alone, stay out of the source and of every outside read, are refused for a Guest
// or a key, and are hidden (not lost) when the Offer ends. Every refusal is paired with a call that succeeds.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { addOfferedNote, deleteOfferedNote, offeredNotes, replyOfferedThread, startOfferedThread } from "./offered-notes";
import { must, offeredSetup } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
const gate = async (on: boolean) => { if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); else await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); };
beforeEach(async () => { await gate(true); });
afterEach(async () => { await gate(false); for (const c of cleanups.splice(0).reverse()) await c(); });

const P1 = "2026-01-01";
const count = async (table: string, ws: string) => (await db().from(table).select("*", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;

describe("notes and Threads on an Offered Metric", () => {
  it("a member writes and reads them back with names; the source, a Guest and a key get nothing", async () => {
    const s = await offeredSetup(cleanups); await s.offer();
    const id = s.metric.id;
    const n = await addOfferedNote(s.mine, id, P1, "  Dip is the move  ");
    const t = await startOfferedThread(s.mine, id, "Why?", P1);
    await replyOfferedThread(s.actor(s.maker), id, t, "Because of the move");
    const got = (await offeredNotes(s.mine, id))!;
    expect(got.notes).toHaveLength(1);
    expect(got.notes[0]).toMatchObject({ id: n, words: "Dip is the move", period: P1, mine: true });
    expect(got.threads[0].replies[0].words).toBe("Because of the move");
    expect(got.threads[0].replies[0].author).not.toBe("Someone");
    // Nobody outside the target's members reads or writes.
    const source: Actor = { personId: s.owner, workspaceId: s.src.id, role: "owner" };
    expect(await offeredNotes(source, id)).toBeNull();
    const guest = s.actor(await s.person("guest"), "guest");
    expect(await offeredNotes(guest, id)).toBeNull();
    await expect(addOfferedNote(guest, id, P1, "x")).rejects.toThrow("Not available.");
    const keyed = { ...s.mine, key: { id: 1 } } as unknown as Actor;
    expect(await offeredNotes(keyed, id)).toBeNull();
    await expect(addOfferedNote(keyed, id, P1, "x")).rejects.toThrow("Not available.");
    await expect(addOfferedNote({ ...s.mine, viaKey: "k" } as unknown as Actor, id, P1, "x")).rejects.toThrow("Not available.");
  });

  it("writes nothing in the source Workspace", async () => {
    const s = await offeredSetup(cleanups); await s.offer();
    await addOfferedNote(s.mine, s.metric.id, P1, "private");
    await startOfferedThread(s.mine, s.metric.id, "private question");
    for (const table of ["value_notes", "actions", "offered_notes"]) expect(await count(table, s.src.id), table).toBe(0);
    const rows = await must(db().from("offered_notes").select("workspace_id").eq("source_metric_id", s.metric.id));
    expect((rows ?? []).every((r: { workspace_id: string }) => r.workspace_id === s.target)).toBe(true);
  });

  it("refuses bad ids, a Metric not offered here, and says the same for each", async () => {
    const s = await offeredSetup(cleanups); await s.offer();
    for (const bad of [0, -1, 1.5, "7", null, 999999999]) {
      expect(await offeredNotes(s.mine, bad)).toBeNull();
      await expect(addOfferedNote(s.mine, bad, P1, "x")).rejects.toThrow("Not available.");
    }
    await expect(replyOfferedThread(s.mine, s.metric.id, 999999, "x")).rejects.toThrow("Not available.");
  });

  it("hides the notes when the Offer ends and shows them again with a new Offer", async () => {
    const s = await offeredSetup(cleanups); const offer = await s.offer();
    await addOfferedNote(s.mine, s.metric.id, P1, "kept");
    await must(db().from("offers").delete().eq("id", offer.id));
    expect(await offeredNotes(s.mine, s.metric.id)).toBeNull();
    await expect(addOfferedNote(s.mine, s.metric.id, P1, "x")).rejects.toThrow("Not available.");
    expect(await count("offered_notes", s.target)).toBe(1);
    await s.offer();
    expect((await offeredNotes(s.mine, s.metric.id))!.notes[0].words).toBe("kept");
  });

  it("checks the words and the period, and lets only the author or an Owner delete", async () => {
    const s = await offeredSetup(cleanups); await s.offer();
    const id = s.metric.id;
    await expect(addOfferedNote(s.mine, id, P1, "   ")).rejects.toThrow();
    await expect(addOfferedNote(s.mine, id, P1, "x".repeat(2001))).rejects.toThrow();
    await expect(addOfferedNote(s.mine, id, "2030-01-01", "x")).rejects.toThrow("Pick one of the periods shown.");
    await expect(startOfferedThread(s.mine, id, "q", "2030-01-01")).rejects.toThrow();
    const n = await addOfferedNote(s.mine, id, P1, "mine");
    const other = s.actor(await s.person("member"));
    await expect(deleteOfferedNote(other, id, n)).rejects.toThrow("Not available.");
    await deleteOfferedNote(s.actor(s.maker, "owner"), id, n); // an Owner may
    expect((await offeredNotes(s.mine, id))!.notes).toHaveLength(0);
    const own = await addOfferedNote(s.mine, id, P1, "again");
    await deleteOfferedNote(s.mine, id, own); // the author may
  });
});
