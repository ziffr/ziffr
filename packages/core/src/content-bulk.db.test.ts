// Bulk View Link revocation on the Content page (spec 0084 C3) against the real database: Roles, Workspace, per item answers.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { CONTENT_BULK_MAX, bulkContentAction, bulkCreateViewLinks } from "./content-bulk";
import { createDashboard } from "./dashboards";
import { createViewLink } from "./view-links";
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
  const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest");
  const dSara = await createDashboard(w.actor(sara, "owner"), "Sara board");
  const dBen = await createDashboard(w.actor(ben, "member"), "Ben board");
  await createViewLink(w.actor(sara, "owner"), "dashboard", dSara, { ...link, label: "Sara one" });
  await createViewLink(w.actor(sara, "owner"), "dashboard", dSara, { ...link, label: "Sara two" });
  await createViewLink(w.actor(ben, "member"), "dashboard", dBen, { ...link, label: "Ben one" });
  return { w, sara, ben, gus, one: await linkId(w.id, "Sara one"), two: await linkId(w.id, "Sara two"), benOne: await linkId(w.id, "Ben one") };
}

describe("bulkContentAction", () => {
  it("revokes each chosen link, writes an Audit Log line each, and tells a private one of someone else from a missing one in the same words", async () => {
    const t = await team();
    const r = await bulkContentAction(t.w.actor(t.sara, "owner"), { action: "revoke_view_links", ids: [t.one, t.two, t.benOne, 2000000000] });
    expect(r.done).toBe(2);
    expect(r.results.map((x) => x.ok)).toEqual([true, true, false, false]);
    expect(r.results[2].message).toBe(r.results[3].message);
    expect(await revoked(t.one)).toBe(true);
    expect(await revoked(t.two)).toBe(true);
    expect(await revoked(t.benOne)).toBe(false);
    expect((await auditRowsOf(t.w.id, "view_link.revoked")).length).toBe(2);
  });

  it("says a link already revoked is, and keeps going after a failure", async () => {
    const t = await team();
    await bulkContentAction(t.w.actor(t.sara, "owner"), { action: "revoke_view_links", ids: [t.one] });
    const r = await bulkContentAction(t.w.actor(t.sara, "owner"), { action: "revoke_view_links", ids: [t.one, t.two] });
    expect(r.results).toMatchObject([{ ok: false, message: "Already revoked." }, { ok: true }]);
  });

  it("refuses a Member, a Guest and a key, and a link of another Workspace is not found", async () => {
    const t = await team();
    await expect(bulkContentAction(t.w.actor(t.ben, "member"), { action: "revoke_view_links", ids: [t.benOne] })).rejects.toBeInstanceOf(Forbidden);
    await expect(bulkContentAction(t.w.actor(t.gus, "guest"), { action: "revoke_view_links", ids: [t.one] })).rejects.toBeInstanceOf(Forbidden);
    expect(await revoked(t.benOne)).toBe(false);
    const other = await team();
    const r = await bulkContentAction(other.w.actor(other.sara, "owner"), { action: "revoke_view_links", ids: [t.one] });
    expect(r.results).toMatchObject([{ ok: false, message: "Not found, or you may not change it." }]);
    expect(await revoked(t.one)).toBe(false);
  });

  it("checks the shape: action, count, and ids", async () => {
    const t = await team();
    const a = t.w.actor(t.sara, "owner");
    await expect(bulkContentAction(a, { action: "delete", ids: [1] })).rejects.toBeInstanceOf(Forbidden);
    await expect(bulkContentAction(a, { action: "revoke_view_links", ids: [] })).rejects.toThrow();
    await expect(bulkContentAction(a, { action: "revoke_view_links", ids: Array.from({ length: CONTENT_BULK_MAX + 1 }, (_, i) => i + 1) })).rejects.toThrow();
    await expect(bulkContentAction(a, { action: "revoke_view_links", ids: ["1"] })).rejects.toThrow();
    await expect(bulkContentAction(a, { action: "revoke_view_links", ids: [1.5] })).rejects.toThrow();
    await expect(bulkContentAction(a, { action: "revoke_view_links", ids: "1" })).rejects.toThrow();
  });

  it("archive says for each id that nothing in the list can be archived yet", async () => {
    const t = await team();
    const r = await bulkContentAction(t.w.actor(t.sara, "owner"), { action: "archive", ids: [t.one, t.one], kind: "view_link" });
    expect(r).toMatchObject({ done: 0, results: [{ id: t.one, ok: false }] });
    expect(await revoked(t.one)).toBe(false);
  });
});

