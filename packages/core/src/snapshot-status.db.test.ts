// How a Send Snapshot step stands per period (spec 0139), against the database: waiting with what is missing, sent, sent with
// gaps, not sent and why; and who is told which of it, may remind and may send now.
import { addDays, format, startOfMonth, subMonths } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as database from "./db";
import { db } from "./db";
import { createDashboard, placeWidget } from "./dashboards";
import { remindMissing, sendSnapshotNow, snapshotStepStatus } from "./snapshot-status";
import { sendDueSnapshots } from "./send-snapshot";
import { opened, workspace } from "./test/db-fixtures";
import { share } from "./sharing";
import { runWorkflows, setLock } from "./workflow-engine";
import { saveWorkflow } from "./workflows";
import type { WorkflowStep } from "./types";

vi.setConfig({ testTimeout: 180_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const day = (n: number) => format(addDays(startOfMonth(new Date()), n - 1), "yyyy-MM-dd");
const LAST = format(startOfMonth(subMonths(new Date(), 1)), "yyyy-MM-dd");

/** Sara's Workflow of Revenue and Costs, which sends "Board" to Ann. Ann sees Revenue only, Bob nothing, and Cleo, who gets the link, may open the dashboard. Costs has no value. */
async function setup(step: Partial<Extract<WorkflowStep, { type: "send_snapshot" }>> = {}) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const [sara, ann, bob, cleo, gus] = [await w.person("owner"), await w.person("member"), await w.person("member"), await w.person("member"), await w.person("guest")];
  const owner = w.actor(sara);
  const dash = await createDashboard(owner, "Board");
  const flow = await saveWorkflow(owner, null, "Close", { dueWorkingDays: 2, steps: [{ type: "publish", lock: true }, { type: "send_snapshot", id: "send-snap-aaaa", dashboardId: dash, people: [cleo], groups: [], ...step }] as WorkflowStep[] });
  const [rev, costs] = [await w.metric(sara, { name: "Revenue" }), await w.metric(sara, { name: "Costs" })];
  await db().from("metrics").update({ workflow_id: flow, created_at: "2020-01-01T00:00:00Z" }).in("id", [rev.id, costs.id]);
  for (const m of [rev, costs]) await placeWidget(owner, dash, { type: "metric", id: m.id });
  await w.share(rev.id, ann);
  await share(w.actor(sara), "dashboard", dash, cleo, "viewer");
  await w.value(rev.id, LAST, 10);
  await setLock(w.id, rev.id, LAST, true, sara);
  // As if the step was added on the first day of last month: older periods are not its business.
  const config = (await db().from("workflows").select("config").eq("id", flow).single()).data!.config;
  await db().from("workflows").update({ config: { ...config, steps: config.steps.map((s: { addedOn?: string; anywaySince?: string }) => ({ ...s, ...(s.addedOn && { addedOn: LAST }), ...(s.anywaySince && { anywaySince: LAST }) })) } }).eq("id", flow);
  const last = async (who: ReturnType<typeof w.actor>, today: string) => (await snapshotStepStatus(who, flow, { today })).find((x) => x.period === LAST);
  const sent = async (person: string) => opened("deliveries", w.id, (await db().from("deliveries").select("id, kind, subject, body").eq("workspace_id", w.id).eq("recipient_id", person).order("id")).data);
  return { w, dash, flow, rev, costs, sara, cleo, owner, ann: w.actor(ann, "member"), bob: w.actor(bob, "member"), gus: w.actor(gus, "guest"), last, sent };
}

describe("the status of a Send Snapshot step", () => {
  it("lists what is missing to who sees the Metric, and nothing of it to others", async () => {
    const { owner, ann, bob, gus, flow, last } = await setup({ sendAnyway: 5 });
    const mine = await last(owner, day(3));
    expect(mine).toMatchObject({ state: "waiting", canAct: true, lines: [{ kind: "value", name: "Costs" }] });
    expect(mine!.latest! >= day(5)).toBe(true);
    for (const who of [ann, bob]) {
      const theirs = await last(who, day(3));
      expect(theirs).toMatchObject({ state: "waiting", canAct: false, lines: [] });
      expect(JSON.stringify(theirs)).not.toContain("Costs");
    }
    expect((await last(bob, day(3)))!.dashboard).toBeNull();
    expect(await snapshotStepStatus(gus, flow, { today: day(3) })).toEqual([]);
  });

  it("is sent now by the Workflow's owner only, once, with its gaps; the message names no Metric and no value", async () => {
    const { owner, ann, bob, costs, dash, flow, last, sent, cleo } = await setup();
    for (const who of [ann, bob]) await expect(sendSnapshotNow(who, flow, LAST, { today: day(3) })).rejects.toThrow(/owner/);
    for (const bad of ["2026-13-45", "x", null, "1999-01-01T00", { period: LAST }]) await expect(sendSnapshotNow(owner, flow, bad, { today: day(3) })).rejects.toThrow();
    await sendSnapshotNow(owner, flow, LAST, { today: day(3) });
    await expect(sendSnapshotNow(owner, flow, LAST, { today: day(3) })).rejects.toThrow(/already/);
    expect(await last(owner, day(3))).toMatchObject({ state: "gaps", people: 1, lines: [{ name: "Costs" }], snapshotId: expect.any(Number) });
    // Bob may not open the dashboard: that it was sent is all he learns.
    expect(await last(bob, day(3))).toMatchObject({ state: "sent", people: null, lines: [], snapshotId: null });
    const mail = await sent(cleo);
    expect(mail).toHaveLength(1);
    expect(JSON.stringify(mail)).not.toMatch(/Costs|Revenue/);
    const { data } = await db().from("dashboard_snapshots").select("interim, shown_at").eq("dashboard_id", dash).is("deleted_at", null);
    expect(data).toMatchObject([{ interim: false, shown_at: expect.any(String) }]);
    expect(costs.id).toBeTruthy();
  });

  it("takes and sends nothing when the period's Snapshots cannot be read, and leaves the period open", async () => {
    const { owner, flow, dash, sent, cleo } = await setup();
    const real = db();
    // Only the lookup of the Snapshot to send fails, as an answer that did not come.
    const failed: Record<string, unknown> = { maybeSingle: async () => ({ data: null, error: { message: "unreachable" } }) };
    failed.eq = failed.is = () => failed;
    const broken = new Proxy(real, {
      get(client, prop) {
        if (prop !== "from") return Reflect.get(client, prop);
        return (table: string) => {
          const query = client.from(table);
          if (table !== "dashboard_snapshots") return query;
          return new Proxy(query, { get: (q, p) => (p === "select" ? (cols: string) => (cols === "id, automatic, shown_at, words_changed_at" ? failed : q.select(cols)) : Reflect.get(q, p)) });
        };
      },
    });
    const spy = vi.spyOn(database, "db").mockReturnValue(broken);
    await expect(sendSnapshotNow(owner, flow, LAST, { today: day(3) })).rejects.toThrow(/could not be read/);
    spy.mockRestore();
    expect((await db().from("dashboard_snapshots").select("id").eq("dashboard_id", dash)).data).toEqual([]);
    expect(await sent(cleo)).toHaveLength(0);
    await sendSnapshotNow(owner, flow, LAST, { today: day(3) });
    expect(await sent(cleo)).toHaveLength(1);
  });

  it("goes out by itself with its gaps on the set working day, not before, and never for a step that keeps waiting", async () => {
    const anyway = await setup({ sendAnyway: 5 });
    const latest = (await anyway.last(anyway.owner, day(3)))!.latest!;
    await runWorkflows(anyway.w.id, format(addDays(new Date(`${latest}T00:00:00`), -1), "yyyy-MM-dd"), anyway.sara);
    expect(await anyway.sent(anyway.cleo)).toHaveLength(0);
    await runWorkflows(anyway.w.id, latest, anyway.sara);
    expect(await anyway.sent(anyway.cleo)).toHaveLength(1);
    expect(await anyway.last(anyway.owner, latest)).toMatchObject({ state: "gaps" });

    const waits = await setup();
    await runWorkflows(waits.w.id, latest, waits.sara);
    expect(await waits.sent(waits.cleo)).toHaveLength(0);
    expect(await waits.last(waits.owner, latest)).toMatchObject({ state: "waiting", latest: null });
    // Its owner hears of it.
    expect((await waits.sent(waits.sara)).some((d) => d.kind === "notice")).toBe(true);
  });

  it("says why it cannot be sent when its owner lost the dashboard, and reminds only for the owner", async () => {
    const { owner, ann, flow, dash, last, w } = await setup();
    await expect(remindMissing(ann, flow, LAST, { today: day(3) })).rejects.toThrow(/owner/);
    await expect(remindMissing(owner, flow, LAST, { today: day(3) })).resolves.toBeGreaterThanOrEqual(0);
    await db().from("dashboards").update({ owner_id: ann.personId }).eq("id", dash);
    expect(await last(owner, day(3))).toMatchObject({ state: "not_sent", why: "lost", canAct: false });
    expect(await last(ann, day(3))).toMatchObject({ state: "not_sent", why: null });
    await expect(sendSnapshotNow(owner, flow, LAST, { today: day(3) })).rejects.toThrow(/no longer/);
    expect(w.id).toBeTruthy();
  });

  it("on a set weekday and time, goes out at that hour and not at another", async () => {
    // The set moment is in three days: after the last Lock, which is made now.
    const soon = format(addDays(new Date(), 3), "yyyy-MM-dd");
    const at = new Date(`${soon}T09:20:00Z`);
    const { w, sara, cleo, costs, sent } = await setup({ when: { weekday: at.getUTCDay() || 7, time: "09:00" } });
    await w.value(costs.id, LAST, 5);
    await setLock(w.id, costs.id, LAST, true, sara);
    const clock = { id: w.id, time_zone: "UTC" };
    expect(await sendDueSnapshots(clock, new Date(`${soon}T08:20:00Z`))).toBe(0);
    expect(await sent(cleo)).toHaveLength(0);
    expect(await sendDueSnapshots(clock, at)).toBe(1);
    expect(await sendDueSnapshots(clock, at)).toBe(0);
    expect(await sent(cleo)).toHaveLength(1);
  });
});
