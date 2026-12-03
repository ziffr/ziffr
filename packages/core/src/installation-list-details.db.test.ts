// The Installation panel's filters, Role counts and detail pages against the real database (spec 0084 ticket B6; GLOSSARY:
// Installation Admin, User, Workspace, Role): only Installation Admins read them, an unknown filter word does nothing, the
// demo and Practice Workspaces are never listed or opened, and what comes back is account facts and counts, no content.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { installationUserDetail, installationWorkspaceDetail } from "./installation-details";
import { installationUsers } from "./installation-users";
import { installationWorkspaces } from "./installation-workspaces";
import { DEMO_WORKSPACE_ID } from "./team";
import { installationAdmin, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
const accounts: string[] = [];
let admin: Awaited<ReturnType<typeof installationAdmin>>;
const admins: Awaited<ReturnType<typeof installationAdmin>>[] = [];
const savedAdmins = process.env.ZIFFR_INSTALLATION_ADMINS;

// Made for each test: installation-admins.db.test.ts clears the whole table in its hooks.
beforeEach(async () => { delete process.env.ZIFFR_INSTALLATION_ADMINS; admin = await installationAdmin(); admins.push(admin); });
afterEach(async () => {
  for (const a of admins.splice(0)) await a.cleanup();
  for (const c of cleanups.splice(0)) await c();
  for (const id of accounts.splice(0)) await db().auth.admin.deleteUser(id).catch(() => {});
});
afterAll(async () => {
  if (savedAdmins !== undefined) process.env.ZIFFR_INSTALLATION_ADMINS = savedAdmins;
});

async function ws(name: string, options: { practice?: boolean } = {}) { const w = await workspace(name, options); cleanups.push(w.cleanup); return w; }

/** Throws a database error instead of letting a failed write pass unseen. */
async function must<T extends { error: unknown }>(p: PromiseLike<T>): Promise<T> { const r = await p; if (r.error) throw r.error; return r; }

/** An account with a password, linked to a person. */
async function account(personId: string, mark: string) {
  const email = `list-${mark}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: `pw-${randomUUID()}`, email_confirm: true });
  if (error) throw error;
  accounts.push(data.user.id);
  await must(db().from("profiles").update({ auth_user_id: data.user.id, email, name: `Pat ${mark}` }).eq("id", personId));
  return { userId: data.user.id, email };
}

/** Every key at every depth, to look for content words. */
const keysOf = (v: unknown): string[] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)]) : []);
// "metrics" and "dashboards" are the existing counts of how many a Workspace holds: a number, not a Metric.
const CONTENT =/metric|value|note|comment|dashboard|deck|secret|token|url|address/i;

describe("the panel's lists and detail pages", () => {
  it("refuse everyone who is not an Installation Admin", async () => {
    const mark = randomUUID().slice(0, 8);
    const w = await ws(`Acme ${mark}`); const sara = await w.person("owner"); const a = await account(sara, mark);
    const actor = { personId: sara };
    await expect(installationUsers(actor, { filter: "blocked" })).rejects.toThrow(Forbidden);
    await expect(installationWorkspaces(actor, { filter: "trial" })).rejects.toThrow(Forbidden);
    await expect(installationUserDetail(actor, a.userId)).rejects.toThrow(Forbidden);
    await expect(installationWorkspaceDetail(actor, w.id)).rejects.toThrow(Forbidden);
  });

  it("count people by Role, filter, and ignore a filter word it does not know", async () => {
    const mark = randomUUID().slice(0, 8);
    const w = await ws(`Roles ${mark}`);
    const owner = await w.person("owner"); const m1 = await w.person("member"); await w.person("member"); await w.person("guest");
    const a = await account(m1, mark);
    const listed = await installationWorkspaces(admin.actor, { search: `Roles ${mark}` });
    const row = listed.rows.find((r) => r.workspaceId === w.id);
    expect(row?.roles).toMatchObject({ owner: 1, member: 2, guest: 1 });
    const users = await installationUsers(admin.actor, { search: mark });
    expect(users.rows.find((u) => u.userId === a.userId)?.roles).toMatchObject({ member: 1 });
    expect((await installationUsers(admin.actor, { search: mark, filter: "never_signed_in" })).rows.map((u) => u.userId)).toContain(a.userId);
    expect((await installationUsers(admin.actor, { search: mark, filter: "blocked" })).rows.map((u) => u.userId)).not.toContain(a.userId);
    const unknown = await installationUsers(admin.actor, { search: mark, filter: "drop table;--" });
    expect(unknown.filters).toEqual([]);
    expect(unknown.rows.map((u) => u.userId)).toContain(a.userId);
    expect(owner).toBeTruthy();
  });

  it("never list or open the demo or a Practice Workspace", async () => {
    const mark = randomUUID().slice(0, 8);
    const practice = await ws(`Practice ${mark}`, { practice: true });
    await practice.person("owner", { id: practice.practiceFor ?? undefined });
    const listed = await installationWorkspaces(admin.actor, { search: `Practice ${mark}` });
    expect(listed.rows.map((r) => r.workspaceId)).not.toContain(practice.id);
    await expect(installationWorkspaceDetail(admin.actor, practice.id)).rejects.toThrow(Forbidden);
    await expect(installationWorkspaceDetail(admin.actor, DEMO_WORKSPACE_ID)).rejects.toThrow(Forbidden);
    await expect(installationWorkspaceDetail(admin.actor, "not-an-id")).rejects.toThrow(Forbidden);
    await expect(installationUserDetail(admin.actor, "not-an-id")).rejects.toThrow(Forbidden);
  });

  it("return account facts and counts, with no content keys", async () => {
    const mark = randomUUID().slice(0, 8);
    const w = await ws(`Facts ${mark}`); const sara = await w.person("owner"); const a = await account(sara, mark);
    const detail = await installationUserDetail(admin.actor, a.userId);
    expect(detail.workspaces).toEqual([{ workspaceId: w.id, name: `Facts ${mark}`, role: "owner" }]);
    expect(detail.made).toEqual({ viewLinks: 0, webhooks: 0, feeds: 0 });
    const wd = await installationWorkspaceDetail(admin.actor, w.id);
    expect(wd.workspace.workspaceId).toBe(w.id);
    for (const k of [...keysOf(detail), ...keysOf(wd)]) expect(k === "metrics" || k === "dashboards" ? "" : k, k).not.toMatch(CONTENT);
  });

  it("name only the Workspaces a person owns, never one where they are a Member", async () => {
    const mark = randomUUID().slice(0, 8);
    const mine = await ws(`Mine ${mark}`); const other = await ws(`Theirs ${mark}`);
    const pat = await mine.person("owner"); await other.person("owner");
    await must(db().from("memberships").insert({ workspace_id: other.id, user_id: pat, role: "member" }));
    const a = await account(pat, mark);
    const detail = await installationUserDetail(admin.actor, a.userId);
    expect(detail.workspaces).toEqual([{ workspaceId: mine.id, name: `Mine ${mark}`, role: "owner" }]);
    expect(detail.roles).toMatchObject({ owner: 1, member: 1 });
    expect(JSON.stringify(detail)).not.toContain(`Theirs ${mark}`);
  });
});
