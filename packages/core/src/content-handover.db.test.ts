// Handing Content over from the Content page (spec 0084 C4) against the real database: Roles, Workspace, Shares, Versions,
// Audit Log lines, and that a private item is moved and counted but never named.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { CONTENT_HANDOVER_MAX, handOverContent } from "./content-handover";
import { createDashboard, placeWidget } from "./dashboards";
import { createDeck, saveDeck } from "./decks";
import { auditRowsOf, insertRow, rowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const NOT_YOURS = "Not found, or you may not change it.";

async function team() {
  const w = await ws();
  const sara = await w.person("owner"); const ben = await w.person("member"); const kim = await w.person("member"); const gus = await w.person("guest");
  const shared = await createDashboard(w.actor(ben, "member"), "Ben shared");
  const secret = await createDashboard(w.actor(ben, "member"), "Ben secret");
  const deck = await createDeck(w.actor(ben, "member"), "Ben deck");
  const mine = await createDashboard(w.actor(sara, "owner"), "Sara board");
  // Ben shares one dashboard with Sara; the other and the deck stay private to him.
  await insertRow("shares", { workspace_id: w.id, object_type: "dashboard", object_id: shared, user_id: sara, role: "viewer" });
  return { w, sara, ben, kim, gus, shared, secret, deck, mine };
}
async function ownerOf(table: "dashboards" | "decks", id: number) {
  const { data } = await db().from(table).select("owner_id").eq("id", id).single();
  return data!.owner_id as string;
}

describe("handOverContent", () => {
  it("hands over ticked items the actor sees, keeps Shares, makes the old owner Editor, and writes a Version and an Audit Log line each", async () => {
    const t = await team();
    const r = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }, { kind: "dashboard", id: t.secret }, { kind: "deck", id: t.deck }], toPersonId: t.kim });
    expect(r).toMatchObject({ mode: "ids", done: 1, failed: 2 });
    expect(await ownerOf("dashboards", t.shared)).toBe(t.kim);
    expect(await ownerOf("dashboards", t.secret)).toBe(t.ben);
    expect(await ownerOf("decks", t.deck)).toBe(t.ben);
    // Sara's own Share stays; Ben, the previous owner, is Editor.
    const shares = await rowsOf("shares", { workspace_id: t.w.id, object_type: "dashboard", object_id: t.shared });
    expect(shares.find((s) => s.user_id === t.sara)?.role).toBe("viewer");
    expect(shares.find((s) => s.user_id === t.ben)?.role).toBe("editor");
    expect((await auditRowsOf(t.w.id, "content.handed_over")).length).toBe(1);
    const { data: versions } = await db().from("versions").select("id").eq("object_type", "dashboard").eq("object_id", t.shared);
    expect((versions ?? []).length).toBeGreaterThan(0);
  });

  it("leaves the previous owner no Share when 'keep as Editor' is off", async () => {
    const t = await team();
    await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim, keepEditor: false });
    const shares = await rowsOf("shares", { workspace_id: t.w.id, object_type: "dashboard", object_id: t.shared });
    expect(shares.find((s) => s.user_id === t.ben)).toBeUndefined();
  });

  it("answers a hidden, a missing and a foreign id in the same words", async () => {
    const t = await team();
    const other = await team();
    const r = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.secret }, { kind: "dashboard", id: 2000000000 }, { kind: "deck", id: other.deck }], toPersonId: t.kim });
    expect(r.results.map((x) => x.message)).toEqual([NOT_YOURS, NOT_YOURS, NOT_YOURS]);
    expect(await ownerOf("dashboards", t.secret)).toBe(t.ben);
  });

  it("hands over everything of one person, private items included, and answers counts only", async () => {
    const t = await team();
    const r = await handOverContent(t.w.actor(t.sara, "owner"), { fromPersonId: t.ben, toPersonId: t.kim });
    expect(r).toEqual({ mode: "person", done: 3, failed: 0, results: [] });
    expect(await ownerOf("dashboards", t.secret)).toBe(t.kim);
    expect(await ownerOf("decks", t.deck)).toBe(t.kim);
    expect(await ownerOf("dashboards", t.mine)).toBe(t.sara);
    // No Audit Log line, Version message or answer carries a name of an item.
    const lines = await auditRowsOf(t.w.id, "content.handed_over");
    expect(lines.length).toBe(3);
    expect(JSON.stringify(lines)).not.toMatch(/Ben secret|Ben deck|Ben shared/);
    // The Version's own snapshot holds the item's name by design; only the message the hand-over writes must not.
    const { data: versions } = await db().from("versions").select("message").eq("object_type", "dashboard").eq("object_id", t.secret);
    expect(JSON.stringify(versions)).not.toMatch(/Ben secret/);
    expect(JSON.stringify(versions)).toMatch(/Handed over from/);
  });

  it("pages internally for a person with more than 50 items", async () => {
    const t = await team();
    for (let i = 0; i < CONTENT_HANDOVER_MAX; i++) await createDeck(t.w.actor(t.ben, "member"), `Bulk ${i}`);
    const r = await handOverContent(t.w.actor(t.sara, "owner"), { fromPersonId: t.ben, toPersonId: t.kim });
    expect(r.done).toBe(CONTENT_HANDOVER_MAX + 3);
    expect(r.failed).toBe(0);
  });

  it("lets only an Owner hand over an Owner's things; an Admin may hand over a Member's and another Admin's (as removeMember)", async () => {
    const t = await team();
    const amy = await t.w.person("admin"); const abe = await t.w.person("admin");
    const admin = t.w.actor(amy, "admin");
    const ownerItem = await createDashboard(t.w.actor(t.sara, "owner"), "Sara private");
    const ownerDeck = await createDeck(t.w.actor(t.sara, "owner"), "Sara deck");
    // Ticked: refused in the "not yours" words, nothing moves.
    const r = await handOverContent(admin, { items: [{ kind: "dashboard", id: ownerItem }, { kind: "deck", id: ownerDeck }], toPersonId: amy });
    expect(r).toMatchObject({ done: 0, failed: 2 });
    expect(r.results.every((x) => x.message === NOT_YOURS)).toBe(true);
    expect(await ownerOf("dashboards", ownerItem)).toBe(t.sara);
    // Everything of an Owner: refused outright.
    await expect(handOverContent(admin, { fromPersonId: t.sara, toPersonId: amy })).rejects.toBeInstanceOf(Forbidden);
    expect(await ownerOf("decks", ownerDeck)).toBe(t.sara);
    // An Owner may.
    const ok = await handOverContent(t.w.actor(t.sara, "owner"), { fromPersonId: t.sara, toPersonId: t.kim });
    expect(ok.done).toBeGreaterThan(0);
    expect(await ownerOf("dashboards", ownerItem)).toBe(t.kim);
    // An Admin may hand over a Member's and another Admin's.
    const abeBoard = await createDashboard(t.w.actor(abe, "admin"), "Abe board");
    // Ticked items must be ones the Admin may see: Abe shares the board with Amy first (a private one is only handed over by person).
    await insertRow("shares", { workspace_id: t.w.id, object_type: "dashboard", object_id: abeBoard, user_id: amy, role: "viewer" });
    const m = await handOverContent(admin, { items: [{ kind: "dashboard", id: abeBoard }], toPersonId: t.kim });
    expect(m).toMatchObject({ done: 1, failed: 0 });
    const p = await handOverContent(admin, { fromPersonId: t.ben, toPersonId: t.kim });
    expect(p.done).toBeGreaterThan(0);
    expect(await ownerOf("dashboards", t.secret)).toBe(t.kim);
  });

  it("takes only an Owner or Admin who is a person, never a Member, a Guest or a key, and names a member as target", async () => {
    const t = await team();
    await expect(handOverContent(t.w.actor(t.ben, "member"), { fromPersonId: t.ben, toPersonId: t.kim })).rejects.toBeInstanceOf(Forbidden);
    await expect(handOverContent(t.w.actor(t.gus, "guest"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim })).rejects.toBeInstanceOf(Forbidden);
    await expect(handOverContent({ ...t.w.actor(t.sara, "owner"), key: { id: 1 } } as never, { fromPersonId: t.ben, toPersonId: t.kim })).rejects.toBeInstanceOf(Forbidden);
    // A Guest, a person of another Workspace and someone unknown cannot take things over.
    const other = await team();
    await expect(handOverContent(t.w.actor(t.sara, "owner"), { fromPersonId: t.ben, toPersonId: t.gus })).rejects.toThrow();
    await expect(handOverContent(t.w.actor(t.sara, "owner"), { fromPersonId: t.ben, toPersonId: other.kim })).rejects.toThrow();
    expect(await ownerOf("dashboards", t.secret)).toBe(t.ben);
  });

  it("checks the shape: items or a person, count, kinds and ids", async () => {
    const t = await team();
    const a = t.w.actor(t.sara, "owner");
    const item = { kind: "dashboard", id: t.shared };
    await expect(handOverContent(a, { toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: [item], fromPersonId: t.ben, toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: [], toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: Array.from({ length: CONTENT_HANDOVER_MAX + 1 }, (_, i) => ({ kind: "deck", id: i + 1 })), toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: [{ kind: "metric", id: 1 }], toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: [{ kind: "deck", id: 1.5 }], toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: "1", toPersonId: t.kim })).rejects.toThrow();
    await expect(handOverContent(a, { items: [item], toPersonId: 5 })).rejects.toThrow();
    await expect(handOverContent(a, { fromPersonId: t.ben, toPersonId: t.ben })).rejects.toThrow();
  });
});

