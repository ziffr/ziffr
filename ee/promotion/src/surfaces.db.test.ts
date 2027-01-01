// Promotion (GLOSSARY: Promotion, Dashboard, Widget; spec 0136, ticket #3660): surfaces go across and come back.
import type { Actor } from "@ziffr/core/actor";
import { createDashboard, placeWidget } from "@ziffr/core/dashboards";
import { db } from "@ziffr/core/db";
import { makeDeckFromDashboard } from "@ziffr/core/deck-write";
import { createMetric } from "@ziffr/core/metrics";
import { makeOffer } from "@ziffr/core/offers";
import { getMetrics } from "@ziffr/core/workspace-data";
import { applyPromotion } from "./apply";
import { previewPromotion, undoPromotion, type PartRef } from "./index";

const hooks = { recordCreated: async () => {}, promptSubmitter: async () => {} };
const made = { people: [] as string[], workspaces: [] as string[], organisations: [] as string[] };

async function setup() {
  const me = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id: me, name: "Owner", role: "", color: "#000", email: `${me}@example.test`, slack_handle: null }).throwOnError();
  made.people.push(me);
  const org = (await db().from("organisations").insert({ name: `Org ${crypto.randomUUID()}` }).select("id").single().throwOnError()).data!;
  made.organisations.push(org.id);
  const at: Actor[] = [];
  for (const name of ["Test", "Live"]) {
    const ws = (await db().from("workspaces").insert({ name: `${name} ${crypto.randomUUID()}`, organisation_id: org.id }).select("id").single().throwOnError()).data!;
    made.workspaces.push(ws.id);
    await db().from("memberships").insert({ workspace_id: ws.id, user_id: me, role: "owner" }).throwOnError();
    at.push({ workspaceId: ws.id, personId: me, role: "owner" } as Actor);
  }
  const [test, live] = at;
  return { me, test, live, to: { targetWorkspaceId: live.workspaceId } };
}

async function person(at: Actor, role: "member") {
  const id = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id, name: "Other", role: "", color: "#000", email: `${id}@example.test`, slack_handle: null }).throwOnError();
  made.people.push(id);
  await db().from("memberships").insert({ workspace_id: at.workspaceId, user_id: id, role }).throwOnError();
  return id;
}

/** Previews everything that differs and applies it. */
async function promote(test: Actor, to: { targetWorkspaceId: string }, confirmReveal?: PartRef[]) {
  const shown = await previewPromotion(test, to);
  const parts = shown.parts.filter((x) => x.status !== "same").map((x) => ({ kind: x.kind, id: x.sourceId }));
  const again = await previewPromotion(test, { ...to, parts });
  return applyPromotion(test, { ...to, parts, token: again.token, confirmReveal });
}

const boards = async (a: Actor) => (await db().from("dashboards").select("id, name, owner_id").eq("workspace_id", a.workspaceId).throwOnError()).data!;
const settingsOf = async (a: Actor) => (await db().from("widgets").select("metric_ids, settings").eq("workspace_id", a.workspaceId).throwOnError()).data!;
const widgets = async (a: Actor) => (await db().from("widgets").select("id, dashboard_id, metric_ids, w").eq("workspace_id", a.workspaceId).order("id").throwOnError()).data!;

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

