// Closing and reopening a Workspace, and deleting an account, by an Installation Admin against the real database
// (GLOSSARY: Closed Workspace, Installation Admin; specs 0066, 0071): only Installation Admins, nothing acts for a closed
// Workspace until it is reopened, its members can be told, and a deletion is refused while the person belongs to a Workspace.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { makeActionLink, openActionLink } from "./action-links";
import { fetchCalendar, makeCalendarLink } from "./calendar-links";
import { submitFormLink } from "./form-submit";
import { JANUARY, periodStart } from "./periods";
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
import { workspaceValuesCsv } from "./unused-workspaces";
import { closedWorkspaceActor } from "./workspace-closed-download";
import type { MailTransport, OutgoingMail } from "./mail";
import { CLOSED_HOLDS_BACK, closedWorkspacesOf, workspaceClosed } from "./workspace-closed";
import { webhookRules } from "./webhook-trial";
import { installationAdmin, workspace } from "./test/db-fixtures";

// The erasure can be made to fail, to see what the audit says then.
const erase = vi.hoisted(() => ({ fail: false }));
vi.mock("./erase-person", async (original) => {
  const real = await original<typeof import("./erase-person")>();
  return { ...real, erasePerson: (...a: Parameters<typeof real.erasePerson>) => (erase.fail ? Promise.reject(new Error("boom")) : real.erasePerson(...a)) };
});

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
    expect(await closedWorkspacesOf(ben)).toEqual([{ id: w.id, name: expect.any(String), contact: "Dana, dana@example.test", role: "member" }]);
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

describe("links of a closed Workspace", () => {
  it("an Action link, a Calendar Link and a form link or Token code refuse while it is closed, and work again on reopening", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
    const code = await w.token(m.id, ben);
    const actionId = await w.action({ metric_id: m.id, period_start: periodStart(new Date(), "month", JANUARY), asker_id: sara, assignee_id: ben, question: "Why?" });
    const link = (await makeActionLink(w.id, actionId, sara))!;
    const cal = await makeCalendarLink(w.actor(sara));
    const address = `203.0.113.${Math.floor(Math.random() * 200) + 1}-${Date.now()}`;
    expect((await openActionLink(link.code, address)).status).toBe("ok");
    expect((await fetchCalendar(cal.secret, "https://ziffr.example.test")).status).toBe("ok");

    await closeWorkspace(admin.actor, w.id, "Dana");
    expect((await openActionLink(link.code, address)).status).not.toBe("ok");
    expect(await makeActionLink(w.id, actionId, sara)).toBeNull();
    expect((await fetchCalendar(cal.secret, "https://ziffr.example.test")).status).toBe("not_found");
    const refused = await submitFormLink(code, { value: "7" });
    expect(refused.ok).toBe(false);
    expect((await db().from("observations").select("id").eq("metric_id", m.id)).data).toEqual([]);

    await reopenWorkspace(admin.actor, w.id);
    expect((await openActionLink(link.code, address)).status).toBe("ok");
    expect((await fetchCalendar(cal.secret, "https://ziffr.example.test")).status).toBe("ok");
    expect((await submitFormLink(code, { value: "7" })).ok).toBe(true);
  });
});

