// Promotion over the API (spec 0136) against the database: who may list and preview with a key, and what is left out.
import { REQUESTS_PER_MINUTE } from "@ziffr/core/access-log";
import type { KeyActor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { createDashboard } from "@ziffr/core/dashboards";
import { createDerivedMetric } from "@ziffr/core/derived-metrics";
import { offeredSetup, SECRET_NAME } from "@ziffr/core/test/offered-fixtures";
import { createMetric } from "@ziffr/core/metrics";
import { previewPromotionWithKey, readPromotionsWithKey } from "./api";
import { previewPromotion } from "./preview";

const hooks = { recordCreated: async () => {}, promptSubmitter: async () => {} };
const made = { clients: [] as string[], people: [] as string[], workspaces: [] as string[], organisations: [] as string[] };
const SCOPES = ["promotions:propose", "metrics:read", "dashboards:read", "decks:read"];

async function setup() {
  const me = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id: me, name: "Owner", role: "", color: "#000", email: null, slack_handle: null }).throwOnError();
  made.people.push(me);
  const { data: org } = await db().from("organisations").insert({ name: `Org ${crypto.randomUUID()}` }).select("id").single().throwOnError();
  made.organisations.push(org!.id);
  const workspace = async () => {
    const { data } = await db().from("workspaces").insert({ name: `W ${crypto.randomUUID()}`, organisation_id: org!.id }).select("id").single().throwOnError();
    made.workspaces.push(data!.id);
    await db().from("memberships").insert({ workspace_id: data!.id, user_id: me, role: "owner" }).throwOnError();
    return data!.id as string;
  };
  return { me, source: await workspace(), target: await workspace() };
}

/** A key row and the Actor it makes; `connection` ties it to an Assistant Connection. */
async function key(person: string, workspaceId: string, scopes: string[], connection: string | null): Promise<KeyActor> {
  const { data } = await db().from("access_keys").insert({
    workspace_id: workspaceId, created_by: person, name: "t", scopes, kind: connection ? "assistant" : "program", connection_id: connection,
    secret_hash: crypto.randomUUID(), prefix: crypto.randomUUID(), expires_on: "2999-01-01", oauth_client_id: connection ? made.clients.at(-1)! : null,
  }).select("id").single().throwOnError();
  return { workspaceId, personId: person, role: "owner", key: { id: String(data!.id), scopes } } as unknown as KeyActor;
}

async function connection(person: string, workspaceId: string): Promise<string> {
  const client = `zc_${crypto.randomUUID().replaceAll("-", "").slice(0, 22)}`;
  await db().from("oauth_clients").insert({ id: client, name: "t", redirect_uris: ["http://localhost/cb"] }).throwOnError();
  made.clients.push(client);
  const { data } = await db().from("assistant_connections").insert({ person_id: person, oauth_client_id: client, expires_on: "2999-01-01", default_workspace_id: workspaceId }).select("id").single().throwOnError();
  return data!.id as string;
}

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("assistant_connections").delete().eq("person_id", id);
  for (const id of made.clients) await db().from("oauth_clients").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

