// A key's "Ask them now" to someone on Microsoft Teams (spec 0138, spec 0076), against the database and a fake Microsoft:
// Teams takes one message per Metric, so the programs' daily limit of first asks counts each of them.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { KeyActor } from "./actor";
import { changeMetricsWithKey } from "./api-metric-changes";
import { db } from "./db";
import { startTeamsConnect } from "./teams-connection";
import { receiveTeamsActivity } from "./teams-inbound";
import { forgetTeamsPeople } from "./teams-people";
import { workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";

vi.mock("./combined-switch", () => ({ combinedPromptsOn: () => true }));

let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeAll(async () => { teams = await fakeTeams(); });
afterAll(async () => { await teams.stop(); });
const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
let tenant: string | null = null;
afterEach(async () => {
  forgetTeamsPeople();
  if (tenant) await db().from("teams_installs").delete().eq("tenant_id", tenant);
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

type Chat = ReturnType<typeof teams.member>;
const send = (c: Chat, change: Record<string, unknown>) => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({
  conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change,
}));

describe("a key asking a Teams recipient", () => {
  it("sends no more messages than the limit of first asks, and says how many wait", async () => {
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 72).toString("base64");
    const w = await workspace();
    cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    tenant = randomUUID();
    await send(teams.member({ tenantId: tenant }), { text: `connect ${(await startTeamsConnect(w.actor(sara))).code}` });
    const ann = await w.person("member");
    const email = `ann-${randomUUID().slice(0, 8)}@example.test`;
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
    await db().from("profiles").update({ auth_user_id: data.user.id }).eq("id", ann);
    await send(teams.member({ tenantId: tenant, userPrincipalName: email }), { type: "installationUpdate", action: "add" });
    await db().from("delivery_preferences").insert({ workspace_id: w.id, user_id: ann, kind: "prompt", connector: "teams" });
    const metrics = [];
    for (let i = 0; i < 7; i++) metrics.push(await w.metric(sara, { name: `Visits ${i}` }));

    const key = { ...w.actor(sara, "owner"), key: { id: "0", scopes: ["metrics:edit"] } } as unknown as KeyActor;
    const done = await changeMetricsWithKey(key, { metrics: metrics.map((m) => m.slug), change: "submitters", mode: "add", person: ann, ask_now: true });

    expect(done).toMatchObject({ changed: 7 });
    expect(done.note).toMatch(/Not asked now for 2/);
    const sent = (await db().from("deliveries").select("connector").eq("workspace_id", w.id).eq("recipient_id", ann).eq("kind", "prompt")).data ?? [];
    // Five Teams messages; the one email listing the same five is another way of the same asks.
    expect(sent.map((d) => d.connector as string).sort()).toEqual(["email", ...Array(5).fill("teams")]);
  });
});
