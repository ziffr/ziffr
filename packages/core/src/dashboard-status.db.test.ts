// The status list of a Dashboard (GLOSSARY: Dashboard status): its states, order and counts, and above all that a
// person who may not see a Metric is not told it exists. A Guest reads only what was shared.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDashboard, placeWidget } from "./dashboards";
import { dashboardStatus } from "./dashboard-status";
import { db } from "./db";
import { share } from "./sharing";
import { must, offeredSetup, SECRET_NAME } from "./test/offered-fixtures";
import { setMetricTags } from "./tags";
import { workspace } from "./test/db-fixtures";

const NOW = new Date("2026-12-15T12:00:00Z");

describe("the status list of a Dashboard", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: string, member: string, guest: string, dash: number;

  beforeAll(async () => {
    w = await workspace("Status");
    owner = await w.person("owner");
    member = await w.person("member");
    guest = await w.person("guest");
    const actor = w.actor(owner, "owner");
    dash = await createDashboard(actor, "Board");
    const filled = await w.metric(owner, { name: "A filled" });
    await w.value(filled.id, "2026-11-01", 5);
    const gap = await w.metric(owner, { name: "B gap" });
    await w.value(gap.id, "2026-09-01", 5);
    const waiting = await w.metric(owner, { name: "C waiting" });
    await w.value(waiting.id, "2026-11-01", 7);
    await db().from("period_states").insert({ metric_id: waiting.id, period_start: "2026-11-01", state: "approval", workspace_id: w.id });
    const secret = await w.metric(owner, { name: "D secret" });
    for (const m of [filled, gap, waiting]) await placeWidget(actor, dash, { type: "metric", id: m.id }, undefined, { confirmReveal: true });
    const q = await w.action({ metric_id: filled.id, period_start: "2026-11-01", asker_id: owner, assignee_id: member });
    await db().from("thread_messages").insert({ action_id: q, author_id: owner, body: "Because", workspace_id: w.id });
    // The secret one is only on the Dashboard through a Tag widget, which each person resolves to what they see.
    const [tag] = await setMetricTags(actor, secret.id, ["shop"]).then(async () => (await db().from("tags").select("id").eq("workspace_id", w.id)).data!);
    await placeWidget(actor, dash, { type: "spec", template: "matrix", metricIds: [], settings: { tagSource: { id: tag.id } } });
    await share(actor, "dashboard", dash, member, "viewer");
    await share(actor, "dashboard", dash, guest, "viewer");
  });
  afterAll(async () => { await w.cleanup(); });

  it("gives the owner every Metric, attention first, with states and counts", async () => {
    const rows = await dashboardStatus(w.actor(owner, "owner"), dash, NOW);
    expect(rows.map((r) => [r.name, r.kind])).toEqual([["B gap", "missing"], ["C waiting", "approval"], ["A filled", "in"], ["D secret", "none"]]);
    const a = rows.find((r) => r.name === "A filled")!;
    expect(a).toMatchObject({ words: "In", questions: 1, tasks: 0, threads: 1 });
    expect(a.updatedAt).not.toBeNull();
    expect(a.nextDue).toBeNull();
  });

  it("does not name or count a Metric the person may not see", async () => {
    for (const [who, role] of [[member, "member"], [guest, "guest"]] as const) {
      const rows = await dashboardStatus(w.actor(who, role), dash, NOW);
      expect(rows.map((r) => r.name)).not.toContain("D secret");
      expect(rows.length).toBe(3);
    }
  });

  it("tells a Guest nothing of a period that waits for Approval", async () => {
    const guests = await dashboardStatus(w.actor(guest, "guest"), dash, NOW);
    expect(guests.map((r) => r.words).join(" ")).not.toMatch(/Approval|sent back/);
  });

  it("says late as the Section does, not due yet before the Due Date, and so far for a running total", async () => {
    const actor = w.actor(owner, "owner");
    const { data: flow } = await db().from("workflows").insert({ owner_id: owner, name: "Close", config: { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] }, workspace_id: w.id }).select("id").single();
    const due = await w.metric(owner, { name: "Due", created_at: "2026-11-01T00:00:00Z", workflow_id: flow!.id });
    await w.token(due.id, owner, { created_at: "2026-11-01T00:00:00Z" });
    const running = await w.metric(owner, { name: "Running" });
    await w.value(running.id, "2026-11-01", 1);
    await w.value(running.id, "2026-12-01", 2);
    await db().from("period_states").insert({ metric_id: running.id, period_start: "2026-12-01", state: "submitted", so_far: true, workspace_id: w.id });
    const other = await createDashboard(actor, "Dates");
    for (const m of [due, running]) await placeWidget(actor, other, { type: "metric", id: m.id }, undefined, { confirmReveal: true });
    const after = await dashboardStatus(actor, other, NOW);
    expect(after[0]).toMatchObject({ name: "Due", kind: "late", words: "Late since 3 Dec", nextDue: expect.any(String) });
    expect(after[1]).toMatchObject({ name: "Running", kind: "so_far" });
    const before = await dashboardStatus(actor, other, new Date("2026-12-02T12:00:00Z"));
    expect(before.find((r) => r.name === "Due")).toMatchObject({ kind: "not_due" });
  });

  it("dates a value by the period it names, not by a newer one that waits for Approval", async () => {
    const actor = w.actor(owner, "owner");
    const m = await w.metric(owner, { name: "Held" });
    const older = await w.value(m.id, "2026-10-01", 1);
    await db().from("observations").update({ created_at: "2026-11-02T10:00:00Z" }).eq("id", older);
    await w.value(m.id, "2026-11-01", 2);
    await db().from("period_states").insert({ metric_id: m.id, period_start: "2026-11-01", state: "approval", workspace_id: w.id });
    const board = await createDashboard(actor, "Held");
    await placeWidget(actor, board, { type: "metric", id: m.id }, undefined, { confirmReveal: true });
    await share(actor, "dashboard", board, guest, "viewer");
    for (const [who, role] of [[owner, "owner"], [guest, "guest"]] as const) {
      const [row] = await dashboardStatus(w.actor(who, role), board, NOW);
      const held = row.period?.startsWith("Nov");
      expect(Date.parse(row.updatedAt!) === Date.parse("2026-11-02T10:00:00Z")).toBe(!held);
    }
    const [guests] = await dashboardStatus(w.actor(guest, "guest"), board, NOW);
    expect(guests).toMatchObject({ period: expect.stringMatching(/^Oct/), updatedAt: expect.stringMatching(/^2026-11-02/) });
  });

  it("is refused to a person the Dashboard is not shared with", async () => {
    const stranger = await w.person("member");
    await expect(dashboardStatus(w.actor(stranger, "member"), dash, NOW)).rejects.toThrow();
  });
});

describe("an Offered Metric in the status list", () => {
  const cleanups: (() => Promise<void>)[] = [];
  const saved = process.env.ZIFFR_SECRETS_KEY;
  beforeAll(async () => {
    process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 93).toString("base64");
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
  });
  afterAll(async () => {
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
    if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
  }, 120_000);

  it("is listed to a member by name and period only, and not to a Guest while offers stay with members", async () => {
    const s = await offeredSetup(cleanups);
    await s.offer();
    await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    const rows = await dashboardStatus(s.mine, s.board, new Date());
    expect(rows).toEqual([expect.objectContaining({ slug: null, name: SECRET_NAME, words: "In, from another Workspace", updatedAt: null, questions: 0, tasks: 0, threads: 0 })]);
    expect(rows[0]).not.toHaveProperty("value");
    const guest = await s.person("guest");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "dashboard", object_id: s.board, user_id: guest, role: "viewer" }));
    expect(await dashboardStatus(s.actor(guest, "guest"), s.board, new Date())).toEqual([]);
  });
});
