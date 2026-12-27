// Replacing a recorded value against the real database (ticket #1614; GLOSSARY: Correction, Self-check): an accepted
// Correction and a value its submitter corrects in a Self-check write only while the value is as it was read, and say
// they did only when the database did. Each case puts a change between the read and the write: the one place both
// paths pass there is the sealing of the value they are about to write.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ARCHIVED_REFUSAL } from "./archived-metrics";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { readForReplacing, replaceValue } from "./replace-value";
import { openRows, sealRow } from "./sealed-columns";
import { decideCorrection } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { undoOffers } from "./undo-offer";
import { correctSelfCheck, getState, onValue } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

type Row = Record<string, unknown>;

/** `run` happens between the next read of a value and its write, and may hand back another row to write.
 * `beforeRead` happens once a Correction is taken to be decided, before its value is read. */
const meanwhile = vi.hoisted(() => ({
  run: null as null | ((row: Record<string, unknown>) => Promise<Record<string, unknown> | void>),
  beforeRead: null as null | (() => Promise<void>),
  told: [] as string[],
  // Once the period's figure is read: the Raw Record's id is taken between that read and the write.
  afterFigure: null as null | (() => Promise<void>),
}));
vi.mock("./webhook-events", async (original) => {
  const real = await original<typeof import("./webhook-events")>();
  return { ...real, queueWebhookEvent: async (...args: Parameters<typeof real.queueWebhookEvent>) => { meanwhile.told.push(args[1]); return real.queueWebhookEvent(...args); } };
});
vi.mock("./sealed-columns", async (original) => {
  const real = await original<typeof import("./sealed-columns")>();
  return {
    ...real,
    reserveIds: async (...args: Parameters<typeof real.reserveIds>) => {
      const run = args[0] === "raw_records" ? meanwhile.afterFigure : null;
      if (run) { meanwhile.afterFigure = null; await run(); }
      return real.reserveIds(...args);
    },
    openRows: async (...args: Parameters<typeof real.openRows>) => {
      const run = args[0] === "thread_messages" ? meanwhile.beforeRead : null;
      if (run) { meanwhile.beforeRead = null; await run(); }
      return (real.openRows as (...a: unknown[]) => ReturnType<typeof real.openRows>)(...args);
    },
    sealRow: async (...args: Parameters<typeof real.sealRow>) => {
      const sealed = await real.sealRow(...args);
      const run = args[0] === "observations" ? meanwhile.run : null;
      if (!run) return sealed;
      meanwhile.run = null;
      return (await run(sealed)) ?? sealed;
    },
  };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { meanwhile.run = null; meanwhile.beforeRead = null; meanwhile.afterFigure = null; meanwhile.told.length = 0; vi.restoreAllMocks(); for (const c of cleanups.splice(0)) await c(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const NOT_SAVED = "The Correction could not be saved. Try again in a moment.";
const CHANGED = "This value changed meanwhile. Nothing was corrected.";

const auditKinds = async (ws: string) => ((await db().from("audit_events").select("kind").eq("workspace_id", ws).order("id")).data ?? []).map((e) => e.kind as string);
const messages = async (actionId: number) => {
  const { data } = await db().from("thread_messages").select("id, workspace_id, correction_status").eq("action_id", actionId).order("id");
  return (data ?? []).map((m) => m.correction_status as string | null);
};
const numbers = async (metricId: number) => (await valuesOf(metricId)).map((v) => v.value);

async function team() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const m = await w.metric(sara);
  return { w, sara, ben, m };
}
type Team = Awaited<ReturnType<typeof team>>;

/** A condensed quarter around this month, as stored: the database then takes no value for it. */
async function condense({ w, m }: { w: Team["w"]; m: { id: number } }) {
  const [year, month] = thisMonth().split("-").map(Number) as [number, number];
  const first = Math.floor((month - 1) / 3) * 3;
  const day = (monthIndex: number, d: number) => new Date(Date.UTC(year, monthIndex, d)).toISOString().slice(0, 10);
  const { error } = await db().from("condensed_values").insert({ id: randomUUID(), workspace_id: w.id, metric_id: m.id, period_start: day(first, 1), period_end: day(first + 3, 0), span: "quarter", held: 1, of: 3, payload: "x" });
  expect(error).toBeNull();
}

type Case = { name: string; happens: (t: { w: Team["w"]; m: { id: number }; observation: number | null }, row: Row) => Promise<Row | void>; says: string | RegExp; leaves: number[] };

const CASES: Case[] = [
  { name: "changed meanwhile", says: CHANGED, leaves: [6], happens: async ({ observation }) => { await db().from("observations").update({ value: 6, value_sealed: null }).eq("id", observation!); } },
  { name: "removed meanwhile", says: CHANGED, leaves: [], happens: async ({ observation }) => { await db().from("observations").delete().eq("id", observation!); } },
  { name: "of a Metric archived meanwhile", says: ARCHIVED_REFUSAL, leaves: [5], happens: async ({ w, m }) => { await w.patchMetric(m.id, { archived_at: new Date().toISOString() }); } },
  { name: "of a period condensed meanwhile", says: /condensed/i, leaves: [5], happens: async (t) => { await condense(t); } },
  { name: "refused by the database for another reason", says: NOT_SAVED, leaves: [5], happens: async (_t, row) => ({ ...row, value: "not a number" }) },
];

describe("the period of a replaced value", () => {
  const lastMonth = () => shiftPeriod(thisMonth(), "month", -1);

  it("bounds the read and the write", async () => {
    const t = await team();
    const observation = await t.w.value(t.m.id, thisMonth(), 5, t.ben);
    const place = { workspaceId: t.w.id, metricId: t.m.id, period: thisMonth() };
    const elsewhere = { ...place, period: lastMonth() };
    expect(await readForReplacing(elsewhere, observation)).toBeNull();
    const was = await readForReplacing(place, observation);
    await expect(replaceValue(elsewhere, was!, 8, true)).rejects.toThrow(CHANGED);
    expect(await valuesOf(t.m.id)).toMatchObject([{ value: 5, original_value: null }]);
  });

  it("keeps a Correction about another period from writing", async () => {
    const t = await team();
    const observation = await t.w.value(t.m.id, thisMonth(), 5, t.ben);
    const actionId = await t.w.action({ metric_id: t.m.id, period_start: lastMonth(), asker_id: t.sara, assignee_id: t.ben, observation_id: observation });
    const { data, error } = await db().from("thread_messages").insert({ action_id: actionId, author_id: t.ben, body: "It was 8.", correction_value: 8, correction_status: "proposed", workspace_id: t.w.id }).select("id").single();
    expect(error).toBeNull();
    const effects = { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => [] as string[]) };
    await expect(decideCorrection(t.w.actor(t.sara), data!.id as number, true, effects)).rejects.toThrow(CHANGED);
    expect(await valuesOf(t.m.id)).toMatchObject([{ value: 5, original_value: null }]);
    expect(await messages(actionId)).toEqual(["proposed"]);
    expect(effects.afterValue).not.toHaveBeenCalled();
  });
});

describe("a Correction of an earlier value", () => {
  it.each([["plain"], ["sealed"]])("writes nothing when the latest value (stored %s) is corrected once its figure was read", async (how) => {
    const t = await team();
    const earlier = await t.w.value(t.m.id, thisMonth(), 5, t.ben);
    const latest = await t.w.value(t.m.id, thisMonth(), 7, t.ben);
    const store = async (value: number) => {
      const row = how === "sealed" ? await sealRow("observations", t.w.id, { id: latest, value }) : { value, value_sealed: null };
      await db().from("observations").update({ value: row.value ?? null, value_sealed: row.value_sealed ?? null }).eq("id", latest).throwOnError();
    };
    await store(7);
    const place = { workspaceId: t.w.id, metricId: t.m.id, period: thisMonth() };
    const was = await readForReplacing(place, earlier);
    meanwhile.afterFigure = () => store(9);
    await expect(replaceValue(place, was!, 6, false)).rejects.toThrow(CHANGED);
    expect(await numbers(t.m.id)).toEqual([5, 9]);
    await replaceValue(place, was!, 6, false);
    expect(await numbers(t.m.id)).toEqual([6, 9]);
  });
});

describe("an accepted Correction", () => {
  /** Ben's value of 5 (unless the period is left empty) and his proposal of 8, in a locked period. */
  async function proposal(options: { empty?: boolean } = {}) {
    const t = await team();
    const observation = options.empty ? null : await t.w.value(t.m.id, thisMonth(), 5, t.ben);
    const actionId = await t.w.action({ metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara, assignee_id: t.ben, observation_id: observation });
    const { data, error } = await db().from("thread_messages").insert({ action_id: actionId, author_id: t.ben, body: "It was 8.", correction_value: 8, correction_status: "proposed", workspace_id: t.w.id }).select("id").single();
    expect(error).toBeNull();
    await t.w.lock(t.m.id, thisMonth());
    const effects = { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => [] as string[]) };
    const accept = () => decideCorrection(t.w.actor(t.sara), data!.id as number, true, effects);
    return { ...t, observation, actionId, messageId: data!.id as number, effects, accept };
  }

  async function nothingHappened(p: Awaited<ReturnType<typeof proposal>>) {
    expect(await messages(p.actionId)).toEqual(["proposed"]);
    expect(await auditKinds(p.w.id)).not.toContain("correction.accepted");
    expect((await getState(p.m.id, thisMonth()))?.state).toBe("locked");
    expect(p.effects.afterValue).not.toHaveBeenCalled();
    expect(p.effects.notifyDecision).not.toHaveBeenCalled();
  }

  it.each(CASES)("stays proposed for a value $name", async ({ happens, says, leaves }) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await proposal();
    meanwhile.run = (row) => happens(p, row);
    await expect(p.accept()).rejects.toThrow(says);
    expect(await numbers(p.m.id)).toEqual(leaves);
    await nothingHappened(p);
  });

  it("stays proposed when its value was removed before it was read", async () => {
    const p = await proposal();
    meanwhile.beforeRead = async () => { await db().from("observations").delete().eq("id", p.observation!); };
    await expect(p.accept()).rejects.toThrow(CHANGED);
    await nothingHappened(p);
  });

  it("stays proposed when the value cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await proposal();
    await db().from("observations").update({ value: null, value_sealed: "not sealed by anyone" }).eq("id", p.observation!);
    await expect(p.accept()).rejects.toThrow("This value could not be read.");
    await nothingHappened(p);
  });

  it("stays proposed when the proposed number cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await proposal();
    await db().from("thread_messages").update({ correction_value: null, correction_value_sealed: "not sealed by anyone" }).eq("id", p.messageId);
    await expect(p.accept()).rejects.toThrow("The Correction could not be read.");
    expect(await numbers(p.m.id)).toEqual([5]);
    await nothingHappened(p);
  });

  it("can be accepted again after a refusal, and keeps the first value as the original", async () => {
    const p = await proposal();
    meanwhile.run = async () => { await db().from("observations").update({ value: 6, value_sealed: null }).eq("id", p.observation!); };
    await expect(p.accept()).rejects.toThrow(CHANGED);
    await p.accept();
    expect(await valuesOf(p.m.id)).toMatchObject([{ value: 8, original_value: 6 }]);
    expect(await messages(p.actionId)).toEqual(["accepted"]);
  });

  it("replaces a number with more digits than the app can hold", async () => {
    const p = await proposal();
    await db().from("observations").update({ value: "0.12345678901234567891", value_sealed: null }).eq("id", p.observation!);
    await p.accept();
    expect(await numbers(p.m.id)).toEqual([8]);
  });

  it("records the first value of a period that has none, and offers no Undo of it", async () => {
    const p = await proposal({ empty: true });
    await p.w.token(p.m.id, p.ben);
    await p.accept();
    expect(await valuesOf(p.m.id)).toMatchObject([{ value: 8, original_value: null, submitter_id: p.ben, source: "web_form" }]);
    expect(await undoOffers(p.w.actor(p.ben, "member"), p.m.id)).toEqual([]);
  });

  it("adds no second value beside one that arrived meanwhile", async () => {
    const p = await proposal({ empty: true });
    meanwhile.run = async () => { await p.w.value(p.m.id, thisMonth(), 6, p.sara); };
    await expect(p.accept()).rejects.toThrow(CHANGED);
    expect(await numbers(p.m.id)).toEqual([6]);
    await nothingHappened(p);
  });

  it.each([
    { name: "condensed meanwhile", says: /condensed/i, happens: async (t: Parameters<typeof condense>[0]) => { await condense(t); } },
    { name: "of a Metric archived meanwhile", says: ARCHIVED_REFUSAL, happens: async ({ w, m }: Parameters<typeof condense>[0]) => { await w.patchMetric(m.id, { archived_at: new Date().toISOString() }); } },
  ])("stays proposed for an empty period $name", async ({ happens, says }) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await proposal({ empty: true });
    meanwhile.run = async () => { await happens(p); };
    await expect(p.accept()).rejects.toThrow(says);
    expect(await numbers(p.m.id)).toEqual([]);
    await nothingHappened(p);
  });
});

