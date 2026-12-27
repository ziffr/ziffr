// The Actions about a Widget's Metrics against the real database (GLOSSARY: Action, Widget): only Actions the person may
// read, only for Metrics they see, none closed, nothing of another Workspace.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { getCanvasData } from "./access";
import { notesAboutMetrics, openActionsAboutMetrics } from "./metric-actions";
import { JANUARY, periodStart } from "./periods";
import { workspace } from "./test/db-fixtures";
import { countNotesOfMetrics, currentValueNotes, writeValueNote } from "./value-notes";

// Which tables' sealed columns were opened, and a switch that makes the read of the notes' states fail.
const { opened, broken } = vi.hoisted(() => ({ opened: [] as string[], broken: { on: false } }));
vi.mock("./sealed-columns", async (original) => {
  const real = await original<typeof import("./sealed-columns")>();
  return { ...real, openRows: (...args: Parameters<typeof real.openRows>) => { opened.push(args[0]); return (real.openRows as (...a: unknown[]) => ReturnType<typeof real.openRows>)(...args); } };
});
vi.mock("./value-note-store", async (original) => {
  const real = await original<typeof import("./value-note-store")>();
  return { ...real, noteStates: async (...args: Parameters<typeof real.noteStates>) => { if (broken.on) throw new Error("The notes could not be read."); return real.noteStates(...args); } };
});

let w: Awaited<ReturnType<typeof workspace>>;
let other: Awaited<ReturnType<typeof workspace>>;
let sara: string, ben: string, carla: string, gus: string;
let payroll: { id: number; slug: string }, visits: { id: number; slug: string }, theirs: { id: number; slug: string };
let openId: number, limitedId: number, closedId: number;
const thisMonth = periodStart(new Date(), "month", JANUARY);

beforeAll(async () => {
  w = await workspace(); other = await workspace();
  sara = await w.person("owner"); ben = await w.person("member"); carla = await w.person("member"); gus = await w.person("guest");
  payroll = await w.metric(sara, { name: "Payroll" });
  visits = await w.metric(sara, { name: "Visits" });
  await w.share(payroll.id, gus); await w.share(payroll.id, carla); await w.share(visits.id, carla);
  openId = await w.action({ metric_id: payroll.id, period_start: thisMonth, asker_id: sara, assignee_id: sara, question: "Why up?" });
  closedId = await w.action({ metric_id: payroll.id, period_start: thisMonth, asker_id: sara, assignee_id: sara, status: "closed" });
  const { data: g } = await db().from("groups").insert({ workspace_id: w.id, name: "Board" }).select("id").single();
  limitedId = await w.action({ metric_id: payroll.id, period_start: thisMonth, asker_id: sara, assignee_id: sara, read_group_id: g!.id as number });
  const osara = await other.person("owner");
  theirs = await other.metric(osara, { name: "Theirs" });
  await other.action({ metric_id: theirs.id, period_start: thisMonth, asker_id: osara, assignee_id: osara });
});
afterAll(async () => { await w.cleanup(); await other.cleanup(); });

const ids = async (person: string, role: "owner" | "member", slugs: string[]) => (await openActionsAboutMetrics(w.actor(person, role), slugs)).map((r) => r.id);

describe("the Actions about a Widget's Metrics", () => {
  it("lists the open ones the person may read, not closed ones, and names the Metric and the question", async () => {
    const rows = await openActionsAboutMetrics(w.actor(sara), [payroll.slug, visits.slug]);
    expect(rows.map((r) => r.id).sort()).toEqual([openId, limitedId].sort());
    expect(rows.find((r) => r.id === openId)).toMatchObject({ question: "Why up?", metric: { slug: payroll.slug, name: "Payroll" } });
    expect(rows.map((r) => r.id)).not.toContain(closedId);
  });

  it("leaves out an Action kept to a Group the person is not in", async () => {
    expect(await ids(carla, "member", [payroll.slug])).toEqual([openId]);
  });

  it("drops a Metric the person does not see, and one of another Workspace, without a word", async () => {
    expect(await ids(ben, "member", [payroll.slug, theirs.slug])).toEqual([]);
    expect(await ids(sara, "owner", [theirs.slug, "no-such-metric"])).toEqual([]);
  });

  it("shows a Guest only their own name as assignee, and no other Metric", async () => {
    const rows = await openActionsAboutMetrics(w.actor(gus, "guest"), [payroll.slug, visits.slug]);
    expect(rows.map((r) => r.id)).toEqual([openId]);
    expect(rows[0].assigneeName).toBeNull();
  });
});

