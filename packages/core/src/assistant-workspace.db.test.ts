// A new Workspace by spoken yes and by a program's key, against the database (spec 0134, ticket #3604; GLOSSARY: Assistant Proposal,
// Assistant Connection): the owner, the key in the same connection with the ticks made beforehand, the connection's limit and the refusals.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
vi.mock("./mail", async (original) => ({ ...(await original<typeof import("./mail")>()), mailOn: async () => true, sendMail: vi.fn(async () => {}) }));

import type { KeyActor, Scope } from "./actor";
import { actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import { addWorkspaceToConnection, listMyAssistantCards, setConnectionWorkspaceScopes, setNewWorkspaceScopes, upgradeLegacyConnection } from "./assistant-connections";
import { thisWasNotMe, undoAssistantAction } from "./assistant-held";
import { proposeInvitation } from "./assistant-invitation";
import { confirmAssistantProposal } from "./assistant-proposals";
import { createWorkspaceByProgram, proposeWorkspace, workspaceHandler, WorkspacesRateLimited } from "./assistant-workspace";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { sendMail } from "./mail";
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
  it("reads back, makes it, and gives the connection the ticked permissions there; three invitations at first", async () => {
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
  });

  it("has no cap on the number: a second and a fourth Workspace are made the same day", async () => {
    const { me, actor, assistant } = await setup();
    const { key, connectionId } = await assistant(["metrics:read", "workspaces:create"]);
    await setNewWorkspaceScopes(actor, connectionId, ["metrics:read"]);
    for (const n of [1, 2, 3, 4]) {
      const p = await proposeWorkspace(key, { ...request, name: `Shift ${n}` });
      await age(me);
      expect((await confirmAssistantProposal(key, p.id)).state).toBe("done");
    }
    expect((await db().from("assistant_workspace_creations").select("id").eq("person_id", me)).data).toHaveLength(4);
  });

  it("has no cap per connection: the eleventh Workspace joins the same connection", async () => {
    const { me, actor, assistant } = await setup();
    const { key, connectionId } = await assistant(["metrics:read", "workspaces:create"]);
    await setNewWorkspaceScopes(actor, connectionId, ["metrics:read"]);
    for (let n = 1; n <= 11; n++) {
      const p = await proposeWorkspace(key, { ...request, name: `Many ${n}` });
      await age(me);
      expect((await confirmAssistantProposal(key, p.id)).state).toBe("done");
    }
    const { data } = await db().from("access_keys").select("id").eq("connection_id", connectionId).is("revoked_at", null);
    expect(data!.length).toBeGreaterThan(11);
    const [card] = await listMyAssistantCards(actor);
    expect(card.rows.length).toBe(data!.length);
  }, 60_000);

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

  it("is rate limited per person over all their keys; only Workspaces made count", async () => {
    const { me, actor, actorFor, assistant } = await setup();
    const script = async (name: string) => {
      const { id } = await createAccessKey(actor, { name, scopes: ["workspaces:create"], expiresOn: inAMonth() });
      cleanups.push(async () => { await db().from("access_keys").delete().eq("id", id); });
      return actorFor(id);
    };
    const first = await script("One");
    const second = await script("Two");
    // An assistant's Workspace and a refused call take nothing from the program's room.
    const a = await assistant(["metrics:read", "workspaces:create"]);
    await setNewWorkspaceScopes(actor, a.connectionId, ["metrics:read"]);
    const p = await proposeWorkspace(a.key, request);
    await age(me);
    await confirmAssistantProposal(a.key, p.id);
    await expect(createWorkspaceByProgram(first, { name: "No zone" })).rejects.toThrow();
    for (let n = 1; n <= 10; n++) await createWorkspaceByProgram(n % 2 ? first : second, { ...request, name: `Script ${n}` });
    const before = (await db().from("assistant_workspace_creations").select("id").eq("person_id", me)).data!.length;
    for (const key of [first, second]) {
      const refused = await createWorkspaceByProgram(key, request).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(WorkspacesRateLimited);
      expect((refused as WorkspacesRateLimited).retryAfter).toBeGreaterThan(3000);
    }
    expect((await db().from("assistant_workspace_creations").select("id").eq("person_id", me)).data).toHaveLength(before);
    // Calls at the same moment cannot both take the last place.
    await db().from("assistant_workspace_creations").update({ created_at: new Date(Date.now() - 2 * 3600_000).toISOString() }).eq("person_id", me);
    for (let n = 1; n <= 9; n++) await createWorkspaceByProgram(first, { ...request, name: `Later ${n}` });
    const both = await Promise.allSettled([createWorkspaceByProgram(first, request), createWorkspaceByProgram(second, request)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  }, 60_000);

  it("tells its creator by email and writes it into the key's Workspace without naming the new one", async () => {
    const { w, me, actor, actorFor } = await setup();
    const { id } = await createAccessKey(actor, { name: "Script", scopes: ["workspaces:create"], expiresOn: inAMonth() });
    cleanups.push(async () => { await db().from("access_keys").delete().eq("id", id); });
    vi.mocked(sendMail).mockClear();
    const made = await createWorkspaceByProgram(await actorFor(id), request);
    const [mail] = vi.mocked(sendMail).mock.calls.map((c) => JSON.stringify(c[0]));
    expect(mail).toContain(`owner-${me}@example.test`);
    expect(mail).toContain("Night shift");
    expect(mail).toContain("/settings/keys");
    const { data } = await db().from("audit_events").select("*").eq("workspace_id", w.id).eq("kind", "assistant.workspace_created");
    expect(data).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain(made.workspaceId);
    expect(JSON.stringify(data)).not.toContain("Night shift");
  });
});

/** The row in the list of actions that "This was not me" is pressed on. */
const actionOf = async (person: string) => (await db().from("assistant_proposals").select("id").eq("person_id", person).eq("kind", "workspace").single()).data!.id as string;

/** An assistant that has just made "Night shift" by a yes. */
async function made(scopes: Scope[] = ["metrics:read", "workspaces:create"]) {
  const s = await setup();
  const a = await s.assistant(scopes);
  await setNewWorkspaceScopes(s.actor, a.connectionId, ["metrics:read"]);
  const p = await proposeWorkspace(a.key, request);
  await age(s.me);
  vi.mocked(sendMail).mockClear();
  const done = await confirmAssistantProposal(a.key, p.id);
  const workspaceId = (done.result as { workspaceId: string }).workspaceId;
  const live = async () => (await db().from("access_keys").select("id").eq("workspace_id", workspaceId).is("revoked_at", null)).data;
  return { ...s, ...a, workspaceId, live };
}

describe("taking a created Workspace back", () => {
  it("\"This was not me\" takes the assistant's key there away, keeps the Workspace and says where to delete it", async () => {
    const { me, actor, workspaceId, live } = await made();
    const notice = vi.mocked(sendMail).mock.calls.map((c) => JSON.stringify(c[0])).join();
    expect(notice).toContain("switch to the Workspace");
    expect(notice).not.toContain("/settings/workspace");
    expect(await live()).toHaveLength(1);
    const n = await thisWasNotMe(actor, await actionOf(me));
    expect(n.kept.join()).toMatch(/Night shift.*stays.*Settings, then Workspace/);
    expect(await live()).toEqual([]);
    expect((await db().from("workspaces").select("id").eq("id", workspaceId)).data).toHaveLength(1);
  });

  it("does the same for one Undo", async () => {
    const { me, actor, live } = await made();
    const out = await undoAssistantAction(actor, await actionOf(me));
    expect(out).toMatchObject({ outcome: "undone", kept: true });
    expect(await live()).toEqual([]);
  });

  it("ends with the new key taken away when pressed while the creation runs", async () => {
    const { me, actor, assistant } = await setup();
    const { key, connectionId } = await assistant(["metrics:read", "workspaces:create"]);
    await setNewWorkspaceScopes(actor, connectionId, ["metrics:read"]);
    const p = await proposeWorkspace(key, request);
    await age(me);
    let pressed: Awaited<ReturnType<typeof thisWasNotMe>> | undefined;
    const run = workspaceHandler.run;
    const spy = vi.spyOn(workspaceHandler, "run").mockImplementation(async (a, args, note) => {
      pressed = await thisWasNotMe(actor, await actionOf(me));
      return run.call(workspaceHandler, a, args, note);
    });
    cleanups.push(async () => spy.mockRestore());
    const done = await confirmAssistantProposal(key, p.id).catch((e: Error) => e);
    expect(pressed?.kept.join()).toMatch(/being created/);
    const workspaceId = ((done as { result?: { workspaceId?: string } }).result)?.workspaceId
      ?? (await db().from("assistant_workspace_creations").select("workspace_id").eq("person_id", me)).data?.[0]?.workspace_id;
    expect(workspaceId).toBeTruthy();
    expect((await db().from("access_keys").select("id").eq("workspace_id", workspaceId!).is("revoked_at", null)).data).toEqual([]);
  });
});

describe("the ticks for new Workspaces", () => {
  it("are saved with the Change and Add sheets, and nothing is made where none were chosen", async () => {
    const { w, me, actor, assistant } = await setup();
    const { key, connectionId } = await assistant(["metrics:read"]);
    const [card] = await listMyAssistantCards(actor);
    expect(card.newWorkspaceScopes).toBeNull();
    expect(card.newWorkspaceTicks.length).toBeGreaterThan(0);
    await setConnectionWorkspaceScopes(actor, Number(key.key.id), ["metrics:read", "workspaces:create"], ["metrics:read", "people:invite"]);
    expect((await listMyAssistantCards(actor))[0].newWorkspaceScopes).toEqual(["metrics:read", "people:invite"]);
    await expect(setConnectionWorkspaceScopes(actor, Number(key.key.id), ["metrics:read", "workspaces:create"], [])).rejects.toThrow();

    const other = await workspace("Create by yes too"); cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: me, role: "owner" });
    await addWorkspaceToConnection(other.actor(me, "owner"), { connectionId }, other.id, ["metrics:read", "workspaces:create"], ["metrics:read"]);
    expect((await listMyAssistantCards(actor))[0].newWorkspaceScopes).toEqual(["metrics:read"]);

    for (const nothing of [null, ["no:such"]]) {
      await db().from("assistant_connections").update({ new_workspace_scopes: nothing }).eq("id", connectionId);
      await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", w.id);
      const again = await db().from("access_keys").select("id").eq("id", key.key.id);
      expect(again.data).toHaveLength(1);
      await expect(proposeWorkspace({ ...key, key: { ...key.key, scopes: ["metrics:read", "workspaces:create"] } }, request)).rejects.toThrow(/has not chosen/);
    }
  });
});

