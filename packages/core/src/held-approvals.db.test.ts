// Held values grouped for the Approver, and "Approve all" / "Reject all" (GLOSSARY: Approval, Held value, Allowed range;
// spec 0107, #2580), against the real database: two or more held values of one Metric are one row of Waiting for you, shown
// only for a Metric the person sees; a press decides the values shown, each checked again (a changed value is skipped and
// reported, a value that fits was released); the sender and a stranger cannot decide.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as workflows from "./workflows";
import type { FeedActor } from "./actor";
import { actorForSecret } from "./access-keys";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { decideHeldValues } from "./held-approvals";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { share } from "./sharing";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { waitingForYou } from "./waiting-for-you";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

vi.mock("./workflows", async (orig) => { const m = await orig<typeof import("./workflows")>(); return { ...m, approveValue: vi.fn(m.approveValue) }; });

const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const ago = (n: number) => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -n);

/** A Metric with the range 1 to 5, whose Owner Sara is asked, and `held` periods sent from a Feed outside it. */
async function setup(held = 3) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month", sources: ["web_form", "api"] });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
  const { id: feedId } = await createFeed(w.actor(sara), "CRM");
  await addFeedToMetric(w.actor(sara), m.id, feedId);
  const { secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) });
  const feed = (await actorForSecret(secret)) as FeedActor;
  const send = (items: { period: string; value: number }[]) => submitFeedObservations(feed, items.map((i) => ({ metric: m.slug, ...i })), quiet());
  await send(Array.from({ length: held }, (_, i) => ({ period: ago(i + 1), value: 9 + i })));
  const tasks = async () => ((await db().from("actions").select("id, period_start, status").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open").order("period_start")).data ?? []) as { id: number; period_start: string }[];
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  const sararow = async () => (await waitingForYou(w.actor(sara))).rows.filter((r) => r.kind === "approval");
  return { w, sara, ed, m, send, tasks, counted, sararow };
}

describe("held values on Home", () => {
  it("folds the held values of one Metric into one row with the reason and who sent each", async () => {
    const t = await setup(3);
    const rows = await t.sararow();
    expect(rows).toHaveLength(1);
    expect(rows[0].items).toBe(3);
    expect(rows[0].title).toBe("Satisfaction: 3 values outside the allowed range");
    expect(rows[0].held?.reason).toBe("outside the allowed range (1 to 5)");
    expect(rows[0].held?.values.map((v) => v.actionId).sort()).toEqual((await t.tasks()).map((x) => x.id).sort());
    expect((await waitingForYou(t.w.actor(t.sara))).count).toBe(3);
  });
  it("leaves one held value as the single row it is", async () => {
    const t = await setup(1);
    const rows = await t.sararow();
    expect(rows).toHaveLength(1);
    expect(rows[0].held).toBeUndefined();
  });
  it("shows no values and no range to someone who no longer sees the Metric: the rows stay separate", async () => {
    const t = await setup(2);
    const other = await t.w.person("member");
    await db().from("actions").update({ assignee_id: other }).eq("metric_id", t.m.id);
    const rows = (await waitingForYou(t.w.actor(other, "member"))).rows.filter((r) => r.kind === "approval");
    expect(rows.every((r) => r.held === undefined)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("1 to 5");
  });
});

describe("Approve all and Reject all", () => {
  it("approves the values shown, one by one, and counts them", async () => {
    const t = await setup(3);
    const ids = (await t.tasks()).map((x) => x.id);
    expect(await t.counted()).toBe(0);
    const r = await decideHeldValues(t.w.actor(t.sara), ids, "approve");
    expect(r).toMatchObject({ decided: 3, changed: 0, refused: 0, words: "Approved 3 values." });
    expect(await t.counted()).toBe(3);
    expect(await t.tasks()).toHaveLength(0);
  });
  it("skips a value that changed after the person looked, and reports it", async () => {
    const t = await setup(3);
    const before = await t.tasks();
    // The sender sends a new value for the oldest held period: its task is made again, with a new id.
    await t.send([{ period: before[0].period_start, value: 8 }]);
    const r = await decideHeldValues(t.w.actor(t.sara), before.map((x) => x.id), "approve");
    expect(r.decided).toBe(2);
    expect(r.changed).toBe(1);
    expect(r.words).toContain("left for you to look at again");
    expect(await t.counted()).toBe(2);
    const open = await t.tasks();
    expect(open).toHaveLength(1);
    expect(before.map((x) => x.id)).not.toContain(open[0].id);
  });
  it("skips a value that now fits the range", async () => {
    const t = await setup(2);
    const before = await t.tasks();
    await t.send([{ period: before[0].period_start, value: 3 }]);
    const r = await decideHeldValues(t.w.actor(t.sara), before.map((x) => x.id), "approve");
    expect(r.decided).toBe(1);
    expect(r.changed).toBe(1);
  });
  it("rejects all with one note, leaves them out of every number, and needs the note", async () => {
    const t = await setup(2);
    const ids = (await t.tasks()).map((x) => x.id);
    await expect(decideHeldValues(t.w.actor(t.sara), ids, "reject", "  ")).rejects.toThrow("Say what they should check.");
    const r = await decideHeldValues(t.w.actor(t.sara), ids, "reject", "Please check the survey export");
    expect(r).toMatchObject({ decided: 2, words: "Rejected 2 values." });
    expect(await t.counted()).toBe(0);
    expect(await t.tasks()).toHaveLength(0);
  });
  it("decides nothing for someone it is not asked of, and refuses lists that are not one Metric's or are badly shaped", async () => {
    const t = await setup(2);
    const ids = (await t.tasks()).map((x) => x.id);
    const stranger = await t.w.person("owner");
    const r = await decideHeldValues(t.w.actor(stranger), ids, "approve");
    expect(r).toMatchObject({ decided: 0, changed: 2 });
    expect(await t.counted()).toBe(0);
    await expect(decideHeldValues(t.w.actor(t.sara), ["1"], "approve")).rejects.toThrow(/one to 100/);
    const o = await t.w.metric(t.sara, { name: "Other", period: "month" });
    const { data: made } = await db().from("actions").insert({ workspace_id: t.w.id, metric_id: o.id, period_start: ago(1), asker_id: t.sara, assignee_id: t.sara, kind: "task", purpose: "approval", question: "x", held_recording_id: 1 }).select("id").single();
    await expect(decideHeldValues(t.w.actor(t.sara), [...ids, made!.id], "approve")).rejects.toThrow("Choose the values of one Metric.");
  });
  it("tells each sender once when values are rejected together, not once per value", async () => {
    const t = await setup(3);
    const other = await t.w.person("member");
    const tasks = await t.tasks();
    const mark = async (senders: string[]) => { for (const [i, p] of tasks.entries()) await db().from("period_states").update({ approval_for: senders[i] }).eq("metric_id", t.m.id).eq("period_start", p.period_start); };
    // The notices of the decision, read from the Outbox rows made for the senders.
    const notices = async (who: string[]) => ((await db().from("deliveries").select("id, recipient_id, kind").eq("workspace_id", t.w.id).eq("kind", "notice").in("recipient_id", who)).data ?? []);
    await mark([t.ed, t.ed, other]);
    await decideHeldValues(t.w.actor(t.sara), tasks.map((x) => x.id), "reject", "Please check the export");
    const made = await notices([t.ed, other]);
    expect(made.filter((d) => d.recipient_id === t.ed)).toHaveLength(1);
    expect(made.filter((d) => d.recipient_id === other)).toHaveLength(1);
    const one = await setup(3);
    const tasks2 = await one.tasks();
    for (const p of tasks2) await db().from("period_states").update({ approval_for: one.ed }).eq("metric_id", one.m.id).eq("period_start", p.period_start);
    await decideHeldValues(one.w.actor(one.sara), tasks2.map((x) => x.id), "reject", "Please check the export");
    const edNotices = (await db().from("deliveries").select("id").eq("workspace_id", one.w.id).eq("kind", "notice").eq("recipient_id", one.ed)).data ?? [];
    expect(edNotices).toHaveLength(1);
  });
  it("shows only known reasons: an unknown error becomes plain words, still counted", async () => {
    const t = await setup(2);
    const ids = (await t.tasks()).map((x) => x.id);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(workflows.approveValue).mockRejectedValueOnce(new TypeError("relation \"secret_table\" does not exist"));
    const r = await decideHeldValues(t.w.actor(t.sara), ids, "approve");
    expect(r).toMatchObject({ decided: 1, refused: 1 });
    expect(r.words).toContain("Something went wrong");
    expect(r.words).not.toContain("secret_table");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
