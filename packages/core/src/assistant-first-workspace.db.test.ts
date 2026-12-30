// An assistant connected before the first Workspace, against the database (spec 0134, ticket #3605; GLOSSARY: Assistant Connection):
// what the consent answer needs, what the connection can do before and after, and everything that ends or refuses it.
import { createHash, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
// Set to make the step after the Workspace and its key exist throw, once.
const broken = vi.hoisted(() => ({ next: false }));
vi.mock("./page-data", async (original) => {
  const real = await original<typeof import("./page-data")>();
  return {
    ...real,
    createWorkspace: async (...args: Parameters<typeof real.createWorkspace>) => {
      const id = await real.createWorkspace(...args);
      if (broken.next) { broken.next = false; throw new Error("broken off"); }
      return id;
    },
  };
});
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), mailOn: async () => true, sendMail: vi.fn(async () => {}) }));

import { approveFirstConnection, assistantDoor, firstWorkspaceDoor, listMyAssistantCards, mayConnectWithoutWorkspace, tokenRequest } from "./assistant-connections";
import { confirmFirstWorkspace, disconnectFirstConnection, listMyFirstConnections, proposeFirstWorkspace } from "./assistant-first-workspace";
import { db } from "./db";
import { sendMail } from "./mail";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

const verifier = "v".repeat(64);
const request = { name: "Corner shop", timeZone: "Europe/Berlin" };

