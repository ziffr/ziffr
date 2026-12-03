// Closing and reopening a Workspace, and deleting an account, by an Installation Admin against the real database
// (GLOSSARY: Closed Workspace, Installation Admin; specs 0066, 0071): only Installation Admins, nothing acts for a closed
// Workspace until it is reopened, its members can be told, and a deletion is refused while the person belongs to a Workspace.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { actorForKey, actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden } from "./actor";
import { db } from "./db";
import { createFeed, createFeedKey } from "./feeds";
import { createDashboard } from "./dashboards";
import { createViewLink, openViewLink } from "./view-links";
import { installationEvents } from "./installation-admins";
import { deleteUserAccount } from "./installation-account-deletion";
import { closeWorkspace, reopenWorkspace } from "./installation-workspace-closing";
import { installationWorkspaces } from "./installation-workspaces";
import { sendingHeldBack } from "./user-block";
import { CLOSED_HOLDS_BACK, closedWorkspacesOf, workspaceClosed } from "./workspace-closed";
import { webhookRules } from "./webhook-trial";
import { installationAdmin, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
const accounts: string[] = [];
let admin: Awaited<ReturnType<typeof installationAdmin>>;
const savedAdmins = process.env.ZIFFR_INSTALLATION_ADMINS;

beforeAll(async () => { delete process.env.ZIFFR_INSTALLATION_ADMINS; admin = await installationAdmin(); });
afterEach(async () => {
  delete process.env.ZIFFR_INSTALLATION_ADMINS;
  for (const c of cleanups.splice(0)) await c();
  for (const id of accounts.splice(0)) await db().auth.admin.deleteUser(id).catch(() => {});
});
afterAll(async () => {
  await admin.cleanup();
  if (savedAdmins !== undefined) process.env.ZIFFR_INSTALLATION_ADMINS = savedAdmins;
});

async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** An account with a sign-in, linked to the person. */
async function account(personId: string) {
  const email = `close-${randomUUID().slice(0, 12)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: `pw-${randomUUID()}`, email_confirm: true });
  if (error) throw error;
  accounts.push(data.user.id);
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId);
  return { userId: data.user.id, email };
}

describe("closing a Workspace", () => {
  it("is for Installation Admins only, an Owner or Member included", async () => {
    const w = await ws(); const owner = await w.person("owner"); const member = await w.person("member");
    for (const personId of [owner, member]) {
      await expect(closeWorkspace({ personId }, w.id, "Sara")).rejects.toThrow(Forbidden);
      await expect(reopenWorkspace({ personId }, w.id)).rejects.toThrow(Forbidden);
    }
    expect(await workspaceClosed(w.id)).toBe(false);
  });

  it("stops keys, sending and Webhooks, tells members whom to ask, and reopening brings it all back", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const { secret } = await createAccessKey(w.actor(sara), { name: "Script", scopes: ["metrics:read"], expiresOn: inDays(30) });
    expect(await actorForKey(secret)).not.toBeNull();
    expect((await webhookRules(w.id)).allowed).toBe(true);

    await closeWorkspace(admin.actor, w.id, "  Dana,\n dana@example.test ");
    expect(await workspaceClosed(w.id)).toBe(true);
    expect(await actorForKey(secret)).toBeNull();
    expect(await sendingHeldBack(w.id, ben)).toBe(CLOSED_HOLDS_BACK);
    expect((await webhookRules(w.id)).allowed).toBe(false);
    expect(await closedWorkspacesOf(ben)).toEqual([{ id: w.id, name: expect.any(String), contact: "Dana, dana@example.test" }]);
    const row = (await installationWorkspaces(admin.actor, { search: "" })).rows.find((r) => r.workspaceId === w.id);
    if (row) expect(row).toMatchObject({ closedByAdmin: true, closedContact: "Dana, dana@example.test" });
    await expect(closeWorkspace(admin.actor, w.id, "Dana")).rejects.toThrow(/closed already/);

    await reopenWorkspace(admin.actor, w.id);
    expect(await workspaceClosed(w.id)).toBe(false);
    expect(await actorForKey(secret)).not.toBeNull();
    expect((await webhookRules(w.id)).allowed).toBe(true);
    expect(await closedWorkspacesOf(ben)).toEqual([]);
    await expect(reopenWorkspace(admin.actor, w.id)).rejects.toThrow(/not closed/);
    const kinds = (await installationEvents(admin.actor, 10)).filter((e) => e.subject === w.id).map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["workspace.closed", "workspace.reopened"]));
  });

  it("ends a View Link and a Feed Key of the Workspace while it is closed, and both work again on reopening", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const feed = await createFeed(w.actor(sara), "Billing");
    const { secret } = await createFeedKey(w.actor(sara), feed.id, { name: "Billing key", expiresOn: inDays(30) });
    const dash = await createDashboard(w.actor(sara), "Board");
    const token = await createViewLink(w.actor(sara), "dashboard", dash, { label: "x", expires: inDays(30), frozen: false });
    expect(await actorForSecret(secret)).not.toBeNull();
    expect(await openViewLink(token)).not.toBeNull();
    await closeWorkspace(admin.actor, w.id, "Dana");
    expect(await actorForSecret(secret)).toBeNull();
    expect(await openViewLink(token)).toBeNull();
    await reopenWorkspace(admin.actor, w.id);
    expect(await actorForSecret(secret)).not.toBeNull();
    expect(await openViewLink(token)).not.toBeNull();
  });

  it("needs words for whom to ask, and never closes the demo or something that is not a Workspace", async () => {
    const w = await ws();
    await expect(closeWorkspace(admin.actor, w.id, "   ")).rejects.toThrow(/whom its members should ask/);
    await expect(closeWorkspace(admin.actor, w.id, "x".repeat(500))).rejects.toThrow(/whom its members should ask/);
    await expect(closeWorkspace(admin.actor, "d3e00000-0000-4000-8000-000000000001", "Dana")).rejects.toThrow(Forbidden);
    await expect(closeWorkspace(admin.actor, "not-an-id", "Dana")).rejects.toThrow(Forbidden);
    expect(await workspaceClosed(w.id)).toBe(false);
  });
});

describe("deleting an account", () => {
  it("is for Installation Admins only", async () => {
    const w = await ws(); const owner = await w.person("owner"); const other = await w.person("member"); const a = await account(other);
    await expect(deleteUserAccount({ personId: owner }, a.userId, a.email)).rejects.toThrow(Forbidden);
    expect((await db().from("profiles").select("id").eq("id", other).maybeSingle()).data).not.toBeNull();
  });

  it("needs the address typed, and refuses while the person belongs to a Workspace, saying what to do", async () => {
    const w = await ws(); const sara = await w.person("owner"); const a = await account(sara);
    await expect(deleteUserAccount(admin.actor, a.userId, "someone-else@example.test")).rejects.toThrow(/Type the User's email/);
    await expect(deleteUserAccount(admin.actor, a.userId, a.email)).rejects.toThrow(/only Owner.*Transfer ownership first, or close the Workspace/);
    // Sara is the only Owner; a plain Member is refused too, as one who still belongs to a Workspace.
    const eve = await w.person("member"); const e = await account(eve);
    await expect(deleteUserAccount(admin.actor, e.userId, e.email)).rejects.toThrow(/still belongs to a Workspace/);
  });

  it("deletes a person who belongs to no Workspace, is audited, and never deletes yourself", async () => {
    const w = await ws(); const sara = await w.person("owner"); const a = await account(sara);
    await w.person("owner"); // a Workspace keeps one Owner, so another one first, then sara leaves
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", sara);
    await deleteUserAccount(admin.actor, a.userId, a.email.toUpperCase());
    expect((await db().auth.admin.getUserById(a.userId)).data.user).toBeNull();
    expect((await installationEvents(admin.actor, 5)).some((e) => e.kind === "user.deleted")).toBe(true);
    const me = await account(admin.actor.personId);
    await expect(deleteUserAccount(admin.actor, me.userId, me.email)).rejects.toThrow(/your own account/);
  });
});
