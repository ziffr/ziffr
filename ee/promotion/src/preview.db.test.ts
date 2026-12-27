// Promotion (spec 0136): the preview between two Workspaces of one Organisation against the database: New, Changed,
// Same, Changed in both, pairs, what a selection pulls in, breaking changes, hidden parts and who may ask.
import type { Actor } from "@ziffr/core/actor";
import { createDashboard } from "@ziffr/core/dashboards";
import { db } from "@ziffr/core/db";
import { createMetric } from "@ziffr/core/metrics";
import { readBases } from "./bases";
import { readSide } from "./definitions";
import { recordPromoted } from "./preview";
import { confirmPair, previewPromotion, undoPair, type PreviewPart, type PromotionPreview } from "./index";

const hooks = { recordCreated: async () => {}, promptSubmitter: async () => {} };
const made = { people: [] as string[], workspaces: [] as string[], organisations: [] as string[] };

async function person(name: string): Promise<string> {
  const id = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id, name, role: "", color: "#000", email: null, slack_handle: null }).throwOnError();
  made.people.push(id);
  return id;
}

async function workspace(organisationId: string, owners: string[], name: string): Promise<string> {
  const { data } = await db().from("workspaces").insert({ name: `${name} ${crypto.randomUUID()}`, organisation_id: organisationId }).select("id").single().throwOnError();
  made.workspaces.push(data!.id);
  for (const user_id of owners) await db().from("memberships").insert({ workspace_id: data!.id, user_id, role: "owner" }).throwOnError();
  return data!.id as string;
}

/** Two Workspaces of one new Organisation with one Owner of both. */
async function setup() {
  const me = await person("Owner");
  const { data } = await db().from("organisations").insert({ name: `Org ${crypto.randomUUID()}` }).select("id").single().throwOnError();
  made.organisations.push(data!.id);
  const [test, live] = [await workspace(data!.id, [me], "Test"), await workspace(data!.id, [me], "Live")];
  const at = (workspaceId: string, personId = me) => ({ workspaceId, personId, role: "owner" }) as Actor;
  return { me, organisationId: data!.id as string, test: at(test), live: at(live), at };
}

const part = (p: PromotionPreview, name: string): PreviewPart => {
  const found = p.parts.find((x) => x.name === name);
  if (!found) throw new Error(`no part ${name}`);
  return found;
};

const rename = (metricId: number, columns: Record<string, unknown>) => db().from("metrics").update(columns).eq("id", metricId).throwOnError();

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

