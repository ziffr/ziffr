// The Workspace a Starter Kit goes into, against the real database (spec 0072; GLOSSARY: Pack, Workspace): who is asked,
// the Workspace made with its maker as Owner, a second press making nothing twice, and who is refused.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { kitWorkspaceOffer, makeKitWorkspace } from "./kit-workspace";
import { DEMO_WORKSPACE_ID } from "./team";
import { hostedInstallation, workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

async function setUp() {
  const w = await workspace("Kit home");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const as = (role: Actor["role"]): Actor => ({ personId: owner, workspaceId: w.id, role });
  const made = async (name: string) => {
    const id = await makeKitWorkspace(as("owner"), name);
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
    return id;
  };
  return { w, owner, as, made };
}

describe("a Starter Kit's new Workspace", () => {
  it("asks an Owner or Admin, never a Member, a Guest, a key or the demo", async () => {
    const { as } = await setUp();
    expect(await kitWorkspaceOffer(as("owner"))).not.toBeNull();
    expect(await kitWorkspaceOffer(as("admin"))).not.toBeNull();
    for (const actor of [as("member"), as("guest"), { ...as("owner"), key: { id: 1 } } as unknown as Actor, { ...as("owner"), workspaceId: DEMO_WORKSPACE_ID }]) {
      expect(await kitWorkspaceOffer(actor)).toBeNull();
      await expect(makeKitWorkspace(actor, "Sales")).rejects.toBeInstanceOf(Forbidden);
    }
  });

  it("makes it with the person as Owner, and takes the empty one up on a second press", async () => {
    const { owner, w, made } = await setUp();
    const id = await made("Sales kit");
    expect(id).not.toBe(w.id);
    const { data } = await db().from("memberships").select("role").eq("workspace_id", id).eq("user_id", owner).single();
    expect(data?.role).toBe("owner");
    expect(await made("Sales kit")).toBe(id);
  });

  it("never answers the Workspace the person is in, and refuses an empty name", async () => {
    const { w, as, made } = await setUp();
    expect(await made("Kit home")).not.toBe(w.id);
    await expect(makeKitWorkspace(as("owner"), "  ")).rejects.toBeInstanceOf(Refused);
    await expect(makeKitWorkspace(as("owner"), { name: "x" })).rejects.toBeInstanceOf(Refused);
  });

  it("never for a made-up person of a Showcase or Practice Workspace", async () => {
    const practice = await workspace("Kit practice", { practice: true });
    cleanups.push(practice.cleanup);
    const actor: Actor = { personId: await practice.madeUp("member"), workspaceId: practice.id, role: "owner" };
    expect(await kitWorkspaceOffer(actor)).toBeNull();
    await expect(makeKitWorkspace(actor, "Sales")).rejects.toThrow(/made-up person/);
  });

  it("names the Organisation the new Workspace would join only when it is not the current one's", async () => {
    cleanups.push(await hostedInstallation());
    const { owner, as } = await setUp();
    // The Owner administers the current Workspace's Organisation: nothing to name.
    expect((await kitWorkspaceOffer(as("owner")))?.organisation).toBeNull();
    // An Admin of somebody else's Workspace: the new one would join their own Organisation, not this one.
    const theirs = await workspace("Kit elsewhere");
    cleanups.push(theirs.cleanup);
    await db().from("memberships").insert({ workspace_id: theirs.id, user_id: owner, role: "admin" }).throwOnError();
    const { data } = await db().from("organisation_admins").select("organisations(name)").eq("person_id", owner).single().throwOnError();
    const mine = (data as unknown as { organisations: { name: string } }).organisations.name;
    expect(await kitWorkspaceOffer({ personId: owner, workspaceId: theirs.id, role: "admin" })).toMatchObject({ organisation: mine });
  });

  it("offers none under the one-Workspace rule, or on a hosted Ziffr without a running trial", async () => {
    const { as } = await setUp();
    vi.stubEnv("ZIFFR_DEFAULT_METRICS_LIMIT", "5");
    vi.stubEnv("ZIFFR_ONE_DEFAULT_PER_PERSON", "1");
    expect(await kitWorkspaceOffer(as("owner"))).toMatchObject({ more: 0, help: expect.anything() });
    vi.stubEnv("ZIFFR_ONE_DEFAULT_PER_PERSON", "");
    vi.stubEnv("ZIFFR_CLOUD_KEY", "k".repeat(32));
    vi.stubEnv("ZIFFR_TRIAL_DAYS", "14");
    expect((await kitWorkspaceOffer(as("owner")))?.more).toBe(0);
    vi.unstubAllEnvs();
  });
});