/** A person who is a member nowhere, and a registered assistant asking to connect. */
async function setup() {
  const w = await workspace("Before the first"); cleanups.push(w.cleanup);
  const me = await w.person("member");
  await db().from("profiles").update({ email: `first-${me}@example.test` }).eq("id", me);
  await w.dropMember(me);
  const client = `zc_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
  await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
  cleanups.push(async () => {
    const { data } = await db().from("assistant_workspace_creations").select("workspace_id").eq("person_id", me);
    await db().from("assistant_connections").delete().eq("person_id", me);
    for (const r of data ?? []) if (r.workspace_id) await db().from("workspaces").delete().eq("id", r.workspace_id);
    await db().from("oauth_clients").delete().eq("id", client);
  });
  const params = { response_type: "code", client_id: client, redirect_uri: "https://assistant.example.test/cb", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" };
  const connect = async () => {
    const { redirect, connectionId } = await approveFirstConnection(me, params, { create: true, newWorkspaceScopes: ["metrics:read", "workspaces:create"], endsOn: inAMonth() });
    const code = new URL(redirect).searchParams.get("code")!;
    const tokens = await tokenRequest({ grant_type: "authorization_code", code, client_id: client, redirect_uri: params.redirect_uri, code_verifier: verifier });
    return { connectionId, tokens };
  };
  return { w, me, client, params, connect };
}
const inAMonth = () => new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10);
/** As if the person had had time to hear it. */
const age = async (connectionId: string, ms = 6000) => {
  const { data } = await db().from("assistant_connections").select("first_proposed_at").eq("id", connectionId).single();
  await db().from("assistant_connections").update({ first_proposed_at: new Date(Date.parse(data!.first_proposed_at) - ms).toISOString() }).eq("id", connectionId);
};

describe("an assistant before the first Workspace", () => {
  it("gets no key, makes the Workspace once after a yes, and is then an ordinary connection with the ticked permissions", async () => {
    const { me, client, connect } = await setup();
    const { connectionId, tokens } = await connect();
    expect(tokens.scope).toBe("workspaces:create");
    expect(await assistantDoor(tokens.access_token)).toBeNull();
    const first = (await firstWorkspaceDoor(tokens.access_token))!;
    expect(first).toMatchObject({ personId: me, connectionId });
    // It refreshes while it has no key yet.
    const again = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client });

    await expect(proposeFirstWorkspace(first, { name: "No zone" })).rejects.toThrow(/time zone/i);
    const p = await proposeFirstWorkspace(first, request);
    expect(p.readBack).toContain("Corner shop");
    await expect(confirmFirstWorkspace(first, p.id)).rejects.toThrow();
    await age(connectionId);
    await expect(confirmFirstWorkspace(first, "x".repeat(22))).rejects.toThrow();
    const done = await confirmFirstWorkspace(first, p.id);
    const made = done.result as { workspaceId: string; reached: boolean };
    expect(made.reached).toBe(true);
    const { data: keys } = await db().from("access_keys").select("workspace_id, scopes, connection_id, created_by").eq("connection_id", connectionId);
    expect(keys).toEqual([{ workspace_id: made.workspaceId, scopes: ["metrics:read"], connection_id: connectionId, created_by: me }]);
    const { data: c } = await db().from("assistant_connections").select("may_make_first_workspace, default_workspace_id").eq("id", connectionId).single();
    expect(c).toEqual({ may_make_first_workspace: false, default_workspace_id: made.workspaceId });
    const { data: log } = await db().from("audit_events").select("kind").eq("workspace_id", made.workspaceId);
    expect(log!.map((l) => l.kind)).toEqual(expect.arrayContaining(["assistant.connected", "assistant.workspace_created"]));

    // The bare door is shut for good: nothing more is made with it, and the ordinary one is open.
    expect(await firstWorkspaceDoor(again.access_token)).toBeNull();
    await expect(confirmFirstWorkspace(first, p.id)).rejects.toThrow();
    await expect(proposeFirstWorkspace(first, request)).rejects.toThrow();
    const door = (await assistantDoor(again.access_token))!;
    expect(door.view.multi).toBe(true);
    expect((await listMyAssistantCards({ personId: me, workspaceId: made.workspaceId, role: "owner" }))[0].rows.map((r) => r.workspaceId)).toEqual([made.workspaceId]);
    const { data: kept } = await db().from("assistant_proposals").select("state, workspace_id").eq("person_id", me);
    expect(kept).toEqual([{ state: "done", workspace_id: null }]);
  });

  it("counts someone who holds only their own practice workspace as having none, and never reaches it", async () => {
    const { w, me, client, connect } = await setup();
    const practice = async () => {
      const { data } = await db().from("workspaces").insert({ name: "Practice", practice_for: me }).select("id").single().throwOnError();
      cleanups.push(async () => { await db().from("workspaces").delete().eq("id", data!.id); });
      await db().from("memberships").insert({ workspace_id: data!.id, user_id: me, role: "owner" }).throwOnError();
      return data!.id as string;
    };
    const before = await practice();
    expect(await mayConnectWithoutWorkspace(me)).toBe(true);
    const { connectionId, tokens } = await connect();
    // A practice workspace that arrives while it waits (made in the background at sign-in) ends nothing.
    await db().from("workspaces").delete().eq("id", before).throwOnError();
    const mine = await practice();
    const again = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client });
    expect(again.scope).toBe("workspaces:create");
    expect(await assistantDoor(again.access_token)).toBeNull();
    const first = (await firstWorkspaceDoor(again.access_token))!;
    const p = await proposeFirstWorkspace(first, request);
    await age(connectionId);
    const made = (await confirmFirstWorkspace(first, p.id)).result as { workspaceId: string; reached: boolean };
    expect(made.reached).toBe(true);
    const { data: keys } = await db().from("access_keys").select("workspace_id").eq("connection_id", connectionId);
    expect(keys).toEqual([{ workspace_id: made.workspaceId }]);
    expect(made.workspaceId).not.toBe(mine);
    expect((await assistantDoor(again.access_token))).not.toBeNull();
    // A Workspace of someone else still counts.
    await db().from("memberships").insert({ workspace_id: w.id, user_id: me, role: "guest" }).throwOnError();
    expect(await mayConnectWithoutWorkspace(me)).toBe(false);
  });

  it("is connected only on a tick, only for someone who is a member nowhere, and ends with a membership or a removal", async () => {
    const { w, me, params, connect } = await setup();
    await expect(approveFirstConnection(me, params, { create: false, newWorkspaceScopes: ["metrics:read"], endsOn: inAMonth() })).rejects.toThrow(/Create Workspaces/);
    await expect(approveFirstConnection(me, params, { create: true, newWorkspaceScopes: [], endsOn: inAMonth() })).rejects.toThrow();
    const member = await w.person("member");
    await expect(approveFirstConnection(member, params, { create: true, newWorkspaceScopes: ["metrics:read"], endsOn: inAMonth() })).rejects.toThrow();

    const one = await connect();
    expect((await listMyFirstConnections(me)).map((c) => c.id)).toEqual([one.connectionId]);
    await expect(disconnectFirstConnection(member, one.connectionId)).rejects.toThrow();
    await disconnectFirstConnection(me, one.connectionId);
    expect(await firstWorkspaceDoor(one.tokens.access_token)).toBeNull();

    const two = await connect();
    const first = (await firstWorkspaceDoor(two.tokens.access_token))!;
    const p = await proposeFirstWorkspace(first, request);
    await age(two.connectionId);
    await db().from("memberships").insert({ workspace_id: w.id, user_id: me, role: "member" });
    expect(await mayConnectWithoutWorkspace(me)).toBe(false);
    await expect(confirmFirstWorkspace(first, p.id)).rejects.toThrow();
    // Leaving again does not bring it back.
    await w.dropMember(me);
    expect(await firstWorkspaceDoor(two.tokens.access_token)).toBeNull();
    await expect(tokenRequest({ grant_type: "refresh_token", refresh_token: two.tokens.refresh_token, client_id: params.client_id })).rejects.toThrow();
  });

  it("forgets a proposal after ten minutes", async () => {
    const { connect } = await setup();
    const { connectionId, tokens } = await connect();
    const first = (await firstWorkspaceDoor(tokens.access_token))!;
    const p = await proposeFirstWorkspace(first, request);
    await age(connectionId, 11 * 60_000);
    await expect(confirmFirstWorkspace(first, p.id)).rejects.toThrow();
  });

  it("counts the day's proposals per person, over all their connections", async () => {
    const { me, connect } = await setup();
    const one = await connect();
    const two = await connect();
    const take = async (id: string) => (await db().rpc("assistant_first_attempt", { p_connection: id, p_person: me, p_daily: 3 })).data;
    expect([await take(one.connectionId), await take(two.connectionId), await take(one.connectionId)]).toEqual([true, true, true]);
    expect(await take(two.connectionId)).toBe(false);
    await disconnectFirstConnection(me, one.connectionId);
    expect(await take((await connect()).connectionId)).toBe(false);
  });

  it("still logs and emails when a step fails after the Workspace exists, and says it is not certain", async () => {
    const { me, connect } = await setup();
    const { connectionId, tokens } = await connect();
    const first = (await firstWorkspaceDoor(tokens.access_token))!;
    const p = await proposeFirstWorkspace(first, request);
    await age(connectionId);
    vi.mocked(sendMail).mockClear();
    broken.next = true;
    await expect(confirmFirstWorkspace(first, p.id)).rejects.toThrow(/not certain/i);
    const { data: row } = await db().from("assistant_proposals").select("state, access_key_id, made").eq("person_id", me).single();
    expect(row!.state).toBe("failed");
    const { data: log } = await db().from("audit_events").select("kind").eq("workspace_id", (row!.made as { workspaceId: string }).workspaceId);
    expect(log!.map((e) => e.kind)).toEqual(expect.arrayContaining(["assistant.connected", "assistant.workspace_created", "assistant_proposal.confirmed", "assistant_proposal.failed"]));
    expect(sendMail).toHaveBeenCalled();
  });
});