describe("previewPromotion", () => {
  it("shows New, proposes a pair, then Same, Changed and Changed in both", async () => {
    const { test, live } = await setup();
    const source = await createMetric(test, { name: "Visitors", description: "New" }, hooks);
    const target = await createMetric(live, { name: "Visitors", description: "Old" }, hooks);
    const to = { targetWorkspaceId: live.workspaceId };

    const first = await previewPromotion(test, to);
    expect(part(first, "Visitors")).toMatchObject({ status: "new", targetId: null });
    expect(first.proposedPairs).toEqual([{ kind: "metric", sourceId: String(source.id), targetId: String(target.id), name: "Visitors" }]);
    expect(JSON.stringify(first)).not.toContain("lineage");

    await confirmPair(test, { ...to, pairs: [{ kind: "metric", sourceId: String(source.id), targetId: String(target.id) }] });
    const paired = part(await previewPromotion(test, to), "Visitors");
    expect(paired.status).toBe("changed");
    expect(paired.changes).toEqual([expect.objectContaining({ field: "description", was: "Old", now: "New", changedSide: null, defaultTake: true })]);

    await rename(target.id, { description: "New" });
    const same = await previewPromotion(test, to);
    expect(part(same, "Visitors").status).toBe("same");
    await recordPromoted(test, { ...to, parts: [{ kind: "metric", id: String(source.id) }] });

    await rename(source.id, { description: "People who came" });
    const changed = part(await previewPromotion(test, to), "Visitors");
    expect(changed.status).toBe("changed");
    expect(changed.changes).toEqual([expect.objectContaining({ field: "description", now: "People who came", changedSide: "source", defaultTake: true })]);

    await rename(target.id, { description: "Guests" });
    const both = await previewPromotion(test, to);
    expect(part(both, "Visitors").status).toBe("changed_in_both");
    expect(part(both, "Visitors").changes[0]).toMatchObject({ changedSide: "both", defaultTake: false });
    expect(both.token).not.toBe(same.token);
    expect((await previewPromotion(test, to)).token).toBe(both.token);

    // Only the target changed: it stays unless taken.
    await recordPromoted(test, { ...to, parts: [{ kind: "metric", id: String(source.id) }] });
    expect(part(await previewPromotion(test, to), "Visitors").changes[0]).toMatchObject({ field: "description", changedSide: "target", defaultTake: false });

    await rename(source.id, { archived_at: new Date().toISOString() });
    expect((await previewPromotion(test, to)).noLongerInSource).toEqual([{ kind: "metric", targetId: String(target.id), name: "Visitors" }]);

    await undoPair(test, { ...to, kind: "metric", id: String(target.id) });
    expect((await previewPromotion(test, to)).noLongerInSource).toEqual([]);
  });

  it("pulls in what a ticked Dashboard needs, and warns before a unit changes values", async () => {
    const { me, test, live } = await setup();
    const revenue = await createMetric(test, { name: "Revenue" }, hooks);
    const boardId = await createDashboard(test, "Board");
    await db().from("widgets").insert({ workspace_id: test.workspaceId, owner_id: me, dashboard_id: boardId, saved: false, title: "Money", template: "number", metric_ids: [revenue.id], settings: {}, x: 0, y: 0, w: 2, h: 2 }).throwOnError();
    const to = { targetWorkspaceId: live.workspaceId };

    const preview = await previewPromotion(test, { ...to, parts: [{ kind: "dashboard", id: String(boardId) }] });
    expect(part(preview, "Board")).toMatchObject({ status: "new", selected: true, requiredBy: [], needs: [{ kind: "metric", id: String(revenue.id) }] });
    expect(part(preview, "Revenue")).toMatchObject({ selected: true, requiredBy: ["Board"] });

    const existing = await createMetric(live, { name: "Revenue", unit: "USD" }, hooks);
    await confirmPair(test, { ...to, pairs: [{ kind: "metric", sourceId: String(revenue.id), targetId: String(existing.id) }] });
    await rename(revenue.id, { unit: "EUR" });
    await db().from("observations").insert({ workspace_id: live.workspaceId, metric_id: existing.id, period_start: "2026-01-01", value: 1, submitter_id: me, source: "web_form" }).throwOnError();
    const breaking = part(await previewPromotion(test, to), "Revenue").breaking;
    expect(breaking).toEqual([expect.objectContaining({ field: "unit", values: 1 })]);

    await rename(revenue.id, { period: "quarter" });
    expect(part(await previewPromotion(test, to), "Revenue").refusals[0]).toContain("period");
  });

  it("counts hidden parts and never names them", async () => {
    const { organisationId, test, live, at } = await setup();
    const other = await person("Other owner");
    for (const ws of [test.workspaceId, live.workspaceId]) await db().from("memberships").insert({ workspace_id: ws, user_id: other, role: "owner" }).throwOnError();
    expect(organisationId).toBeTruthy();
    await createDashboard(at(test.workspaceId, other), "Private plans");
    await createDashboard(at(live.workspaceId, other), "Private live");
    const preview = await previewPromotion(test, { targetWorkspaceId: live.workspaceId });
    expect(preview.hidden).toEqual({ source: 1, target: 1 });
    expect(JSON.stringify(preview)).not.toContain("Private");
  });

  it("is for an Owner of both Workspaces of one Organisation, in person", async () => {
    const one = await setup();
    const elsewhere = await setup();
    const to = { targetWorkspaceId: one.live.workspaceId };
    await expect(previewPromotion({ ...one.test, key: {} } as unknown as Actor, to)).rejects.toThrow("key");
    await expect(previewPromotion(one.test, { targetWorkspaceId: elsewhere.live.workspaceId })).rejects.toThrow("Owner of both");
    await expect(previewPromotion(one.test, { targetWorkspaceId: "x" })).rejects.toThrow();
    await db().from("memberships").insert({ workspace_id: one.live.workspaceId, user_id: await person("Second"), role: "owner" }).throwOnError();
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", one.live.workspaceId).eq("user_id", one.me).throwOnError();
    await expect(previewPromotion(one.test, to)).rejects.toThrow("Owner of both");
    await db().from("memberships").insert({ workspace_id: elsewhere.live.workspaceId, user_id: one.me, role: "owner" }).throwOnError();
    await expect(previewPromotion(one.test, { targetWorkspaceId: elsewhere.live.workspaceId })).rejects.toThrow("same Organisation");
  });

  const insert = async (table: string, row: Record<string, unknown>): Promise<string> => String((await db().from(table).insert(row).select("id").single().throwOnError()).data!.id);
  const board = (ws: string, owner: string, name: string) => insert("dashboards", { workspace_id: ws, owner_id: owner, name });
  const widget = (ws: string, owner: string, dashboard: string, metricIds: number[]) =>
    insert("widgets", { workspace_id: ws, owner_id: owner, dashboard_id: Number(dashboard), saved: false, title: "Shown", template: "number", metric_ids: metricIds, settings: {}, x: 0, y: 0, w: 2, h: 2 });

  it("covers a Deck a viewer may not read whole", async () => {
    const { test, live, at } = await setup();
    const other = await person("Deck owner");
    await db().from("memberships").insert({ workspace_id: test.workspaceId, user_id: other, role: "owner" }).throwOnError();
    const cover = { id: "sl_1", type: "cover", metrics: [], options: {}, answers: [], headline: "Plan", hidden: false };
    const document = (slides: unknown[]) => ({ format: "ziffr.deck/1", design: "band", emphasis: "quiet", slides });
    const deck = await insert("decks", { workspace_id: test.workspaceId, owner_id: at(test.workspaceId, other).personId, name: "Theirs", made: true, document: document([cover, { ...cover, id: "sl_2", headline: "Secret slide", hidden: true }]) });
    await db().from("shares").insert({ workspace_id: test.workspaceId, object_type: "deck", object_id: Number(deck), user_id: test.personId, role: "viewer" }).throwOnError();
    const preview = await previewPromotion(test, { targetWorkspaceId: live.workspaceId });
    expect(part(preview, "Theirs")).toMatchObject({ status: "refused", changes: [] });
    expect(JSON.stringify(preview)).not.toContain("Secret slide");
  });

  it("covers a part that reads an id the person is not served", async () => {
    const { me, test, live } = await setup();
    const elsewhere = await setup();
    const foreign = await createMetric(elsewhere.test, { name: "Foreign secret" }, hooks);
    const id = await board(test.workspaceId, me, "Borrowed");
    await widget(test.workspaceId, me, id, [foreign.id]);
    const preview = await previewPromotion(test, { targetWorkspaceId: live.workspaceId });
    expect(part(preview, "Borrowed")).toMatchObject({ status: "refused", changes: [], warnings: [] });
    expect(JSON.stringify(preview)).not.toContain("Foreign secret");
  });

  it("locks another owner's Workflow", async () => {
    const { me, test, live } = await setup();
    const other = await person("Workflow owner");
    await db().from("memberships").insert({ workspace_id: live.workspaceId, user_id: other, role: "owner" }).throwOnError();
    const config = (days: number) => ({ dueWorkingDays: days, steps: [] });
    const mine = await insert("workflows", { workspace_id: test.workspaceId, owner_id: me, name: "Monthly", config: config(3) });
    const theirs = await insert("workflows", { workspace_id: live.workspaceId, owner_id: other, name: "Monthly", config: config(5) });
    const to = { targetWorkspaceId: live.workspaceId };
    await confirmPair(test, { ...to, pairs: [{ kind: "workflow", sourceId: mine, targetId: theirs }] });
    expect(part(await previewPromotion(test, to), "Monthly").refusals).toEqual(["Only the Workflow's owner changes it."]);
  });

  it("leaves out the words of a Checklist Item the person may not read", async () => {
    const { test, live } = await setup();
    const other = await person("Item owner");
    await db().from("memberships").insert({ workspace_id: test.workspaceId, user_id: other, role: "owner" }).throwOnError();
    const item = { type: "checklist", kind: "info", id: "it_1", text: "Secret words", day: 1, people: [other], groups: [], readGroup: 999999 };
    await insert("workflows", { workspace_id: test.workspaceId, owner_id: other, name: "Kept", config: { dueWorkingDays: 3, steps: [item] } });
    const preview = await previewPromotion(test, { targetWorkspaceId: live.workspaceId });
    expect(part(preview, "Kept")).toMatchObject({ status: "refused", changes: [] });
    expect(JSON.stringify(preview)).not.toContain("Secret words");
  });

  it("reads every last promoted part, past one page", async () => {
    const { test, live } = await setup();
    const [workspace_a, workspace_b] = [test.workspaceId, live.workspaceId].sort();
    await db().from("promotion_bases").insert(Array.from({ length: 1005 }, () => ({ workspace_a, workspace_b, kind: "metric", lineage_id: crypto.randomUUID(), fields: {} }))).throwOnError();
    expect((await readBases(test.workspaceId, live.workspaceId)).last.size).toBe(1005);
  });

  it("refuses a Workspace that is closed, importing or being deleted, and a paused person", async () => {
    const { me, organisationId, test, live } = await setup();
    const to = { targetWorkspaceId: live.workspaceId };
    for (const [workspaceId, column] of [[live.workspaceId, "closed_by_admin_at"], [test.workspaceId, "importing_at"], [live.workspaceId, "deleting_at"]]) {
      await db().from("workspaces").update({ [column]: new Date().toISOString() }).eq("id", workspaceId).throwOnError();
      await expect(previewPromotion(test, to)).rejects.toThrow("takes no part");
      await db().from("workspaces").update({ [column]: null }).eq("id", workspaceId).throwOnError();
    }
    await db().from("organisation_blocks").insert({ organisation_id: organisationId, person_id: me, blocked_by: me }).throwOnError();
    await expect(previewPromotion(test, to)).rejects.toThrow("paused");
  });

  it("undoes a pair only where the source has the part and no third Workspace does", async () => {
    const { me, organisationId, test, live } = await setup();
    const source = await createMetric(test, { name: "Orders" }, hooks);
    const target = await createMetric(live, { name: "Orders" }, hooks);
    const to = { targetWorkspaceId: live.workspaceId };
    const undo = () => undoPair(test, { ...to, kind: "metric", id: String(target.id) });
    await expect(undo()).rejects.toThrow();
    await confirmPair(test, { ...to, pairs: [{ kind: "metric", sourceId: String(source.id), targetId: String(target.id) }] });
    const third = await workspace(organisationId, [me], "Third");
    const copy = await createMetric({ ...test, workspaceId: third }, { name: "Orders" }, hooks);
    const { data } = await db().from("metrics").select("lineage_id").eq("id", target.id).single().throwOnError();
    await rename(copy.id, { lineage_id: data!.lineage_id });
    await expect(undo()).rejects.toThrow("third Workspace");
  });

  it("pairs a list at once, counts each Metric's values and takes a part ticked twice once", async () => {
    const { me, test, live } = await setup();
    const make = async (name: string, values: number) => {
      const source = await createMetric(test, { name, unit: "EUR" }, hooks);
      const target = await createMetric(live, { name, unit: "USD" }, hooks);
      for (let month = 1; month <= values; month++) await db().from("observations").insert({ workspace_id: live.workspaceId, metric_id: target.id, period_start: `2026-0${month}-01`, value: 1, submitter_id: me, source: "web_form" }).throwOnError();
      return { kind: "metric" as const, sourceId: String(source.id), targetId: String(target.id) };
    };
    const pairs = [await make("Costs", 1), await make("Margin", 2)];
    const to = { targetWorkspaceId: live.workspaceId };
    await expect(confirmPair(test, { ...to, pairs: [pairs[0], { ...pairs[1], targetId: pairs[0].targetId }] })).rejects.toThrow("one other part");
    await confirmPair(test, { ...to, pairs: [...pairs, pairs[0]] });
    const ticked = { kind: "metric" as const, id: pairs[0].sourceId };
    const preview = await previewPromotion(test, { ...to, parts: [ticked, ticked] });
    expect(part(preview, "Costs").breaking).toEqual([expect.objectContaining({ values: 1 })]);
    expect(part(preview, "Margin").breaking).toEqual([expect.objectContaining({ values: 2 })]);
    expect(preview.parts.filter((p) => p.selected).map((p) => p.name)).toEqual(["Costs"]);
  });

  it("slows one person down who asks too often", async () => {
    const { test } = await setup();
    const ask = () => previewPromotion(test, { targetWorkspaceId: "x" });
    for (let i = 0; i < 30; i++) await expect(ask()).rejects.not.toThrow("Slow down");
    await expect(ask()).rejects.toThrow("Slow down");
  });

  it("keeps example Metrics out of a template and locks another person's", async () => {
    const { test, live } = await setup();
    const other = await person("Template creator");
    const lineage_id = crypto.randomUUID();
    for (const [workspace_id, ids] of [[test.workspaceId, [11]], [live.workspaceId, [22]]] as const) {
      await insert("team_templates", { workspace_id, lineage_id, owner_id: other, name: "Layout", description: "", kind: "widget", view: "number", slots: [{ label: "Value", exampleIds: ids }], body: {}, w: 3, h: 2 });
    }
    expect(part(await previewPromotion(test, { targetWorkspaceId: live.workspaceId }), "Layout")).toMatchObject({ status: "same", changes: [] });
    const { error } = await db().from("team_templates").update({ w: 4 }).eq("workspace_id", test.workspaceId);
    expect(error).toBeNull();
    expect(part(await previewPromotion(test, { targetWorkspaceId: live.workspaceId }), "Layout")).toMatchObject({ status: "changed", refusals: ["Only the template's creator changes it."] });
  });

  it("covers a template made from an Offered Metric the person is not served, and never loses its mark", async () => {
    const { test, live } = await setup();
    await insert("team_templates", { workspace_id: test.workspaceId, owner_id: test.personId, name: "Marked", description: "", kind: "widget", view: "number", slots: [], body: { offered: [999999902, 999999901] }, w: 3, h: 2 });
    expect(part(await previewPromotion(test, { targetWorkspaceId: live.workspaceId }), "Marked")).toMatchObject({ status: "refused", changes: [] });
    const marked = [...(await readSide(test)).parts.values()].find((p) => p.name === "Marked")!;
    expect(marked).toMatchObject({ covers: true, fields: { body: { offered: ["§offered:999999901", "§offered:999999902"] } } });
    expect([...marked.offered.keys()].sort()).toEqual([999999901, 999999902]);
  });

  it("records only what the target holds", async () => {
    const { test, live } = await setup();
    const source = await createMetric(test, { name: "Visits" }, hooks);
    const to = { targetWorkspaceId: live.workspaceId };
    await recordPromoted(test, { ...to, parts: [{ kind: "metric", id: String(source.id) }] });
    expect((await readBases(test.workspaceId, live.workspaceId)).last.size).toBe(0);
  });

  it("sees a change of capitals as a change", async () => {
    const { test, live } = await setup();
    const source = await createMetric(test, { name: "Sales", description: "net" }, hooks);
    const target = await createMetric(live, { name: "Sales", description: "net" }, hooks);
    const to = { targetWorkspaceId: live.workspaceId };
    const parts = [{ kind: "metric" as const, id: String(source.id) }];
    await confirmPair(test, { ...to, pairs: [{ kind: "metric", sourceId: parts[0].id, targetId: String(target.id) }] });
    await recordPromoted(test, { ...to, parts });
    const before = (await previewPromotion(test, to)).token;
    await rename(source.id, { description: "NET" });
    const after = await previewPromotion(test, to);
    expect(part(after, "Sales").changes).toEqual([expect.objectContaining({ field: "description", changedSide: "source" })]);
    expect(after.token).not.toBe(before);
  });

});