describe("deleting an account", () => {
  it("refuses another Installation Admin, on the page's list and on the server's", async () => {
    const other = await installationAdmin(); const a = await account(other.actor.personId);
    try {
      await expect(deleteUserAccount(admin.actor, a.userId, a.email)).rejects.toThrow(/Installation Admin/);
      expect((await db().auth.admin.getUserById(a.userId)).data.user).not.toBeNull();
      await db().from("installation_admins").delete().eq("person_id", other.actor.personId);
      process.env.ZIFFR_INSTALLATION_ADMINS = a.email;
      await expect(deleteUserAccount(admin.actor, a.userId, a.email)).rejects.toThrow(/Installation Admin/);
    } finally { delete process.env.ZIFFR_INSTALLATION_ADMINS; await other.cleanup(); }
  });

  /** A person with a sign-in who belongs to no Workspace. */
  async function loose() { const w = await ws(); const p = await w.person("owner"); await w.person("owner"); await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", p); return account(p); }

  it("two calls at the limit cannot both pass it", async () => {
    const boss = await installationAdmin();
    try {
      const rows = Array.from({ length: 9 }, () => ({ actor_id: boss.actor.personId, actor_name: "Boss", kind: "user.deleting" }));
      await db().from("installation_audit_events").insert(rows).throwOnError();
      const [a, b] = [await loose(), await loose()];
      const results = await Promise.allSettled([deleteUserAccount(boss.actor, a.userId, a.email), deleteUserAccount(boss.actor, b.userId, b.email)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      const { count } = await db().from("installation_audit_events").select("id", { count: "exact", head: true }).eq("actor_id", boss.actor.personId).eq("kind", "user.deleting");
      expect(count).toBe(10);
    } finally { await boss.cleanup(); }
  });

  it("leaves its audit row, marked as failed, when the erasure fails", async () => {
    const boss = await installationAdmin(); const a = await loose();
    try {
      erase.fail = true;
      await expect(deleteUserAccount(boss.actor, a.userId, a.email)).rejects.toThrow("boom");
      const { data } = await db().from("installation_audit_events").select("kind").eq("actor_id", boss.actor.personId);
      expect(data?.map((r) => r.kind).sort()).toEqual(["user.delete_failed", "user.deleting"]);
      expect((await db().auth.admin.getUserById(a.userId)).data.user).not.toBeNull();
    } finally { erase.fail = false; await boss.cleanup(); }
  });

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

describe("the Owners of a closed Workspace", () => {
  const sent: OutgoingMail[] = [];
  const fake: MailTransport = async (mail) => { sent.push(mail); return { messageId: "fake" }; };

  it("are emailed on close and on reopen, and nobody else is", async () => {
    const saved = { url: process.env.ZIFFR_SMTP_URL, from: process.env.ZIFFR_MAIL_FROM, site: process.env.ZIFFR_SITE_URL };
    // Mail is on, but every message goes to the fake transport: nothing leaves the machine.
    Object.assign(process.env, { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" });
    try {
      const w = await ws();
      const owner = await account(await w.person("owner"));
      await account(await w.person("member"));
      sent.length = 0;
      await closeWorkspace(admin.actor, w.id, "Ada", fake);
      expect(sent.map((m) => [m.to, m.subject])).toEqual([[owner.email, "Your Ziffr Workspace is closed"]]);
      expect(sent[0].text).toContain("please ask Ada");
      expect(sent[0].text).toContain("https://ziffr.example.test/closed");
      sent.length = 0;
      await reopenWorkspace(admin.actor, w.id, fake);
      expect(sent.map((m) => [m.to, m.subject])).toEqual([[owner.email, "Your Ziffr Workspace is open again"]]);
      // A name or contact that holds an address is never a link.
      await db().from("workspaces").update({ name: "Pay at https://evil.example" }).eq("id", w.id).throwOnError();
      sent.length = 0;
      await closeWorkspace(admin.actor, w.id, "https://evil.example/c", fake);
      expect(sent[0].text).not.toContain("://evil");
      expect(sent[0].html).not.toMatch(/href="[^"]*evil/);
      await reopenWorkspace(admin.actor, w.id, fake);
      expect(sent[1].html).not.toMatch(/href="[^"]*evil/);
      // A mail that fails does not undo the close.
      await closeWorkspace(admin.actor, w.id, "Ada", async () => { throw new Error("down"); });
      expect(await workspaceClosed(w.id)).toBe(true);
    } finally {
      for (const [k, v] of [["ZIFFR_SMTP_URL", saved.url], ["ZIFFR_MAIL_FROM", saved.from], ["ZIFFR_SITE_URL", saved.site]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  });

  it("and Admins download it while it is closed; members, strangers and open Workspaces are refused", async () => {
    const w = await ws();
    const owner = await w.person("owner");
    const adminRole = await w.person("admin");
    const member = await w.person("member");
    await expect(closedWorkspaceActor(owner, w.id)).rejects.toThrow(Forbidden);
    await closeWorkspace(admin.actor, w.id, "Ada");
    for (const id of [owner, adminRole]) expect(await workspaceValuesCsv(await closedWorkspaceActor(id, w.id))).toContain("metric");
    await expect(closedWorkspaceActor(member, w.id)).rejects.toThrow(Forbidden);
    await expect(closedWorkspaceActor(randomUUID(), w.id)).rejects.toThrow(Forbidden);
    expect((await closedWorkspacesOf(owner)).map((c) => c.role)).toEqual(["owner"]);
  });
});
