// Every live View Link of a Workspace (spec 0095, ticket 3) against the real database: who is refused, what the list
// holds and never holds, and who may revoke.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { createDashboard } from "./dashboards";
import { createViewLink, revokeViewLink } from "./view-links";
import { listWorkspaceViewLinks, revokeWorkspaceViewLink } from "./workspace-view-links";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const link = { label: "L", expires: inDays(7), frozen: false };

async function linkId(workspaceId: string, label: string) {
  const { data } = await db().from("view_links").select("id").eq("workspace_id", workspaceId).eq("label", label).single();
  return data!.id as number;
}
async function revoked(id: number) {
  const { data } = await db().from("view_links").select("revoked_at").eq("id", id).single();
  return Boolean(data!.revoked_at);
}

async function team() {
  const w = await ws();
  const sara = await w.person("owner"); const ada = await w.person("admin"); const ben = await w.person("member"); const gus = await w.person("guest");
  const owner = w.actor(sara, "owner"); const admin = w.actor(ada, "admin"); const member = w.actor(ben, "member");
  const dSara = await createDashboard(owner, "Sara board");
  const dBen = await createDashboard(member, "Ben secret board");
  const tokens = [
    await createViewLink(owner, "dashboard", dSara, { ...link, label: "Sara label" }),
    await createViewLink(member, "dashboard", dBen, { ...link, label: "Ben secret label" }),
  ];
  return { w, owner, admin, member, guest: w.actor(gus, "guest"), dBen, tokens, saraLink: await linkId(w.id, "Sara label"), benLink: await linkId(w.id, "Ben secret label") };
}

describe("listWorkspaceViewLinks", () => {
  it("lists every live link, with names and labels only where the person may see them, and nothing that opens it", async () => {
    const t = await team();
    const forOwner = await listWorkspaceViewLinks(t.owner);
    expect(forOwner.map((l) => l.id).sort()).toEqual([t.saraLink, t.benLink].sort());
    expect(forOwner.find((l) => l.id === t.saraLink)).toMatchObject({ kind: "dashboard", name: "Sara board", label: "Sara label", mayRevoke: true });
    expect(forOwner.find((l) => l.id === t.benLink)).toMatchObject({ kind: "dashboard", name: null, label: null, mayRevoke: true });
    expect(Object.keys(forOwner[0]).sort()).toEqual(["createdAt", "expiresAt", "id", "kind", "label", "maker", "mayRevoke", "name"]);
    const sent = JSON.stringify(forOwner);
    for (const secret of [...t.tokens, "Ben secret", "token"]) expect(sent).not.toContain(secret);
    // An Admin sees neither dashboard, and may not revoke the Owner's.
    const forAdmin = await listWorkspaceViewLinks(t.admin);
    expect(forAdmin.map((l) => [l.name, l.label])).toEqual([[null, null], [null, null]]);
    expect(forAdmin.find((l) => l.id === t.saraLink)!.mayRevoke).toBe(false);
    expect(forAdmin.find((l) => l.id === t.benLink)!.mayRevoke).toBe(true);
  });

  it("names a dashboard shared with the person, and still not the link's own name", async () => {
    const t = await team();
    const { error } = await db().from("shares").insert({ object_type: "dashboard", object_id: t.dBen, user_id: t.admin.personId, role: "viewer", workspace_id: t.w.id });
    expect(error).toBeNull();
    expect((await listWorkspaceViewLinks(t.admin)).find((l) => l.id === t.benLink)).toMatchObject({ name: "Ben secret board", label: null });
  });

  it("leaves out revoked and ended links and those of another Workspace", async () => {
    const t = await team();
    const other = await team();
    await revokeViewLink(t.owner, t.saraLink);
    await db().from("view_links").update({ expires_at: inDays(-1) }).eq("id", t.benLink);
    expect(await listWorkspaceViewLinks(t.owner)).toEqual([]);
    expect((await listWorkspaceViewLinks(other.owner)).length).toBe(2);
  });

  it("refuses Members, Guests, Access Keys and the demo", async () => {
    const t = await team();
    const refused: Actor[] = [t.member, t.guest, { ...t.owner, key: { id: "1", scopes: ["view-links:write"] } } as unknown as Actor];
    for (const a of refused) {
      await expect(listWorkspaceViewLinks(a)).rejects.toThrow(Forbidden);
      await expect(revokeWorkspaceViewLink(a, t.saraLink)).rejects.toThrow(Forbidden);
    }
    const demo: Actor = { ...t.owner, workspaceId: DEMO_WORKSPACE_ID };
    await expect(listWorkspaceViewLinks(demo)).rejects.toThrow();
    await expect(revokeWorkspaceViewLink(demo, t.saraLink)).rejects.toThrow();
    expect(await revoked(t.saraLink)).toBe(false);
  });
});

describe("revokeWorkspaceViewLink", () => {
  it("lets an Owner or Admin revoke a Member's link, with an Audit Log line", async () => {
    const t = await team();
    await revokeWorkspaceViewLink(t.admin, t.benLink);
    expect(await revoked(t.benLink)).toBe(true);
    await revokeWorkspaceViewLink(t.owner, t.saraLink);
    expect(await revoked(t.saraLink)).toBe(true);
    expect((await auditRowsOf(t.w.id, "view_link.revoked")).length).toBe(2);
  });

  it("keeps a link on an Owner's dashboard from an Admin", async () => {
    const t = await team();
    await expect(revokeWorkspaceViewLink(t.admin, t.saraLink)).rejects.toThrow(Refused);
    expect(await revoked(t.saraLink)).toBe(false);
  });

  it("finds nothing in another Workspace, and leaves the old rule of revokeViewLink as it was", async () => {
    const t = await team();
    const other = await team();
    await expect(revokeWorkspaceViewLink(other.owner, t.benLink)).rejects.toThrow(Forbidden);
    // The API and Metric deletion use this one: a Role alone still revokes nothing there.
    await expect(revokeViewLink(t.owner, t.benLink)).rejects.toThrow(Forbidden);
    expect(await revoked(t.benLink)).toBe(false);
  });
});
