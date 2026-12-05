// The Content list (spec 0084 C1) against the real database: each kind, who sees what, count rows, paging, bad input.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { CONTENT_PAGE_MAX, listContent } from "./content-list";
import { createDashboard } from "./dashboards";
import { createDeck } from "./decks";
import { share, shareWithGroup } from "./sharing";
import { createGroup, setGroupMember } from "./team";
import { createViewLink, revokeViewLink } from "./view-links";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const names = (p: { items: { name: string }[] }) => p.items.map((i) => i.name).sort();

/** A Workspace with Sara (owner), Ben and Ann (members) and a Guest, each with things of their own. */
async function team() {
  const w = await ws();
  const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member"); const gus = await w.person("guest");
  const a = (p: string, r: "owner" | "admin" | "member" | "guest") => w.actor(p, r);
  const dSara = await createDashboard(a(sara, "owner"), "Sara board");
  const dBen = await createDashboard(a(ben, "member"), "Ben private board");
  const dBenShared = await createDashboard(a(ben, "member"), "Ben shared board");
  await share(a(ben, "member"), "dashboard", dBenShared, ann, "viewer");
  const deckBen = await createDeck(a(ben, "member"), "Ben private deck");
  const deckAnn = await createDeck(a(ann, "member"), "Ann deck");
  return { w, sara, ben, ann, gus, a, dSara, dBen, dBenShared, deckBen, deckAnn };
}

