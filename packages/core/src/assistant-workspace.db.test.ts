// A new Workspace by spoken yes and by a program's key, against the database (spec 0134, ticket #3604; GLOSSARY: Assistant Proposal,
// Assistant Connection): the owner, the key in the same connection with the ticks made beforehand, the limits and the refusals.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), mailOn: async () => true, sendMail: vi.fn(async () => {}) }));

import type { KeyActor, Scope } from "./actor";
import { actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import { listMyAssistantCards, setNewWorkspaceScopes, upgradeLegacyConnection } from "./assistant-connections";
import { proposeInvitation } from "./assistant-invitation";
import { confirmAssistantProposal } from "./assistant-proposals";
import { createWorkspaceByProgram, proposeWorkspace } from "./assistant-workspace";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const inAMonth = () => new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace("Create by yes"); cleanups.push(w.cleanup);
  await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", w.id);
  const me = await w.person("owner");
  await db().from("profiles").update({ email: `owner-${me}@example.test` }).eq("id", me);
  const actor = w.actor(me, "owner");
  cleanups.push(async () => {
    const { data } = await db().from("assistant_workspace_creations").select("workspace_id").eq("person_id", me);
    for (const r of data ?? []) if (r.workspace_id) await db().from("workspaces").delete().eq("id", r.workspace_id);
  });
  const actorFor = async (id: number) => (await actorOfKey((await db().from("access_keys").select(KEY_ROW).eq("id", id).single()).data!)) as KeyActor;
  const assistant = async (scopes: Scope[]) => {
    const { id } = await createAccessKey(actor, { name: "Assistant", scopes: ["metrics:read"], expiresOn: inAMonth() });
    const client = `zc_${Math.random().toString(36).slice(2).padEnd(22, "A").slice(0, 22)}`;
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
    cleanups.push(async () => { await db().from("assistant_connections").delete().eq("person_id", me); await db().from("access_keys").delete().eq("id", id); await db().from("oauth_clients").delete().eq("id", client); });
    const { error } = await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client, scopes }).eq("id", id);
    if (error) throw new Error(error.message);
    const connectionId = await upgradeLegacyConnection(actor, id);
    return { key: await actorFor(id), connectionId };
  };
  return { w, me, actor, actorFor, assistant };
}

/** As if the person had had time to hear it. */
const age = async (person: string) => {
  const { data } = await db().from("assistant_proposals").select("id, created_at, expires_at").eq("person_id", person).eq("state", "open");
  for (const r of data ?? []) {
    const back = (t: string) => new Date(Date.parse(t) - 6000).toISOString();
    await db().from("assistant_proposals").update({ created_at: back(r.created_at), expires_at: back(r.expires_at) }).eq("id", r.id);
  }
};
const request = { name: "Night shift", timeZone: "Europe/Berlin", weekStart: "sunday", yearStartMonth: 4, currency: "EUR" };

describe("a Workspace by spoken yes", () => {
  it("reads back, makes it, and gives the connection the ticked permissions there; three invitations at first, one Workspace a day", async () => {
    const { me, actor, actorFor, assistant } = await setup();
    const { key, connectionId } = await assistant(["metrics:read", "workspaces:create"]);
    await setNewWorkspaceScopes(actor, connectionId, ["metrics:read", "people:invite", "workspaces:create"]);
    expect((await listMyAssistantCards(actor))[0].newWorkspaceScopes).toEqual(["metrics:read", "people:invite"]);
    await expect(proposeWorkspace(key, { name: "No zone" })).rejects.toThrow(/time zone/i);
    const p = await proposeWorkspace(key, request);
    expect(p.readBack).toContain("Night shift");
    await age(me);
    const done = await confirmAssistantProposal(key, p.id);
    expect(done.state).toBe("done");
    const made = done.result as { workspaceId: string; reached: boolean };
    expect(made.reached).toBe(true);
    const { data: ws } = await db().from("workspaces").select("name, time_zone").eq("id", made.workspaceId).single();
    expect(ws).toMatchObject({ name: "Night shift", time_zone: "Europe/Berlin" });
    const { data: there } = await db().from("access_keys").select("id, scopes, connection_id").eq("workspace_id", made.workspaceId);
    expect(there).toEqual([{ id: expect.any(Number), scopes: ["metrics:read", "people:invite"], connection_id: connectionId }]);
    // The same id again makes nothing more.
    expect((await confirmAssistantProposal(key, p.id)).repeated).toBe(true);

    await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", made.workspaceId);
    const newKey = await actorFor(there![0].id);
    for (const n of [1, 2, 3]) {
      const i = await proposeInvitation(newKey, { email: `new-${n}-${me}@example.test` });
      await age(me);
      await confirmAssistantProposal(newKey, i.id);
    }
    await expect(proposeInvitation(newKey, { email: `new-4-${me}@example.test` })).rejects.toThrow();

    const second = await proposeWorkspace(key, { ...request, name: "Day shift" }).then(async (s) => { await age(me); return confirmAssistantProposal(key, s.id); }).catch((e: Error) => e);
    expect((second as Error).message).toMatch(/day/i);
  });

  it("is refused without the permission", async () => {
    const { assistant } = await setup();
    const { key } = await assistant(["metrics:read"]);
    await expect(proposeWorkspace(key, request)).rejects.toThrow();
  });
});

describe("a Workspace by a program's key", () => {
  it("is made at once, and the key does not reach it; an assistant's key is sent to propose", async () => {
    const { actor, actorFor, assistant } = await setup();
    const { id } = await createAccessKey(actor, { name: "Script", scopes: ["workspaces:create"], expiresOn: inAMonth() });
    cleanups.push(async () => { await db().from("access_keys").delete().eq("id", id); });
    const made = await createWorkspaceByProgram(await actorFor(id), request);
    expect(made.reached).toBe(false);
    expect((await db().from("access_keys").select("id").eq("workspace_id", made.workspaceId)).data).toEqual([]);
    const { key } = await assistant(["metrics:read", "workspaces:create"]);
    await expect(createWorkspaceByProgram(key, request)).rejects.toThrow(/propose_workspace/);
  });
});
