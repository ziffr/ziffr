// Deleting Content from the Content page (spec 0084 C5, following spec 0065) against the real database: Roles, Workspace,
// the record that unlocks the deletion, the confirmation, the View Link tick, and that a private item is never named.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { CONTENT_DELETE_MAX, deleteContent, exportContentRecord, previewContentDelete } from "./content-delete";
import { createDeck } from "./decks";
import { auditRowsOf, insertRow, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const NOT_YOURS = "Not found, or you may not delete it.";
const gone = async (id: number) => !(await db().from("decks").select("id").eq("id", id).maybeSingle()).data;

async function team() {
  const w = await ws();
  const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest");
  const shared = await createDeck(w.actor(ben, "member"), "Ben shared deck");
  const secret = await createDeck(w.actor(ben, "member"), "Ben secret deck");
  const mine = await createDeck(w.actor(sara, "owner"), "Sara deck");
  await insertRow("shares", { workspace_id: w.id, object_type: "deck", object_id: shared, user_id: sara, role: "viewer" });
  return { w, sara, ben, gus, shared, secret, mine };
}

describe("deleteContent", () => {
  it("previews names only of what the actor sees, and says hidden, missing and foreign the same way", async () => {
    const t = await team();
    const other = await team();
    const plan = await previewContentDelete(t.w.actor(t.sara, "owner"), [{ kind: "deck", id: t.shared }, { kind: "deck", id: t.secret }, { kind: "deck", id: 2000000000 }, { kind: "deck", id: other.shared }]);
    expect(plan.items.map((i) => i.deletable)).toEqual([true, false, false, false]);
    expect(plan.items.slice(1).map((i) => i.reasons[0])).toEqual([NOT_YOURS, NOT_YOURS, NOT_YOURS]);
    expect(JSON.stringify(plan)).not.toMatch(/Ben secret deck|Sara deck/);
  });

  it("refuses a Guest, a bad shape and too many items; a kind without a delete operation is refused in words", async () => {
    const t = await team();
    await expect(previewContentDelete(t.w.actor(t.gus, "guest"), [{ kind: "deck", id: t.shared }])).rejects.toBeInstanceOf(Forbidden);
    await expect(previewContentDelete(t.w.actor(t.sara, "owner"), [])).rejects.toThrow();
    await expect(previewContentDelete(t.w.actor(t.sara, "owner"), Array.from({ length: CONTENT_DELETE_MAX + 1 }, (_, i) => ({ kind: "deck", id: i + 1 })))).rejects.toThrow();
    await expect(previewContentDelete(t.w.actor(t.sara, "owner"), [{ kind: "deck", id: "1; drop" }])).rejects.toThrow();
    const plan = await previewContentDelete(t.w.actor(t.sara, "owner"), [{ kind: "dashboard", id: 1 }]);
    expect(plan.items[0].reasons[0]).toBe("This kind of item cannot be deleted from here yet.");
    expect(plan.set).toEqual([]);
  });

  it("deletes nothing before the record is downloaded, and nothing when the words do not match", async () => {
    const t = await team();
    const a = t.w.actor(t.sara, "owner");
    const items = [{ kind: "deck", id: t.mine }];
    const plan = await previewContentDelete(a, items);
    await expect(deleteContent(a, { items, confirm: plan.confirm, seen: plan.seen })).rejects.toThrow("Download the record first.");
    await exportContentRecord(a, items);
    await expect(deleteContent(a, { items, confirm: "wrong", seen: plan.seen })).rejects.toThrow(/to confirm/);
    expect(await gone(t.mine)).toBe(false);
    const r = await deleteContent(a, { items, confirm: plan.confirm, seen: plan.seen });
    expect(r.deleted).toEqual([{ kind: "deck", id: t.mine }]);
    expect(await gone(t.mine)).toBe(true);
    expect((await auditRowsOf(t.w.id, "content.deleted")).length).toBe(1);
    expect((await auditRowsOf(t.w.id, "export.content_record")).length).toBe(1);
  });

  it("asks for the record again when the item changed after the download", async () => {
    const t = await team();
    const a = t.w.actor(t.sara, "owner");
    const items = [{ kind: "deck", id: t.mine }];
    const plan = await previewContentDelete(a, items);
    await exportContentRecord(a, items);
    await db().from("decks").update({ document: { slides: [{ title: "new" }] } }).eq("id", t.mine);
    await expect(deleteContent(a, { items, confirm: plan.confirm, seen: plan.seen })).rejects.toThrow(/Download it again/);
    expect(await gone(t.mine)).toBe(false);
  });

  it("lets an Owner delete a deck they see but did not make, never a private one, and a Member only their own", async () => {
    const t = await team();
    const sara = t.w.actor(t.sara, "owner");
    const items = [{ kind: "deck", id: t.shared }, { kind: "deck", id: t.secret }];
    const plan = await previewContentDelete(sara, items);
    expect(plan.set).toEqual([{ kind: "deck", id: t.shared }]);
    await exportContentRecord(sara, items);
    const r = await deleteContent(sara, { items, confirm: plan.confirm, seen: plan.seen });
    expect(r.deleted.length).toBe(1);
    expect(await gone(t.shared)).toBe(true);
    expect(await gone(t.secret)).toBe(false);
    // A Member cannot delete someone else's deck.
    const p2 = await previewContentDelete(t.w.actor(t.ben, "member"), [{ kind: "deck", id: t.mine }]);
    expect(p2.set).toEqual([]);
  });

  it("holds a deck with a live View Link back until the tick, then revokes the link", async () => {
    const t = await team();
    const a = t.w.actor(t.sara, "owner");
    const items = [{ kind: "deck", id: t.mine }];
    const link = await insertRow("view_links", { workspace_id: t.w.id, token: `t${Date.now()}${Math.random()}`, object_type: "deck", object_id: t.mine, label: "L", created_by: t.sara, expires_at: "2999-01-01" });
    const plain = await previewContentDelete(a, items);
    expect(plain.set).toEqual([]);
    expect(plain.items[0].reasons[0]).toMatch(/View Link/);
    const ticked = await previewContentDelete(a, items, { viewLinks: true });
    expect(ticked.set.length).toBe(1);
    await exportContentRecord(a, items, { viewLinks: true });
    const r = await deleteContent(a, { items, choices: { viewLinks: true }, confirm: ticked.confirm, seen: ticked.seen });
    expect(r.revokedLinks).toBe(1);
    const { data } = await db().from("view_links").select("revoked_at").eq("id", link.id).single();
    expect(data!.revoked_at).not.toBeNull();
  });

  it("refuses the whole call when the fingerprint of the preview is not given back", async () => {
    const t = await team();
    const a = t.w.actor(t.sara, "owner");
    const items = [{ kind: "deck", id: t.mine }];
    const plan = await previewContentDelete(a, items);
    await exportContentRecord(a, items);
    await expect(deleteContent(a, { items, confirm: plan.confirm, seen: "0".repeat(64) })).rejects.toThrow(/Look again/);
  });

  it("lets an Admin delete their own and a Member's, never an Owner's, deck or deck template; an Owner may", async () => {
    const w = await ws();
    const sara = await w.person("owner"); const adam = await w.person("admin");
    const sd = await createDeck(w.actor(sara, "owner"), "Sara shared deck");
    const ad = await createDeck(w.actor(adam, "admin"), "Adam deck");
    await insertRow("shares", { workspace_id: w.id, object_type: "deck", object_id: sd, user_id: adam, role: "viewer" });
    const tpl = async (owner: string) => (await insertRow("team_templates", { workspace_id: w.id, owner_id: owner, kind: "deck", name: "T", view: "deck", slots: [], body: {}, w: 0, h: 0 })).id;
    const st = await tpl(sara); const at = await tpl(adam);
    const goneT = async (id: number) => !(await db().from("team_templates").select("id").eq("id", id).maybeSingle()).data;
    const admin = w.actor(adam, "admin");
    const items = [{ kind: "deck", id: sd }, { kind: "deck_template", id: st }, { kind: "deck", id: ad }, { kind: "deck_template", id: at }];
    const plan = await previewContentDelete(admin, items);
    expect(plan.items.map((i) => i.deletable)).toEqual([false, false, true, true]);
    expect(plan.items.slice(0, 2).map((i) => [i.name, i.reasons[0]])).toEqual([["", NOT_YOURS], ["", NOT_YOURS]]);
    await exportContentRecord(admin, items);
    const r = await deleteContent(admin, { items, confirm: plan.confirm, seen: plan.seen });
    expect(r.deleted.length).toBe(2);
    expect(await gone(sd)).toBe(false); expect(await goneT(st)).toBe(false);
    expect(await gone(ad)).toBe(true); expect(await goneT(at)).toBe(true);
    // The Owner still may.
    const owner = w.actor(sara, "owner");
    const mine = [{ kind: "deck", id: sd }, { kind: "deck_template", id: st }];
    const p2 = await previewContentDelete(owner, mine);
    expect(p2.set.length).toBe(2);
    await exportContentRecord(owner, mine);
    await deleteContent(owner, { items: mine, confirm: p2.confirm, seen: p2.seen });
    expect(await gone(sd)).toBe(true); expect(await goneT(st)).toBe(true);
  });
});