describe("listContent", () => {
  it("an Owner sees what they may see and only counts what is private to others", async () => {
    const t = await team();
    const page = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard", "deck"] });
    expect(names(page)).toEqual(["Sara board"]);
    expect(page.privateCounts).toEqual([{ ownerId: t.ben, count: 3 }, { ownerId: t.ann, count: 1 }]);
    // No name of a private item anywhere in the answer.
    const text = JSON.stringify(page);
    for (const hidden of ["Ben private board", "Ben shared board", "Ben private deck", "Ann deck"]) expect(text).not.toContain(hidden);
  });

  it("shows what was shared with them, with how many people see it", async () => {
    const t = await team();
    await share(t.a(t.ben, "member"), "dashboard", t.dBen, t.sara, "viewer");
    const page = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard"] });
    expect(names(page)).toEqual(["Ben private board", "Sara board"]);
    expect(page.items.find((i) => i.name === "Ben private board")!.sharedWith).toBe(1);
    expect(page.privateCounts).toEqual([{ ownerId: t.ben, count: 1 }]);
    const sharedOnly = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard"], filters: { shared: "shared" } });
    expect(names(sharedOnly)).toEqual(["Ben private board"]);
  });

  it("a Member sees only their own things and no counts; a Guest and a key see nothing", async () => {
    const t = await team();
    const page = await listContent(t.a(t.ben, "member"), {});
    expect(names(page)).toEqual(["Ben private board", "Ben private deck", "Ben shared board"]);
    expect(page.privateCounts).toEqual([]);
    await expect(listContent(t.a(t.gus, "guest"), {})).rejects.toBeInstanceOf(Forbidden);
    await expect(listContent({ ...t.a(t.sara, "owner"), key: { id: "k", scopes: [] } } as never, {})).rejects.toBeInstanceOf(Forbidden);
  });

  it("another Workspace's things never appear, not even as a count", async () => {
    const t = await team(); const other = await ws(); const o = await other.person("owner");
    await createDashboard(other.actor(o, "owner"), "Elsewhere board");
    const page = await listContent(t.a(t.sara, "owner"), {});
    expect(JSON.stringify(page)).not.toContain("Elsewhere");
    expect(page.privateCounts.find((c) => c.ownerId === o)).toBeUndefined();
    expect(names(await listContent(other.actor(o, "owner"), {}))).toEqual(["Elsewhere board"]);
  });

  it("lists View Links without their token, and counts the ones on private things", async () => {
    const t = await team();
    await createViewLink(t.a(t.sara, "owner"), "dashboard", t.dSara, { label: "For the board", expires: inDays(7), frozen: false });
    await createViewLink(t.a(t.ben, "member"), "dashboard", t.dBen, { label: "Ben's link", expires: inDays(7), frozen: false });
    const page = await listContent(t.a(t.sara, "owner"), { kinds: ["view_link"] });
    expect(names(page)).toEqual(["For the board"]);
    expect(page.privateCounts).toEqual([{ ownerId: t.ben, count: 1 }]);
    const { data: row } = await db().from("view_links").select("token").eq("workspace_id", t.w.id).eq("label", "For the board").single();
    expect(JSON.stringify(page)).not.toContain(row!.token);
    expect(page.items[0].link).toMatchObject({ revoked: false, frozen: false });
    expect(names(await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard"], filters: { hasViewLink: true } }))).toEqual(["Sara board"]);
  });

  it("lists Snapshots, Findings and Deck Templates under the same rule", async () => {
    const t = await team();
    const snap = (dashboardId: number, label: string) => db().from("dashboard_snapshots").insert({ workspace_id: t.w.id, dashboard_id: dashboardId, period_kind: "month", period_start: "2026-01-01", period_end: "2026-01-31", label, taken_by: t.sara, shown_at: new Date().toISOString() });
    await snap(t.dSara, "January");
    await snap(t.dBen, "Ben January");
    await db().from("widgets").insert([{ workspace_id: t.w.id, owner_id: t.sara, dashboard_id: t.dSara, template: "story", metric_ids: [] }, { workspace_id: t.w.id, owner_id: t.ben, dashboard_id: t.dBen, template: "story", metric_ids: [] }]);
    await db().from("team_templates").insert({ workspace_id: t.w.id, owner_id: t.ben, kind: "deck", name: "Ben's deck template", view: "deck" });
    const page = await listContent(t.a(t.sara, "owner"), { kinds: ["snapshot", "finding", "deck_template"] });
    expect(page.items.map((i) => i.kind).sort()).toEqual(["deck_template", "finding", "snapshot"]);
    expect(names(page)).toContain("Ben's deck template");
    expect(page.privateCounts).toEqual([{ ownerId: t.ben, count: 2 }]);
    expect(JSON.stringify(page)).not.toContain("Ben January");
    expect(names(await listContent(t.a(t.ben, "member"), { kinds: ["deck_template"] }))).toEqual(["Ben's deck template"]);
  });

  it("cuts a page to the server's cap, pages stably, and searches names as plain text", async () => {
    const t = await team();
    for (let i = 0; i < CONTENT_PAGE_MAX + 5; i++) await createDashboard(t.a(t.sara, "owner"), `Board ${String(i).padStart(3, "0")}`);
    const first = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard"], pageSize: 1000 });
    const second = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard"], page: 2, pageSize: 1000 });
    expect(first.items).toHaveLength(CONTENT_PAGE_MAX);
    expect(first.pageSize).toBe(CONTENT_PAGE_MAX);
    expect(first.total).toBe(CONTENT_PAGE_MAX + 6);
    expect(second.items).toHaveLength(6);
    expect(new Set([...first.items, ...second.items].map((i) => i.id)).size).toBe(CONTENT_PAGE_MAX + 6);
    // Hostile text finds nothing and breaks nothing: it is only ever compared as text.
    for (const q of ["%", "_", "'; drop table dashboards; --", "), id.eq.1", "a".repeat(5000)]) expect((await listContent(t.a(t.sara, "owner"), { query: q })).items).toEqual([]);
    expect(names(await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard"], query: "  BOARD 004 " }))).toEqual(["Board 004"]);
  });

  it("refuses unknown kinds, filters and pages", async () => {
    const t = await team(); const o = t.a(t.sara, "owner");
    for (const bad of [
      { kinds: ["metric"] }, { kinds: [1 as never] }, { filters: { shared: "all" as never } }, { filters: { ownerId: "x'; --" } },
      { filters: { unchangedDays: -1 } }, { filters: { unchangedDays: 1.5 } }, { filters: { hasViewLink: "yes" as never } },
      { page: 0 }, { page: 1.5 }, { pageSize: 0 }, { filters: null as never },
    ]) await expect(listContent(o, bad), JSON.stringify(bad)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("listContent: what a non-owner never learns", () => {
  it("a Viewer or Editor of someone else's dashboard or deck gets no View Links, no flag, no creator", async () => {
    const t = await team();
    await share(t.a(t.ben, "member"), "dashboard", t.dBen, t.ann, "viewer");
    await share(t.a(t.ben, "member"), "dashboard", t.dBenShared, t.sara, "editor");
    await share(t.a(t.ben, "member"), "deck", t.deckBen, t.ann, "editor");
    await createViewLink(t.a(t.ben, "member"), "dashboard", t.dBen, { label: "Ben secret link", expires: inDays(7), frozen: false });
    await createViewLink(t.a(t.ben, "member"), "deck", t.deckBen, { label: "Ben deck link", expires: inDays(7), frozen: false });
    for (const [p, role] of [[t.ann, "member"], [t.sara, "owner"]] as const) {
      const page = await listContent(t.a(p, role), { kinds: ["dashboard", "deck", "view_link"] });
      expect(page.items.filter((i) => i.kind === "view_link")).toEqual([]);
      expect(page.items.every((i) => !i.hasViewLink)).toBe(true);
      expect(JSON.stringify(page)).not.toMatch(/Ben secret link|Ben deck link/);
    }
    // Ben, who owns them, sees both and the flag.
    const mine = await listContent(t.a(t.ben, "member"), { kinds: ["dashboard", "deck", "view_link"] });
    expect(names({ items: mine.items.filter((i) => i.kind === "view_link") })).toEqual(["Ben deck link", "Ben secret link"]);
    expect(mine.items.find((i) => i.name === "Ben private board")!.hasViewLink).toBe(true);
    expect(names(await listContent(t.a(t.ann, "member"), { kinds: ["dashboard"], filters: { hasViewLink: true } }))).toEqual([]);
  });

  it("an Admin gains no access by role; a Group share shows the thing but not its links", async () => {
    const t = await team();
    const admin = await t.w.person("admin");
    const adminSees = await listContent(t.a(admin, "admin"), { kinds: ["dashboard", "deck"] });
    expect(adminSees.items).toEqual([]);
    expect(adminSees.privateCounts).toEqual([{ ownerId: t.sara, count: 1 }, { ownerId: t.ben, count: 3 }, { ownerId: t.ann, count: 1 }].sort((x, y) => y.count - x.count || x.ownerId.localeCompare(y.ownerId)));
    await createGroup(t.a(t.sara, "owner"), "Board");
    const { data: g } = await db().from("groups").select("id").eq("workspace_id", t.w.id).eq("name", "Board").single();
    await setGroupMember(t.a(t.sara, "owner"), g!.id, admin, true);
    await shareWithGroup(t.a(t.sara, "owner"), "dashboard", t.dSara, g!.id, "viewer");
    await createViewLink(t.a(t.sara, "owner"), "dashboard", t.dSara, { label: "Sara link", expires: inDays(7), frozen: false });
    const page = await listContent(t.a(admin, "admin"), { kinds: ["dashboard", "view_link"] });
    expect(names(page)).toEqual(["Sara board"]);
    expect(page.items[0].hasViewLink).toBe(false);
    expect(page.privateCounts.find((c) => c.ownerId === t.sara)).toEqual({ ownerId: t.sara, count: 1 });
  });

  it("a deck View Link of another person's deck is counted, not named; revoked and expired links show their state to the owner", async () => {
    const t = await team();
    const tok = await createViewLink(t.a(t.ben, "member"), "deck", t.deckBen, { label: "Deck link", expires: inDays(7), frozen: false });
    const page = await listContent(t.a(t.sara, "owner"), { kinds: ["view_link"] });
    expect(page.items).toEqual([]);
    expect(page.privateCounts).toEqual([{ ownerId: t.ben, count: 1 }]);
    expect(JSON.stringify(page)).not.toContain(tok);
    const l1 = await createViewLink(t.a(t.sara, "owner"), "dashboard", t.dSara, { label: "Revoked one", expires: inDays(7), frozen: false });
    await createViewLink(t.a(t.sara, "owner"), "dashboard", t.dSara, { label: "Old one", expires: inDays(7), frozen: false });
    const { data: r } = await db().from("view_links").select("id").eq("token", l1).single();
    await revokeViewLink(t.a(t.sara, "owner"), r!.id);
    await db().from("view_links").update({ expires_at: inDays(-2) }).eq("workspace_id", t.w.id).eq("label", "Old one");
    const mine = await listContent(t.a(t.sara, "owner"), { kinds: ["view_link", "dashboard"] });
    expect(mine.items.find((i) => i.name === "Revoked one")!.link!.revoked).toBe(true);
    expect(mine.items.find((i) => i.name === "Old one")!.link!.revoked).toBe(false);
    // Neither a revoked nor an expired link makes the dashboard "have a View Link".
    expect(mine.items.find((i) => i.name === "Sara board")!.hasViewLink).toBe(false);
  });

  it("a draft Snapshot is in neither the list nor the counts; a Finding title on a hidden dashboard is never returned", async () => {
    const t = await team();
    // One Snapshot per dashboard and period: each gets its own month.
    let month = 0;
    const snap = (dashboardId: number, label: string, shown: boolean) => { month += 1; const mm = String(month).padStart(2, "0"); return db().from("dashboard_snapshots").insert({ workspace_id: t.w.id, dashboard_id: dashboardId, period_kind: "month", period_start: `2026-${mm}-01`, period_end: `2026-${mm}-28`, label, taken_by: t.sara, shown_at: shown ? new Date().toISOString() : null }); };
    await snap(t.dSara, "Draft on visible", false);
    await snap(t.dBen, "Draft on hidden", false);
    await snap(t.dBen, "Shown on hidden", true);
    await db().from("widgets").insert({ workspace_id: t.w.id, owner_id: t.ben, dashboard_id: t.dBen, template: "story", metric_ids: [], title: "Secret Finding title" });
    const page = await listContent(t.a(t.sara, "owner"), { kinds: ["snapshot", "finding"] });
    expect(page.items).toEqual([]);
    expect(page.privateCounts).toEqual([{ ownerId: t.ben, count: 2 }]);
    expect(JSON.stringify(page)).not.toMatch(/Draft on|Shown on hidden|Secret Finding/);
  });

  it("the owner filter and the search change neither the counts nor the total of hidden things", async () => {
    const t = await team();
    const all = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard", "deck"] });
    const filtered = await listContent(t.a(t.sara, "owner"), { kinds: ["dashboard", "deck"], query: "nothing matches", filters: { ownerId: t.ann } });
    expect(filtered.items).toEqual([]);
    expect(filtered.total).toBe(0);
    expect(filtered.privateCounts).toEqual(all.privateCounts);
    expect(all.total).toBe(1);
    expect(all.truncated).toBe(false);
  });
});
