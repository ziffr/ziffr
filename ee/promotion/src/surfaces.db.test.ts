// Promotion (GLOSSARY: Promotion, Dashboard, Widget; spec 0136, ticket #3660): surfaces go across and come back.
import type { Actor } from "@ziffr/core/actor";
import { createDashboard, placeWidget } from "@ziffr/core/dashboards";
import { db } from "@ziffr/core/db";
import { createMetric } from "@ziffr/core/metrics";
import { getMetrics } from "@ziffr/core/workspace-data";
import { applyPromotion } from "./apply";
import { previewPromotion, undoPromotion } from "./index";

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

/** Previews everything that differs and applies it. */
async function promote(test: Actor, to: { targetWorkspaceId: string }) {
  const shown = await previewPromotion(test, to);
  const parts = shown.parts.filter((x) => x.status !== "same").map((x) => ({ kind: x.kind, id: x.sourceId }));
  const again = await previewPromotion(test, { ...to, parts });
  return applyPromotion(test, { ...to, parts, token: again.token });
}

const boards = async (a: Actor) => (await db().from("dashboards").select("id, name, owner_id").eq("workspace_id", a.workspaceId).throwOnError()).data!;
const widgets = async (a: Actor) => (await db().from("widgets").select("id, dashboard_id, metric_ids, w").eq("workspace_id", a.workspaceId).order("id").throwOnError()).data!;

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

describe("Promotion of a Dashboard", () => {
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
});
