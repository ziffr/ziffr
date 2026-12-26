// The Timeline of a Metric's quick look against the real database (GLOSSARY: Quick look, Question, Task, Value Note):
// open things first, periods newest first with their notes in full, paging, and what each person may read and do.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { QUICK_LOOK_REFUSAL } from "./quick-look";
import { quickLookTimeline } from "./quick-look-timeline";
import { workspace } from "./test/db-fixtures";
import { writeValueNote } from "./value-notes";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const refusal = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
/** The first day of the month `back` months ago. */
const month = (back: number) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1)).toISOString().slice(0, 10); };

describe("the Timeline of a quick look", () => {
  it("puts everything open first, however old, and the rest under its period with the notes in full", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await w.metric(sara, { name: "Visits" }); await w.share(m.id, ann);
    for (let i = 0; i < 3; i++) await w.value(m.id, month(i), 10 + i, sara);
    const words = `Trade fair. ${"Long words. ".repeat(40)}`.trim();
    await writeValueNote(w.actor(sara), { metricId: m.id, period: month(1), words });
    const old = await w.action({ metric_id: m.id, period_start: month(30), asker_id: sara, assignee_id: ann, kind: "task", question: "Look into it" });
    const answered = await w.action({ metric_id: m.id, period_start: month(1), asker_id: sara, assignee_id: ann, status: "answered" });

    const t = await quickLookTimeline(w.actor(ann, "member"), m.slug);
    expect(t.open.map((a) => a.id)).toEqual([old]);
    expect(t.open[0]).toMatchObject({ kind: "task", mayMarkDone: true, mayClose: false, mayReopen: false });
    expect(t.periods.map((p) => [p.period, p.value])).toEqual([[month(0), 10], [month(1), 11], [month(2), 12]]);
    const entries = t.periods[1]!.entries;
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.type === "action")).toMatchObject({ id: answered, status: "answered" });
    const note = entries.find((e) => e.type === "note");
    expect(note?.type === "note" && note.note.words).toBe(words);
    expect(t.earlier).toBeNull();
    // Reading a value is not writing on it: only the Metric Owner may add a note here.
    expect(t.periods.map((p) => p.mayWriteNote)).toEqual([false, false, false]);
    const owner = await quickLookTimeline(w.actor(sara), m.slug);
    expect(owner.periods.map((p) => p.mayWriteNote)).toEqual([true, true, true]);
    expect(owner.open[0]).toMatchObject({ mayMarkDone: false, mayClose: true });
    expect(owner.people.map((p) => [p.id, p.me])).toEqual([[ann, false], [sara, true]]);
  });

  it("gives six values a page and goes on from there, with what is open on the first page only", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara);
    for (let i = 0; i < 8; i++) await w.value(m.id, month(i), i, sara);
    await w.action({ metric_id: m.id, period_start: month(0), asker_id: sara, assignee_id: sara });
    const first = await quickLookTimeline(w.actor(sara), m.slug);
    expect(first.periods.map((p) => p.value)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(first.earlier).toBe(month(5));
    const next = await quickLookTimeline(w.actor(sara), m.slug, first.earlier);
    expect(next.periods.map((p) => p.value)).toEqual([6, 7]);
    expect(next).toMatchObject({ earlier: null, open: [], people: [] });
    expect(await refusal(quickLookTimeline(w.actor(sara), m.slug, "2026-01-01,x"))).toBe("That is not a period.");
  });

  it("refuses a Metric that is not shared, a Guest, another Workspace and a missing slug in the same words", async () => {
    const w = await ws(); const other = await ws();
    const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest"); const osara = await other.person("owner");
    const m = await w.metric(sara, { name: "Payroll" });
    await w.value(m.id, month(0), 1, sara);
    for (const a of [w.actor(ben, "member"), w.actor(gus, "guest"), other.actor(osara)]) {
      expect(await refusal(quickLookTimeline(a, m.slug))).toBe(QUICK_LOOK_REFUSAL);
      expect(await refusal(quickLookTimeline(a, m.slug, month(0)))).toBe(QUICK_LOOK_REFUSAL);
    }
    expect(await refusal(quickLookTimeline(w.actor(ben, "member"), "no-such-metric"))).toBe(QUICK_LOOK_REFUSAL);
  });

  it("leaves out a Thread limited to a Group the person is not in, open or closed", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await w.metric(sara); await w.share(m.id, ann); await w.value(m.id, month(0), 1, sara);
    const { data: g } = await db().from("groups").insert({ workspace_id: w.id, name: "Board" }).select("id").single();
    for (const status of ["open", "closed"]) await w.action({ metric_id: m.id, period_start: month(0), asker_id: sara, assignee_id: sara, status, question: "Board only", read_group_id: g!.id as number });
    // A period that only the limited Thread is about must not appear either.
    await w.action({ metric_id: m.id, period_start: month(9), asker_id: sara, assignee_id: sara, status: "closed", question: "Board only", read_group_id: g!.id as number });
    const seen = await quickLookTimeline(w.actor(ann, "member"), m.slug);
    expect(JSON.stringify(seen)).not.toContain("Board only");
    expect(seen.periods.map((p) => p.period)).toEqual([month(0)]);
    const own = await quickLookTimeline(w.actor(sara), m.slug);
    expect(own.open).toHaveLength(1);
    expect(own.periods.map((p) => p.entries.length)).toEqual([1, 1]);
  });

  it("tells a Guest no other person's name or id", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await w.person("guest");
    const m = await w.metric(sara); await w.share(m.id, gus); await w.value(m.id, month(0), 1, sara);
    await writeValueNote(w.actor(sara), { metricId: m.id, period: month(0), words: "Fine" });
    await w.action({ metric_id: m.id, period_start: month(0), asker_id: gus, assignee_id: sara });
    const t = await quickLookTimeline(w.actor(gus, "guest"), m.slug);
    const { data: p } = await db().from("profiles").select("name").eq("id", sara).single();
    expect(t.open[0]).toMatchObject({ assigneeName: null });
    expect(t.people.map((x) => x.id)).toEqual([gus]);
    expect(JSON.stringify(t)).not.toContain(p!.name as string);
    expect(JSON.stringify(t)).not.toContain(sara);
  });

  it("offers no Mark done, Close or Reopen on an Approval or a Self-check", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara); await w.value(m.id, month(0), 1, sara);
    for (const purpose of ["approval", "self_check"]) await w.action({ metric_id: m.id, period_start: month(0), asker_id: sara, assignee_id: sara, kind: "task", purpose });
    const { open } = await quickLookTimeline(w.actor(sara), m.slug);
    expect(open).toHaveLength(2);
    for (const a of open) expect(a).toMatchObject({ mayMarkDone: false, mayClose: false, mayReopen: false });
  });
});