describe("the trial of a new Workspace", () => {
  it("is offered or refused for the Organisation chosen, whatever another one has paid", async () => {
    const { me, actor, assistant } = await setup();
    const { key, connectionId } = await assistant(["metrics:read", "workspaces:create"]);
    await setNewWorkspaceScopes(actor, connectionId, ["metrics:read"]);
    const settings = ["ZIFFR_HOSTED", "ZIFFR_TRIAL_DAYS"];
    const before = process.env.ZIFFR_CLOUD_KEY;
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    const orgs: string[] = [];
    cleanups.push(async () => {
      process.env.ZIFFR_CLOUD_KEY = before;
      if (before === undefined) delete process.env.ZIFFR_CLOUD_KEY;
      await db().from("workspaces").delete().in("id", spaces).throwOnError();
      await db().from("feature_access_organisations").delete().in("organisation_id", orgs).throwOnError();
      await db().from("organisations").delete().in("id", orgs).throwOnError();
      // Last: ZIFFR_HOSTED cannot go while this test's own Organisations exist.
      await db().from("installation_settings").delete().in("name", settings).throwOnError();
    });
    const spaces: string[] = [];
    for (const name of ["Paid", "Unpaid"]) {
      const { data, error } = await db().from("organisations").insert({ name }).select("id").single();
      if (error) throw new Error(error.message);
      orgs.push(data.id as string);
      await db().from("organisation_admins").insert({ organisation_id: data.id, person_id: me });
      // A running trial in each: the person may add a Workspace to it.
      const ws = await db().from("workspaces").insert({ name, organisation_id: data.id, trial_ends_at: new Date(Date.now() + 3 * 86_400_000).toISOString() }).select("id").single();
      if (ws.error) throw new Error(ws.error.message);
      spaces.push(ws.data.id as string);
      await db().from("memberships").insert({ workspace_id: ws.data.id, user_id: me, role: "owner" });
    }
    await db().from("installation_settings").upsert([{ name: settings[0], value: "true" }, { name: settings[1], value: "7" }]);
    await setCloudFeatureOrganisation({ cloud: true } as never, orgs[0], { size: null, overrides: [], paidPlan: true });
    const unpaid = await proposeWorkspace(key, { ...request, organisation: "Unpaid" });
    expect(unpaid.readBack).toMatch(/trial/i);
    const paid = await proposeWorkspace(key, { ...request, organisation: "Paid" });
    expect(paid.readBack).not.toMatch(/trial/i);
  });
});
