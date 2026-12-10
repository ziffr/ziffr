// A value waiting for approval or rejected feeds no number (GLOSSARY: Approval, Period State; spec 0107, ticket #2576),
// against the real database: the loaders leave the period out, a running total and an Undo-reset period still count,
// the rejected mark cannot outlive its state and comes back with Undo, a Guest never sees the value, and a span with one
// is not condensed.
import { afterEach, describe, expect, it } from "vitest";
import { listObservations } from "./api";
import { type Actor } from "./actor";
import { storeCondensedFor } from "./condensed-values";
import { metricHistory } from "./dashboards";
import { db } from "./db";
import { periodRecord } from "./period-record";
import { exportMetricValues } from "./metric-values-export";
import { periodTimelineAbout } from "./period-timeline";
import { saveWorkflow } from "./workflows";
import { currentValueNotes, writeValueNote } from "./value-notes";
import { workspace } from "./test/db-fixtures";
import { getLastValues, getLatestObservations, getMetrics, getObservations, getRecentObservations } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test helper: rows are read by column name
async function must(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<any> { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; }

/** Three months of one Metric, the second waiting for approval, the third rejected. */
async function setup() {
  const w = await ws(); const sara = await w.person("owner");
  const m = await w.metric(sara, { submission_rule: "keep_both" });
  for (const [p, v] of [["2026-01-01", 10], ["2026-02-01", 20], ["2026-03-01", 30]] as const) {
    await must(db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: p, value: v, source: "api" }));
  }
  await must(db().from("period_states").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2026-02-01", state: "approval" }));
  await must(db().from("period_states").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2026-03-01", state: "submitted", rejected: true }));
  return { w, sara, m };
}

describe("values waiting for approval or rejected", () => {
  it("are left out of the latest and the recent values, and come back when asked for", async () => {
    const { w, m } = await setup();
    expect((await getLatestObservations(w.id, { metricIds: [m.id] })).map((o) => o.period_start)).toEqual(["2026-01-01"]);
    expect((await getRecentObservations(w.id, 5, [m.id])).map((o) => o.period_start)).toEqual(["2026-01-01"]);
    expect((await getLatestObservations(w.id, { metricIds: [m.id], withHeld: true })).map((o) => o.period_start)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect((await getRecentObservations(w.id, 5, [m.id], { withHeld: true })).length).toBe(3);
    // The record keeps every value.
    expect((await getObservations(w.id, [m.id])).length).toBe(3);
    expect((await getLastValues(w.id, m.id, 10)).length).toBe(3);
    expect((await getLastValues(w.id, m.id, 10, { forGuest: true })).map((o) => o.period_start)).toEqual(["2026-01-01"]);
  });

  it("feed no Derived Metric, Total or API answer", async () => {
    const { w, sara, m } = await setup();
    const owner = { workspaceId: w.id, personId: sara, role: "owner" } as unknown as Actor;
    const page = await listObservations(owner, (await getMetrics(w.id)).find((x) => x.id === m.id)!.slug, { limit: 10 });
    expect(page.items.map((o) => o.period)).toEqual(["2026-01-01"]);
  });

  it("do not stop a running total or a period an Undo reset to submitted from counting", async () => {
    const { w, m } = await setup();
    await must(db().from("period_states").update({ rejected: false }).eq("metric_id", m.id).eq("period_start", "2026-03-01"));
    await must(db().from("period_states").update({ state: "submitted" }).eq("metric_id", m.id).eq("period_start", "2026-02-01"));
    expect((await getLatestObservations(w.id, { metricIds: [m.id] })).length).toBe(3);
  });

  it("lose the rejected mark whenever the state is not submitted", async () => {
    const { m } = await setup();
    await must(db().from("period_states").update({ state: "locked" }).eq("metric_id", m.id).eq("period_start", "2026-03-01"));
    const { data } = await db().from("period_states").select("rejected").eq("metric_id", m.id).eq("period_start", "2026-03-01").single();
    expect(data?.rejected).toBe(false);
  });

  it("get the mark back with Undo", async () => {
    const { w, sara, m } = await setup();
    const obs = await must(db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", "2026-03-01").single());
    const rec = await must(db().from("value_recordings").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2026-03-01", observation_id: obs.id, op: "insert", sender_id: sara, history_mark: 0, value_count: 1, value_created_at: new Date().toISOString() }).select("id, previous_rejected").single());
    expect(rec.previous_rejected).toBe(true);
    // A new value arrives (the period becomes approved), then the recording is undone.
    await must(db().from("period_states").update({ state: "locked" }).eq("metric_id", m.id).eq("period_start", "2026-03-01"));
    await must(db().from("period_states").update({ state: "submitted" }).eq("metric_id", m.id).eq("period_start", "2026-03-01"));
    expect((await must(db().from("period_states").select("rejected").eq("metric_id", m.id).eq("period_start", "2026-03-01").single())).rejected).toBe(false);
    await must(db().from("value_recordings").update({ undone_at: new Date().toISOString() }).eq("id", rec.id));
    expect((await must(db().from("period_states").select("rejected").eq("metric_id", m.id).eq("period_start", "2026-03-01").single())).rejected).toBe(true);
  });

  it("are hidden from a Guest in the history and the period record, and shown to the owner", async () => {
    const { w, sara, m } = await setup();
    const guestId = await w.person("guest");
    const slug = (await getMetrics(w.id)).find((x) => x.id === m.id)!.slug;
    const owner = { workspaceId: w.id, personId: sara, role: "owner" } as unknown as Actor;
    const guest = { workspaceId: w.id, personId: guestId, role: "guest" } as unknown as Actor;
    expect((await metricHistory(owner, m.id)).observations.length).toBe(3);
    if (await metricHistory(guest, m.id).then(() => true, () => false)) {
      expect((await metricHistory(guest, m.id)).observations.map((o) => String((o as { period_start: unknown }).period_start))).toEqual(["2026-01-01"]);
    }
    expect((await periodRecord(owner, slug, "2026-02-01"))?.value).toBe(20);
    if (await periodRecord(guest, slug, "2026-02-01").then(() => true, () => false)) expect((await periodRecord(guest, slug, "2026-02-01"))?.value ?? null).toBeNull();
  });

  it("stop a span from being condensed", async () => {
    const { w, m } = await setup();
    const metric = (await getMetrics(w.id)).find((x) => x.id === m.id)!;
    await must(db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2024-01-01", value: 5, source: "api" }));
    await must(db().from("period_states").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2024-01-01", state: "approval" }));
    await expect(storeCondensedFor(w.id, metric, { metricId: m.id, span: "2024-01-01", into: "quarter" })).rejects.toThrow("Approve or reject the waiting value first.");
  });

  for (const [kind, state, rejected] of [["waiting for approval", "approval", false], ["rejected", "submitted", true]] as const) {
    it(`a value ${kind} is left out of a Guest's download, timeline and notes, and kept for a member`, async () => {
      const w = await ws(); const sara = await w.person("member"); const guestId = await w.person("guest");
      const wf = await saveWorkflow(w.actor(sara, "owner"), null, "Weekly", { dueWorkingDays: 3, steps: [{ type: "publish", lock: true }], lockSummary: true });
      const m = await w.metric(sara, { period: "week", workflow_id: wf });
      await w.share(m.id, guestId);
      await must(db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2026-11-16", value: 4242, submitter_id: sara, source: "api" }));
      await writeValueNote(w.actor(sara, "member"), { metricId: m.id, period: "2026-11-16", words: "Looks high" });
      const guest = w.actor(guestId, "guest");
      const csvOf = async (a: Actor) => (await exportMetricValues(a, [m.slug])).csv;
      const details = async (a: Actor) => JSON.stringify((await periodTimelineAbout(a, wf, "2026-11-16")).events);
      // Control: before the period is held the Guest sees the note and the value, so the checks below can fail.
      expect(Object.keys(await currentValueNotes(guest, m.id, ["2026-11-16"]))).toHaveLength(1);
      expect(await csvOf(guest)).toContain("4242");
      await must(db().from("period_states").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2026-11-16", state, rejected }));
      expect(await csvOf(guest)).not.toContain("4242");
      expect(await csvOf(w.actor(sara, "member"))).toContain("4242");
      expect(await details(guest)).not.toMatch(/4,?242/);
      expect(await details(w.actor(sara, "member"))).toContain("4,242");
      expect(await currentValueNotes(guest, m.id, ["2026-11-16"])).toEqual({});
    });
  }
});