describe("a value corrected in a Self-check", () => {
  /** Sara alone: her value of 5 waits for her own check. */
  async function check() {
    const t = await team();
    const workflowId = await saveWorkflow(t.w.actor(t.sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [t.sara], values: "every", nobodyElse: "self-check" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(t.w.actor(t.sara), t.m.id, workflowId);
    const observation = await t.w.value(t.m.id, thisMonth(), 5, t.sara);
    await onValue(t.m.id, thisMonth(), t.sara);
    const actionId = (await getState(t.m.id, thisMonth()))!.approval_action_id!;
    return { ...t, observation, actionId, correct: () => correctSelfCheck(t.w.id, actionId, t.sara, 8) };
  }

  const status = async (actionId: number) => (await db().from("actions").select("status").eq("id", actionId).single()).data!.status as string;

  it.each(CASES)("stays open for a value $name", async ({ happens, says, leaves }) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const c = await check();
    const before = await getState(c.m.id, thisMonth());
    meanwhile.told.length = 0;
    meanwhile.run = (row) => happens(c, row);
    await expect(c.correct()).rejects.toThrow(says);
    expect(await numbers(c.m.id)).toEqual(leaves);
    expect(await status(c.actionId)).toBe("open");
    expect(await messages(c.actionId)).toEqual([]);
    expect(await auditKinds(c.w.id)).not.toContain("self_check.corrected");
    expect(await getState(c.m.id, thisMonth())).toEqual(before);
    expect(meanwhile.told).toEqual([]);
    const { data: tasks } = await db().from("actions").select("id").eq("metric_id", c.m.id);
    expect(tasks).toHaveLength(1);
  });

  it("can be corrected after a refusal", async () => {
    const c = await check();
    meanwhile.run = async () => { await db().from("observations").update({ value: 6, value_sealed: null }).eq("id", c.observation); };
    await expect(c.correct()).rejects.toThrow(CHANGED);
    expect(await c.correct()).toBe("corrected and confirmed by the submitter; published");
    const [row] = await openRows("observations", c.w.id, [(await db().from("observations").select("id, value, value_sealed, original_value, original_value_sealed").eq("id", c.observation).single()).data!], "complete");
    expect({ value: Number(row!.value), original: Number(row!.original_value) }).toEqual({ value: 8, original: 6 });
    expect(await status(c.actionId)).toBe("closed");
    expect(meanwhile.told).toContain("action.done");
  });
});