describe("handing over never shows a Metric to someone who cannot see it (#2949)", () => {
  const put = (t: Awaited<ReturnType<typeof team>>, dashboard: number, metric: number) => placeWidget(t.w.actor(t.ben, "member"), dashboard, { type: "metric", id: metric }, undefined, { confirmReveal: true });

  it("leaves a ticked dashboard with its owner when the new owner cannot see a Metric on it, and hands it over once they can", async () => {
    const t = await team();
    const m = await t.w.metric(t.ben);
    await put(t, t.shared, m.id);
    const refused = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim });
    expect(refused).toMatchObject({ done: 0, failed: 1 });
    expect(refused.results[0].message).toMatch(/shows Metrics .+ cannot see\. Share those first\./);
    expect(JSON.stringify(refused)).not.toContain(m.slug);
    expect(await ownerOf("dashboards", t.shared)).toBe(t.ben);
    await t.w.share(m.id, t.kim);
    const ok = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim });
    expect(ok).toMatchObject({ done: 1, failed: 0 });
    expect(await ownerOf("dashboards", t.shared)).toBe(t.kim);
  });

  it("everything of one person: a private dashboard whose Metric only its owner sees stays, the rest moves, by count only", async () => {
    const t = await team();
    const m = await t.w.metric(t.ben);
    await put(t, t.secret, m.id);
    const r = await handOverContent(t.w.actor(t.sara, "owner"), { fromPersonId: t.ben, toPersonId: t.sara });
    expect(r).toMatchObject({ mode: "person", results: [] });
    expect(await ownerOf("dashboards", t.secret)).toBe(t.ben);
    expect(await ownerOf("dashboards", t.shared)).toBe(t.sara);
    expect(await ownerOf("decks", t.deck)).toBe(t.sara);
    expect(r.failed).toBe(1);
  });

  it("is unchanged when the new owner sees every Metric on it", async () => {
    const t = await team();
    const m = await t.w.metric(t.ben); await t.w.share(m.id, t.kim);
    await put(t, t.shared, m.id);
    const r = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim });
    expect(r).toMatchObject({ done: 1, failed: 0 });
  });

  it("leaves a deck with its owner when the new owner cannot see a Metric on it, and moves it once they can", async () => {
    const t = await team();
    const m = await t.w.metric(t.ben);
    await insertRow("shares", { workspace_id: t.w.id, object_type: "deck", object_id: t.deck, user_id: t.sara, role: "viewer" });
    await saveDeck(t.w.actor(t.ben, "member"), t.deck, { store: { "shape:1": { type: "ziffr-widget", props: { metricIds: [m.id], settings: "{}" } } } }, { confirmReveal: true });
    const refused = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "deck", id: t.deck }], toPersonId: t.kim });
    expect(refused).toMatchObject({ done: 0, failed: 1 });
    expect(refused.results[0].message).toMatch(/cannot see\. Share those first\./);
    expect(await ownerOf("decks", t.deck)).toBe(t.ben);
    await t.w.share(m.id, t.kim);
    expect(await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "deck", id: t.deck }], toPersonId: t.kim })).toMatchObject({ done: 1, failed: 0 });
  });

  it("counts a Metric drawn by a widget nested in a free layout", async () => {
    const t = await team();
    const m = await t.w.metric(t.ben);
    const nested = { canvasSeed: { metric_ids: [m.id], settings: {} } };
    await insertRow("widgets", { workspace_id: t.w.id, dashboard_id: t.shared, owner_id: t.ben, template: "canvas", metric_ids: [], settings: nested, x: 0, y: 0, w: 4, h: 3 });
    const refused = await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim });
    expect(refused).toMatchObject({ done: 0, failed: 1 });
    expect(await ownerOf("dashboards", t.shared)).toBe(t.ben);
  });

  it("does not refuse for an Offered Metric of another Workspace: its own rules decide", async () => {
    const t = await team();
    const o = await ws(); const theirs = await o.metric(await o.person("owner"));
    await insertRow("widgets", { workspace_id: t.w.id, dashboard_id: t.shared, owner_id: t.ben, template: "number", metric_ids: [theirs.id], settings: {}, x: 0, y: 0, w: 4, h: 3 });
    expect(await handOverContent(t.w.actor(t.sara, "owner"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: t.kim })).toMatchObject({ done: 1, failed: 0 });
  });

  it("refuses an Admin who hands an item to themselves when they cannot see its Metric", async () => {
    const t = await team();
    const admin = await t.w.person("admin");
    const m = await t.w.metric(t.ben);
    await put(t, t.shared, m.id);
    const refused = await handOverContent(t.w.actor(admin, "admin"), { items: [{ kind: "dashboard", id: t.shared }], toPersonId: admin });
    expect(refused).toMatchObject({ done: 0, failed: 1 });
    expect(await ownerOf("dashboards", t.shared)).toBe(t.ben);
  });
});