describe("the notes about a Widget's Metrics", () => {
  beforeAll(async () => { await w.value(payroll.id, thisMonth, 5); await writeValueNote(w.actor(sara), { metricId: payroll.id, period: thisMonth, words: "Two new hires." }); });

  it("are listed and counted for someone who sees the Metric, a Guest reading no other person's name", async () => {
    expect((await notesAboutMetrics(w.actor(carla, "member"), [payroll.slug, visits.slug])).notes).toMatchObject([{ words: "Two new hires.", metric: { slug: payroll.slug, name: "Payroll" } }]);
    const [seen] = (await notesAboutMetrics(w.actor(sara), [payroll.slug])).notes;
    const [guest] = (await notesAboutMetrics(w.actor(gus, "guest"), [payroll.slug])).notes;
    expect(guest.author).not.toBe(seen.author);
    expect((await getCanvasData(w.id, carla, { seriesOf: [payroll.id], noteCounts: true })).openNotes).toEqual({ [payroll.id]: 1 });
  });

  it("are neither listed nor counted for someone who does not see the Metric", async () => {
    expect(await notesAboutMetrics(w.actor(ben, "member"), [payroll.slug])).toEqual({ notes: [], more: false });
    expect(await notesAboutMetrics(w.actor(sara), [theirs.slug])).toEqual({ notes: [], more: false });
    expect((await getCanvasData(w.id, ben, { seriesOf: [payroll.id], noteCounts: true })).openNotes).toEqual({});
  });
});

describe("what counting and listing notes costs, and what happens when it fails", () => {
  const months = Array.from({ length: 101 }, (_, n) => new Date(Date.UTC(2015, n, 1)).toISOString().slice(0, 10));
  let long: typeof payroll;

  beforeAll(async () => {
    long = await w.metric(sara, { name: "Long" });
    await w.share(long.id, carla);
    for (const month of months) {
      await w.value(long.id, month, 1);
      await writeValueNote(w.actor(sara), { metricId: long.id, period: month, words: `Note ${month}` });
    }
  }, 120_000);

  it("is counted only when a page asks for it", async () => {
    expect(await getCanvasData(w.id, carla, { seriesOf: [long.id] })).not.toHaveProperty("openNotes");
  });

  it("counts the newest 100 periods, opening no note words and no values", async () => {
    opened.length = 0;
    expect(await countNotesOfMetrics(w.actor(carla, "member"), [long.id], {})).toEqual({ [long.id]: 100 });
    expect(opened).not.toContain("value_notes");
    expect(opened).not.toContain("observations");
  });

  it("lists the newest periods first, says when there are more, and reads more periods than one request names", async () => {
    const some = await notesAboutMetrics(w.actor(carla, "member"), [long.slug], 2);
    expect(some.notes.map((n) => n.words)).toEqual([`Note ${months[100]}`, `Note ${months[99]}`]);
    expect(some.more).toBe(true);
    expect((await notesAboutMetrics(w.actor(carla, "member"), [long.slug])).notes).toHaveLength(100);
    expect(await currentValueNotes(w.actor(carla, "member"), long.id, months)).toHaveProperty(months[0]);
  });

  it("leaves the count out when it fails, and the panel's own read throws", async () => {
    broken.on = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const data = await getCanvasData(w.id, carla, { seriesOf: [long.id], noteCounts: true });
      expect(data).not.toHaveProperty("openNotes");
      expect(data.series[long.slug]).toHaveLength(101);
      await expect(notesAboutMetrics(w.actor(carla, "member"), [long.slug])).rejects.toThrow("The notes could not be read.");
    } finally {
      broken.on = false;
      log.mockRestore();
    }
  });
});
