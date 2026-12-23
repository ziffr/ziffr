// Promotion (spec 0136, ticket #3659): applying and undoing against the database: all or nothing, what a new and an
// existing part take, the stale token, breaking changes, formulas, Totals, Hierarchies, Workflows and Undo.
import type { Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { createDerivedMetric } from "@ziffr/core/derived-metrics";
import { createMetric } from "@ziffr/core/metrics";
import { getMetrics } from "@ziffr/core/workspace-data";
import { createHierarchy, previewHierarchy } from "@ziffr/ee-hierarchies";
import { applyPromotion, type ApplyInput } from "./apply";
import { previewPromotion, type PromotionPreview } from "./index";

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

/** Everything that is new or changed, with the preview's token. */
const all = (p: PromotionPreview) => ({ token: p.token, parts: p.parts.filter((x) => x.status !== "same").map((x) => ({ kind: x.kind, id: x.sourceId })) });

async function promote(test: Actor, to: { targetWorkspaceId: string }, more: Partial<ApplyInput> = {}) {
  const shown = await previewPromotion(test, to);
  const asked = { ...to, ...all(shown) };
  const again = await previewPromotion(test, asked);
  return applyPromotion(test, { ...asked, token: again.token, ...more });
}

const named = async (actor: Actor, name: string) => (await getMetrics(actor.workspaceId)).find((m) => m.name === name);

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

describe("applyPromotion", () => {
  it("makes new Metrics with their formula and updates an existing one's definition only", async () => {
    const { test, live, to, me } = await setup();
    const a = await createMetric(test, { name: "Visitors", description: "People who came" }, hooks);
    const b = await createMetric(test, { name: "Buyers" }, hooks);
    await createDerivedMetric(test, { name: "Conversion", formula: `{${b.slug}} / {${a.slug}}` }, hooks);

    const first = await promote(test, to);
    expect(first.created.map((x) => x.name).sort()).toEqual(["Buyers", "Conversion", "Visitors"]);
    const made1 = (await named(live, "Conversion"))!;
    expect(made1.owner_id).toBe(me);
    expect(made1.formula).toBe(`{${(await named(live, "Buyers"))!.slug}} / {${(await named(live, "Visitors"))!.slug}}`);

    await db().from("metrics").update({ description: "Visitors at the door" }).eq("id", a.id).throwOnError();
    const second = await promote(test, to);
    expect(second.created).toEqual([]);
    expect(second.updated.map((x) => x.name)).toEqual(["Visitors"]);
    expect((await named(live, "Visitors"))!.description).toBe("Visitors at the door");
  });

  it("refuses a stale token and an unticked breaking change, writing nothing", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Revenue", unit: "EUR" }, hooks);
    const shown = await previewPromotion(test, { ...to, parts: [{ kind: "metric", id: String(a.id) }] });
    await db().from("metrics").update({ description: "moved on" }).eq("id", a.id).throwOnError();
    await expect(applyPromotion(test, { ...to, token: shown.token, parts: [{ kind: "metric", id: String(a.id) }] })).rejects.toThrow(/changed/);
    expect(await named(live, "Revenue")).toBeUndefined();

    await promote(test, to);
    await db().from("observations").insert({ metric_id: (await named(live, "Revenue"))!.id, workspace_id: live.workspaceId, period_start: "2026-01-01", value: 5, submitter_id: live.personId, source: "web_form" }).throwOnError();
    await db().from("metrics").update({ unit: "USD" }).eq("id", a.id).throwOnError();
    await expect(promote(test, to)).rejects.toThrow(/Tick it/);
    expect((await named(live, "Revenue"))!.unit).toBe("EUR");
    await promote(test, to, { acceptBreaking: [{ kind: "metric", id: String(a.id) }] });
    expect((await named(live, "Revenue"))!.unit).toBe("USD");
  });

  it("makes a Hierarchy with its items", async () => {
    const { test, live, to } = await setup();
    const tree = { name: "Regions", from: "2026-01", file: "Item,Parent\nAll,\nNorth,All\n" };
    const shown = await previewHierarchy(test, tree);
    await createHierarchy(test, { ...tree, previewKey: shown.previewKey });
    const done = await promote(test, to);
    expect(done.created.map((x) => x.name)).toContain("Regions");
    const items = await db().from("hierarchy_items").select("id").eq("workspace_id", live.workspaceId).throwOnError();
    expect(items.data).toHaveLength(2);
    expect((await previewPromotion(test, to)).parts.find((p) => p.name === "Regions")!.status).toBe("same");
  });
});