describe("Promotion of a Dashboard", () => {
  it("drops a forecast's recipe that no longer names the Metrics the target Widget draws", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const b = await createMetric(test, { name: "Orders" }, hooks);
    const board = await createDashboard(test, "Shop");
    const widget = await placeWidget(test, board, { type: "spec", template: "forecast", metricIds: [a.id] });
    await promote(test, to);
    const [there] = await settingsOf(live);
    // The target keeps a recipe over Visitors, as a saved forecast does; then only the Metrics change in the source.
    const recipe = { entry: "forecast", slots: { metric: there.metric_ids }, settings: {} };
    await db().from("widgets").update({ settings: { ...(there.settings as object), analysis: recipe } }).eq("workspace_id", live.workspaceId).throwOnError();
    await db().from("widgets").update({ metric_ids: [b.id] }).eq("id", widget).throwOnError();

    await promote(test, to);
    const [now] = await settingsOf(live);
    expect(now.metric_ids).not.toEqual(there.metric_ids);
    expect((now.settings as { analysis?: unknown }).analysis).toBeUndefined();
  });

  it("makes it with its Widgets reading the target's Metrics, without Shares, and updates and takes it back", async () => {
    const { test, live, to, me } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const board = await createDashboard(test, "Shop");
    await placeWidget(test, board, { type: "spec", template: "line", metricIds: [a.id] });

    const first = await promote(test, to);
    const there = (await boards(live))[0];
    expect(there).toMatchObject({ name: "Shop", owner_id: me });
    const target = (await getMetrics(live.workspaceId)).find((m) => m.name === "Visitors")!;
    expect((await widgets(live)).map((w) => [w.dashboard_id, w.metric_ids])).toEqual([[there.id, [target.id]]]);
    expect((await db().from("shares").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toEqual([]);

    await db().from("widgets").update({ w: 9 }).eq("workspace_id", test.workspaceId).throwOnError();
    await db().from("dashboards").update({ name: "Store" }).eq("id", board).throwOnError();
    const second = await promote(test, to);
    expect(second.updated.map((x) => x.name)).toEqual(["Store"]);
    expect((await widgets(live))[0].w).toBe(9);

    await undoPromotion(live, second.id);
    expect((await boards(live))[0].name).toBe("Shop");
    await undoPromotion(live, first.id);
    expect(await boards(live)).toEqual([]);
    expect(await widgets(live)).toEqual([]);
  });

  it("leaves the Snapshot schedule of a new Dashboard to its owner", async () => {
    const { test, live, to } = await setup();
    const boss = await person(live, "member");
    const board = await createDashboard(test, "Weekly");
    await db().from("dashboards").update({ snapshot_every: "week" }).eq("id", board).throwOnError();
    const parts = [{ kind: "dashboard" as const, id: String(board) }];
    const shown = await previewPromotion(test, { ...to, parts });
    const done = await applyPromotion(test, { ...to, parts, token: shown.token, owners: { [String(board)]: boss } } as never);
    expect(done.todo).toContain("Weekly: its owner sets the Snapshot schedule.");
    expect((await db().from("dashboards").select("owner_id, snapshot_every").eq("workspace_id", live.workspaceId).single().throwOnError()).data).toEqual({ owner_id: boss, snapshot_every: null });
  });

  it("deletes a new empty Metric on Undo when only Widgets and Decks of the same Promotion used it", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const board = await createDashboard(test, "Shop");
    await placeWidget(test, board, { type: "spec", template: "line", metricIds: [a.id] });
    await makeDeckFromDashboard(test, board);
    const first = await promote(test, to);
    expect((await undoPromotion(live, first.id)).archived).toEqual([]);
    expect((await db().from("metrics").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toEqual([]);
  });

  it("asks the pinned analysis gate again when only the recipe of a Widget changed", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const board = await createDashboard(test, "Shop");
    const recipe = { entry: "usual", slots: { metric: [a.id] }, settings: {} };
    await placeWidget(test, board, { type: "spec", template: "analysis", metricIds: [], settings: { analysis: recipe } as never });
    await promote(test, to);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("workspace_id", live.workspaceId).throwOnError();
    const [widget] = (await db().from("widgets").select("id, settings").eq("workspace_id", test.workspaceId).throwOnError()).data!;
    const settings = widget.settings as unknown as { analysis: Record<string, unknown> };
    await db().from("widgets").update({ settings: { ...settings, analysis: { entry: "pareto", slots: { metric: [a.id] }, settings: {} } } }).eq("id", widget.id).throwOnError();
    const parts = [{ kind: "dashboard" as const, id: String(board) }];
    const shown = await previewPromotion(test, { ...to, parts });
    await expect(applyPromotion(test, { ...to, parts, token: shown.token })).rejects.toThrow(/not available/);
  });

  it("undoes an update of a saved analysis, which is on no Dashboard", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const b = await createMetric(test, { name: "Buyers" }, hooks);
    const board = await createDashboard(test, "Scratch");
    await placeWidget(test, board, { type: "spec", template: "line", metricIds: [a.id] });
    await db().from("widgets").update({ saved: true, dashboard_id: null, owner_id: test.personId }).eq("workspace_id", test.workspaceId).throwOnError();
    await db().from("dashboards").delete().eq("id", board).throwOnError();
    await promote(test, to);
    await db().from("widgets").update({ metric_ids: [b.id] }).eq("workspace_id", test.workspaceId).throwOnError();
    const second = await promote(test, to);
    expect((await undoPromotion(live, second.id)).skipped).toEqual([]);
    const visitors = (await getMetrics(live.workspaceId)).find((m) => m.name === "Visitors")!;
    expect((await widgets(live))[0].metric_ids).toEqual([visitors.id]);
  });

  it("keeps a new Dashboard that was shared meanwhile", async () => {
    const { test, live, to } = await setup();
    await createDashboard(test, "Kept");
    const first = await promote(test, to);
    const there = (await boards(live))[0];
    const other = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: other, name: "Other", role: "", color: "#000", email: `${other}@example.test`, slack_handle: null }).throwOnError();
    made.people.push(other);
    await db().from("shares").insert({ workspace_id: live.workspaceId, object_type: "dashboard", object_id: there.id, user_id: other, role: "viewer" }).throwOnError();
    const result = await undoPromotion(live, first.id);
    expect(result.skipped).toEqual(["Kept"]);
    expect(await boards(live)).toHaveLength(1);
  });

  it("refuses to draw the target's own Metric that its owner does not see, however the source wrote it", async () => {
    const { test, live, to } = await setup();
    const boss = await person(live, "member");
    const hidden = await createMetric({ ...live, personId: boss, role: "member" }, { name: "Salaries" }, hooks);
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const board = await createDashboard(test, "Shop");
    await placeWidget(test, board, { type: "spec", template: "line", metricIds: [a.id] });
    // The target offers it to the source, where a Widget then reads it as an Offered Metric by the same id.
    await db().from("workspaces").update({ accepts_offers: true }).eq("id", test.workspaceId).throwOnError();
    await makeOffer({ ...live, personId: boss, role: "member" }, { metricId: hidden.id, targetWorkspaceId: test.workspaceId });
    await db().from("widgets").update({ metric_ids: [hidden.id] }).eq("workspace_id", test.workspaceId).throwOnError();
    await expect(promote(test, to)).rejects.toThrow(/do not see/);
    expect(await widgets(live)).toEqual([]);
  });

  it("asks before a shared Dashboard gains a Metric made by the same Promotion, and before Undo draws one again", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const board = await createDashboard(test, "Shop");
    await placeWidget(test, board, { type: "spec", template: "line", metricIds: [a.id] });
    await promote(test, to);
    const there = (await boards(live))[0];
    const viewer = await person(live, "member");
    await db().from("shares").insert({ workspace_id: live.workspaceId, object_type: "dashboard", object_id: there.id, user_id: viewer, role: "viewer" }).throwOnError();

    const b = await createMetric(test, { name: "Buyers" }, hooks);
    await db().from("widgets").update({ metric_ids: [b.id] }).eq("workspace_id", test.workspaceId).throwOnError();
    await expect(promote(test, to)).rejects.toMatchObject({ confirm: "reveal", part: { kind: "dashboard", id: String(board) } });
    const second = await promote(test, to, [{ kind: "dashboard", id: String(board) }]);
    await expect(undoPromotion(live, second.id)).rejects.toMatchObject({ confirm: "reveal" });
    await undoPromotion(live, second.id, { confirmReveal: true });
    const visitors = (await getMetrics(live.workspaceId)).find((m) => m.name === "Visitors")!;
    expect((await widgets(live))[0].metric_ids).toEqual([visitors.id]);
  });
});
