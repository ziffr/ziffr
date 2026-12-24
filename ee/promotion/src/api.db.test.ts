// Promotion over the API (spec 0136) against the database: who may list and preview with a key, and what is left out.
import type { KeyActor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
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
      const o = await offeredSetup(cleanups);
      await o.offer();
      // The maker owns the Dashboard, so both they and their key may promote it.
      const board = { id: o.board };
      await db().from("dashboards").update({ owner_id: o.maker }).eq("id", board.id).throwOnError();
      await db().from("widgets").insert({ workspace_id: o.target, owner_id: o.maker, dashboard_id: board.id, saved: false, title: "Money", template: "number", metric_ids: [o.metric.id], settings: {}, x: 0, y: 0, w: 2, h: 2 }).throwOnError();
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
    } finally {
      for (const c of cleanups.reverse()) await c().catch(() => {});
    }
  });
});
