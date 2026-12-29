// Archiving Dashboards and Decks from Content (spec 0084 C3) against the real database: Roles, Workspace, what each list
// leaves out, and that opening and access stay as they were.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { visibleDashboards, visibleDecks } from "./access";
import { archiveContent } from "./content-archive";
import { listContent } from "./content-list";
import { createDashboard } from "./dashboards";
import { createDeck } from "./decks";
import { db } from "./db";
import { homeDashboard } from "./home";
import { pinDashboard, pinnedDashboards } from "./pinned-dashboards";
import { auditRowsOf, opened, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function team() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("admin"); const ben = await w.person("member"); const gus = await w.person("guest");
  const a = { sara: w.actor(sara, "owner"), ada: w.actor(ada, "admin"), ben: w.actor(ben, "member"), gus: w.actor(gus, "guest") };
  const dSara = await createDashboard(a.sara, "Sara board");
  const dBen = await createDashboard(a.ben, "Ben board");
  const deckBen = await createDeck(a.ben, "Ben deck");
  return { w, sara, ada, ben, gus, a, dSara, dBen, deckBen };
}
const archivedAt = async (table: "dashboards" | "decks", id: number) => (await db().from(table).select("archived_at").eq("id", id).single()).data!.archived_at as string | null;

describe("archiveContent", () => {
  it("archives a ticked item, keeps it open by access, leaves it out of Home and pins, and brings it back", async () => {
    const t = await team();
    await pinDashboard(t.a.sara, t.dSara);
    const r = await archiveContent(t.a.sara, { items: [{ kind: "dashboard", id: t.dSara }], archived: true });
    expect(r.done).toBe(1);
    expect((await visibleDashboards(t.w.id, t.sara)).find((d) => d.id === t.dSara)).toMatchObject({ role: "owner", archived_at: expect.any(String) });
    expect((await listContent(t.a.sara, {})).items.find((i) => i.kind === "dashboard" && i.id === t.dSara)?.archived).toBe(true);
    expect(await homeDashboard(t.a.sara)).toBeNull();
    expect(await pinnedDashboards(t.a.sara)).toEqual([]);
    expect((await auditRowsOf(t.w.id, "content.archived")).length).toBe(1);
    expect((await archiveContent(t.a.sara, { items: [{ kind: "dashboard", id: t.dSara }], archived: true })).done).toBe(0);
    expect((await archiveContent(t.a.sara, { items: [{ kind: "dashboard", id: t.dSara }], archived: false })).done).toBe(1);
    expect(await archivedAt("dashboards", t.dSara)).toBeNull();
    expect((await pinnedDashboards(t.a.sara)).map((d) => d.id)).toEqual([t.dSara]);
  });

  it("answers the same for another person's private item as for a missing one, and leaves it alone", async () => {
    const t = await team();
    const r = await archiveContent(t.a.ada, { items: [{ kind: "deck", id: t.deckBen }, { kind: "deck", id: 2000000000 }], archived: true });
    expect(r.done).toBe(0);
    expect(r.results[0].message).toBe(r.results[1].message);
    expect(await archivedAt("decks", t.deckBen)).toBeNull();
  });

  it("archives everything of one person by count only, and the owner of an item can bring it back", async () => {
    const t = await team();
    const r = await archiveContent(t.a.ada, { fromPersonId: t.ben, archived: true });
    expect(r).toEqual({ mode: "person", done: 2, failed: 0, results: [] });
    expect((await visibleDecks(t.w.id, t.ben)).find((d) => d.id === t.deckBen)?.archived_at).toBeTruthy();
    expect((await archiveContent(t.a.ben, { items: [{ kind: "deck", id: t.deckBen }], archived: false })).done).toBe(1);
    expect((await archiveContent(t.a.ada, { fromPersonId: t.ben, archived: false })).done).toBe(1);
    expect(await archivedAt("dashboards", t.dBen)).toBeNull();
  });

  it("refuses Members and Guests archiving, an Admin on an Owner's things, another Workspace and bad input", async () => {
    const t = await team();
    const one = { items: [{ kind: "dashboard", id: t.dSara }], archived: true };
    await expect(archiveContent(t.a.ben, one)).rejects.toBeInstanceOf(Forbidden);
    await expect(archiveContent(t.a.gus, { ...one, archived: false })).rejects.toBeInstanceOf(Forbidden);
    await expect(archiveContent(t.a.ben, { fromPersonId: t.sara, archived: false })).rejects.toBeInstanceOf(Forbidden);
    await expect(archiveContent(t.a.ada, { fromPersonId: t.sara, archived: true })).rejects.toBeInstanceOf(Forbidden);
    await db().from("shares").insert({ workspace_id: t.w.id, object_type: "dashboard", object_id: t.dSara, user_id: t.ada, role: "editor" }).throwOnError();
    expect((await archiveContent(t.a.ada, one)).done).toBe(0);
    const other = await team();
    expect((await archiveContent(other.a.sara, one)).done).toBe(0);
    expect(await archivedAt("dashboards", t.dSara)).toBeNull();
    await expect(archiveContent(t.a.sara, { items: [{ kind: "metric", id: 1 }], archived: true })).rejects.toThrow();
    await expect(archiveContent(t.a.sara, { items: [], archived: true })).rejects.toThrow();
    await expect(archiveContent(t.a.sara, { ...one, fromPersonId: t.ben })).rejects.toThrow();
  });

  it("tells the person once, with the number and no name, when someone else archives everything of theirs", async () => {
    const { w, ada, ben, a } = await team();
    const told = async () => {
      const { data } = await db().from("deliveries").select("id, subject, body").eq("workspace_id", w.id).eq("recipient_id", ben).eq("kind", "notice");
      return opened("deliveries", w.id, data ?? []);
    };
    const done = await archiveContent(a.ada, { fromPersonId: ben, archived: true });
    expect(done).toMatchObject({ done: 2, failed: 0 });
    const [note, ...more] = await told();
    expect(more).toEqual([]);
    expect(note.subject).toBe("2 of your items were archived");
    expect(note.body).toContain("/content");
    // A run that changes nothing says nothing, and neither does bringing back.
    await archiveContent(a.ada, { fromPersonId: ben, archived: true });
    await archiveContent(a.ada, { fromPersonId: ben, archived: false });
    expect(await told()).toHaveLength(1);
    expect(await archiveContent(a.ada, { fromPersonId: ada, archived: true })).toMatchObject({ failed: 0 });
  });
});