describe("Promotion with a key", () => {
  it("previews only for a connection that has every scope in both Workspaces, with no token", async () => {
    const { me, source, target } = await setup();
    await createMetric({ workspaceId: source, personId: me, role: "owner" } as never, { name: "Visitors" }, hooks);
    const id = await connection(me, source);
    const actor = await key(me, source, SCOPES, id);
    await expect(previewPromotionWithKey(actor, { target })).rejects.toThrow(/does not reach/);
    await key(me, target, ["metrics:read", "promotions:propose"], id);
    await expect(previewPromotionWithKey(actor, { target })).rejects.toThrow(/does not reach/);
    await db().from("access_keys").update({ scopes: SCOPES }).eq("connection_id", id).throwOnError();

    const preview = await previewPromotionWithKey(actor, { target });
    expect(preview.parts.map((p) => p.name)).toContain("Visitors");
    expect(preview).not.toHaveProperty("token");
    expect(JSON.stringify(preview)).not.toContain("lineage");
    expect((await readPromotionsWithKey(actor)).targets.map((t) => t.id)).toEqual([target]);

    // The other Workspace's key follows every rule a key follows: one whose free trial ended is not reached.
    await db().from("workspaces").update({ trial_ends_at: "2000-01-01" }).eq("id", target).throwOnError();
    expect((await readPromotionsWithKey(actor)).targets).toEqual([]);
    await expect(previewPromotionWithKey(actor, { target })).rejects.toThrow(/does not reach/);
  });

  it("logs a preview in the other Workspace and keeps that key's limit", async () => {
    const { me, source, target } = await setup();
    const id = await connection(me, source);
    const actor = await key(me, source, SCOPES, id);
    const there = await key(me, target, SCOPES, id);
    await previewPromotionWithKey(actor, { target });
    const log = () => db().from("access_log").select("method, route, status").eq("key_id", Number(there.key.id)).throwOnError();
    expect((await log()).data).toEqual([{ method: "POST", route: "/api/v1/promotions/preview", status: 200 }]);
    await db().from("access_log").insert(Array.from({ length: REQUESTS_PER_MINUTE }, () => ({ key_id: Number(there.key.id), method: "GET", route: "/api/v1/metrics", status: 200, submitted: 0 }))).throwOnError();
    await expect(previewPromotionWithKey(actor, { target })).rejects.toThrow(/Too many calls/);
  });

  it("names the other Workspace of the history only to a connection that reaches it", async () => {
    const { me, source, target } = await setup();
    await db().from("promotions").insert({ source_workspace_id: source, target_workspace_id: target, by_person: me, parts: [], journal: [] }).throwOnError();
    const program = await key(me, source, SCOPES, null);
    expect((await readPromotionsWithKey(program)).items.map((i) => i.other)).toEqual([null]);
    const id = await connection(me, source);
    const actor = await key(me, source, SCOPES, id);
    await key(me, target, SCOPES, id);
    expect((await readPromotionsWithKey(actor)).items[0].other).toMatch(/^W /);
  });

  it("covers another person's Workflow and one with a Send Snapshot step", async () => {
    const { me, source, target } = await setup();
    const other = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: other, name: "Other", role: "", color: "#000" }).throwOnError();
    made.people.push(other);
    await db().from("memberships").insert({ workspace_id: source, user_id: other, role: "member" }).throwOnError();
    const workflow = (name: string, owner: string, steps: unknown[]) => db().from("workflows").insert({ workspace_id: source, owner_id: owner, name, config: { dueWorkingDays: 1, steps } }).throwOnError();
    await workflow("Mine", me, [{ type: "publish", lock: false }]);
    await workflow("Theirs", other, [{ type: "publish", lock: false }]);
    await workflow("Sends", me, [{ type: "send_snapshot" }]);
    const id = await connection(me, source);
    const actor = await key(me, source, SCOPES, id);
    await key(me, target, SCOPES, id);
    const { parts } = await previewPromotionWithKey(actor, { target });
    const status = Object.fromEntries(parts.filter((p) => p.kind === "workflow").map((p) => [p.name, p.status]));
    expect(status).toMatchObject({ Mine: "new", Theirs: "refused", Sends: "refused" });
  });

  it("refuses a missing scope, and a program's own key cannot preview", async () => {
    const { me, source, target } = await setup();
    const program = await key(me, source, SCOPES, null);
    expect((await readPromotionsWithKey(program)).targets).toEqual([]);
    await expect(previewPromotionWithKey(program, { target })).rejects.toThrow(/does not reach/);
    const short = await key(me, source, ["metrics:read"], null);
    await expect(readPromotionsWithKey(short)).rejects.toThrow();
  });

  it("never names an Offered Metric whose Offer does not reach beyond the members", async () => {
    const cleanups: (() => Promise<void>)[] = [];
    try {
      await db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }).throwOnError();
      cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });
      const o = await offeredSetup(cleanups);
      await o.offer();
      // The maker owns the Dashboard, so both they and their key may promote it.
      const board = { id: o.board };
      await db().from("dashboards").update({ owner_id: o.maker }).eq("id", board.id).throwOnError();
      await db().from("widgets").insert({ workspace_id: o.target, owner_id: o.maker, dashboard_id: board.id, saved: false, title: "Money", template: "number", metric_ids: [o.metric.id], settings: {}, x: 0, y: 0, w: 2, h: 2 }).throwOnError();
      // A calculation over the offered number, and a Dashboard that shows it: the Offer does not reach beyond the members.
      await db().from("offers").update({ allow_calculations: true }).eq("target_workspace_id", o.target).throwOnError();
      const owner = o.actor(o.maker, "owner");
      const doubled = await createDerivedMetric(owner, { name: "Doubled secret", formula: `{offered:${o.metric.id}} * 2` });
      const doubles = await createDashboard(owner, "Doubles");
      await db().from("widgets").insert({ workspace_id: o.target, owner_id: o.maker, dashboard_id: doubles, saved: false, title: "Twice", template: "number", metric_ids: [doubled.id], settings: {}, x: 0, y: 0, w: 2, h: 2 }).throwOnError();
      const org = await db().from("workspaces").select("organisation_id").eq("id", o.target).single().throwOnError();
      const next = await db().from("workspaces").insert({ name: `Next ${crypto.randomUUID()}`, organisation_id: org.data!.organisation_id }).select("id").single().throwOnError();
      made.workspaces.push(next.data!.id);
      await db().from("memberships").insert({ workspace_id: next.data!.id, user_id: o.maker, role: "owner" }).throwOnError();

      const onScreen = await previewPromotion(o.actor(o.maker, "owner"), { targetWorkspaceId: next.data!.id });
      expect(JSON.stringify(onScreen)).toContain(SECRET_NAME);

      const id = await connection(o.maker, o.target);
      const actor = await key(o.maker, o.target, SCOPES, id);
      await key(o.maker, next.data!.id, SCOPES, id);
      const byKey = await previewPromotionWithKey(actor, { target: next.data!.id });
      expect(JSON.stringify(byKey)).not.toContain(SECRET_NAME);
      expect(byKey.parts.find((p) => p.name === "Board")).toMatchObject({ status: "refused", changes: [] });
      expect(JSON.stringify(onScreen)).toContain("Doubled secret");
      expect(JSON.stringify(byKey)).not.toContain("Doubled secret");
      expect(byKey.parts.find((p) => p.name === "Doubles")).toMatchObject({ status: "refused", changes: [] });
      // The other side the same: compared from there, the Dashboard of this Workspace is not read into the answer.
      const back = await key(o.maker, next.data!.id, SCOPES, id);
      expect(JSON.stringify(await previewPromotionWithKey(back, { target: o.target }))).not.toContain("Doubled secret");
    } finally {
      for (const c of cleanups.reverse()) await c().catch(() => {});
    }
  });
});