describe("bulkCreateViewLinks", () => {
  const count = async (workspaceId: string) => (await db().from("view_links").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId)).count ?? 0;

  it("makes a link for each of the actor's own items; a Member only their own; an item of someone else, a hidden one and a missing one answer alike", async () => {
    const t = await team();
    const { data: sara } = await db().from("dashboards").select("id").eq("workspace_id", t.w.id).eq("name", "Sara board").single();
    const { data: ben } = await db().from("dashboards").select("id").eq("workspace_id", t.w.id).eq("name", "Ben board").single();
    const before = await count(t.w.id);
    const r = await bulkCreateViewLinks(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: sara!.id }, { kind: "dashboard", id: ben!.id }, { kind: "deck", id: 2000000000 }] });
    expect(r.done).toBe(1);
    expect(r.results[0]).toMatchObject({ ok: true });
    expect(r.results[0].token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    // Ben's board is private to Ben: the Owner gets the same words as for an id that is not there.
    expect(r.results[1].message).toBe(r.results[2].message);
    expect(JSON.stringify(r.results.slice(1))).not.toContain("Ben board");
    expect(await count(t.w.id)).toBe(before + 1);
    const m = await bulkCreateViewLinks(t.w.actor(t.ben, "member"), { items: [{ kind: "dashboard", id: ben!.id }, { kind: "dashboard", id: sara!.id }] });
    expect(m.results.map((x) => x.ok)).toEqual([true, false]);
  });

  it("an Admin gets no link for an Owner's private dashboard, and the Audit Log summary holds counts only, never a token", async () => {
    const t = await team();
    const adm = await t.w.person("admin");
    const { data: sara } = await db().from("dashboards").select("id").eq("workspace_id", t.w.id).eq("name", "Sara board").single();
    const r = await bulkCreateViewLinks(t.w.actor(adm, "admin"), { items: [{ kind: "dashboard", id: sara!.id }] });
    expect(r).toMatchObject({ done: 0, results: [{ ok: false, message: "Not found, or you may not change it." }] });
    const rows = await auditRowsOf(t.w.id, "content.view_links_created");
    expect(rows.length).toBe(1);
    expect(JSON.stringify(rows[0])).not.toMatch(/token/i);
  });

  it("refuses a Guest and a key, and checks the shape", async () => {
    const t = await team();
    await expect(bulkCreateViewLinks(t.w.actor(t.gus, "guest"), { items: [{ kind: "dashboard", id: 1 }] })).rejects.toBeInstanceOf(Forbidden);
    await expect(bulkCreateViewLinks({ ...t.w.actor(t.sara, "owner"), key: { id: 1 } } as never, { items: [{ kind: "dashboard", id: 1 }] })).rejects.toBeInstanceOf(Forbidden);
    const a = t.w.actor(t.sara, "owner");
    await expect(bulkCreateViewLinks(a, { items: [] })).rejects.toThrow();
    await expect(bulkCreateViewLinks(a, { items: Array.from({ length: CONTENT_BULK_MAX + 1 }, (_, i) => ({ kind: "deck", id: i + 1 })) })).rejects.toThrow();
    await expect(bulkCreateViewLinks(a, { items: [{ kind: "metric", id: 1 }] })).rejects.toThrow();
    await expect(bulkCreateViewLinks(a, { items: [{ kind: "deck", id: "1" }] })).rejects.toThrow();
  });
});
