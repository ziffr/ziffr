// A value outside the Allowed range waits for Approval with no Workflow (GLOSSARY: Allowed range, Approval; spec 0107,
// ticket 4a, #2579), against the real database: inside is unchanged, outside waits and is left out of every number,
// approving makes it official with a marker, rejecting keeps it out, widening clears the marker, a Guest or a person who
// does not see the Metric never sees the marker, and a Metric without a range behaves as before.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { share } from "./sharing";
import { submitValue, type SubmissionEffects } from "./submissions";
import { approve, sendBack } from "./workflow-engine";
import { approvedOutsideMarkers, recheckHeldPeriods } from "./range-hold";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const gus = await w.person("guest"); const eve = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  const code = await w.token(m.id, ed);
  const send = (text: string) => submitValue({ source: "web_form", sender: code, text }, effects());
  const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).maybeSingle()).data;
  const task = async () => (await db().from("actions").select("id, assignee_id, held_recording_id, status").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open")).data ?? [];
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  return { w, sara, ed, gus, eve, m, send, state, task, counted };
}

describe("a value outside the allowed range", () => {
  it("inside the range, or with no range, nothing changes", async () => {
    const { w, sara, m, send, state, counted } = await setup();
    expect((await send("9")).ok).toBe(true);
    expect(await state()).toBeNull();
    expect(await counted()).toBe(1);
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 10 });
    expect((await send("5")).ok).toBe(true);
    expect((await state())?.held_for_range ?? false).toBe(false);
    expect(await counted()).toBe(1);
  });

  it("waits with no Workflow, is left out of every number, and is asked of the Metric Owner, once", async () => {
    const { w, sara, ed, m, send, state, task, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    const r = await send("9");
    expect(r.ok).toBe(true);
    expect(r.detail).toContain("waits for approval");
    expect(r.detail).not.toContain("1 to 5");
    expect((await state())?.state).toBe("approval");
    expect(await counted()).toBe(0);
    const t = await task();
    expect(t.length).toBe(1);
    expect(t[0].assignee_id).toBe(sara);
    // A second value still outside updates the same task.
    await send("8");
    expect((await task()).length).toBe(1);
    // The sender cannot approve their own value; the Owner can.
    await expect(approve(w.id, t[0].id, ed)).rejects.toThrow();
    expect(await counted()).toBe(0);
  });

  it("approving makes it official with a marker only people who see the Metric read; widening the range removes it", async () => {
    const { w, sara, ed, gus, eve, m, send, state, task, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    const [t] = await task();
    expect(await approve(w.id, t.id, sara)).toContain("Approved");
    expect((await state())?.state).toBe("published");
    expect(await counted()).toBe(1);
    const own = await approvedOutsideMarkers(w.id, sara, m.id);
    expect(own[0].text).toMatch(/^approved outside the allowed range \(1 to 5\) by .+, \d+ \w+$/);
    expect((await approvedOutsideMarkers(w.id, ed, m.id)).length).toBe(1);
    expect(await approvedOutsideMarkers(w.id, gus, m.id)).toEqual([]);
    expect(await approvedOutsideMarkers(w.id, eve, m.id)).toEqual([]);
    await setAllowedRange(w.actor(sara), m.id, { max: 10 });
    expect(await approvedOutsideMarkers(w.id, sara, m.id)).toEqual([]);
  });

  it("rejecting keeps it out and marks the period rejected; a new value clears the mark; a fitting value releases a hold", async () => {
    const { w, sara, m, send, state, task, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    const [t] = await task();
    await sendBack(w.id, t.id, sara, "a typo?");
    expect(await state()).toMatchObject({ state: "submitted", rejected: true });
    expect(await counted()).toBe(0);
    await send("9");
    expect((await state())?.rejected).toBe(false);
    expect((await state())?.state).toBe("approval");
    await send("4");
    expect((await state())?.state).toBe("published");
    expect(await counted()).toBe(1);
    expect((await task()).length).toBe(0);
  });

  it("a held period with nobody to ask gets its task when a Share makes someone able to decide", async () => {
    const { w, sara, ed, eve, m, send, task } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    // The Metric Owner is the sender here: nobody else sees the Metric except the Workspace Owner role, so move ownership out of play.
    await db().from("metrics").update({ owner_id: ed }).eq("id", m.id);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", sara);
    await send("9");
    expect((await task()).length).toBe(0);
    // A Share makes the Workspace Owner someone who sees the Metric: the held period now gets its task.
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", sara);
    await share(w.actor(ed, "member"), "metric", m.id, sara, "viewer");
    expect(await recheckHeldPeriods(w.id, m.id)).toBe(1);
    expect((await task())[0].assignee_id).toBe(sara);
    expect(eve).toBeTruthy();
  });
});
