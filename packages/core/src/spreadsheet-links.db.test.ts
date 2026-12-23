// Spreadsheet Links against the real database (spec 0092; GLOSSARY: Spreadsheet Link): only the hash is kept, a read
// answers what the person may see now, each way an address ends or pauses, the limits, and who may make or change one.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { removeMember } from "./handover";
import { secretHash } from "./link-secret";
import {
  listSpreadsheetLinks, makeSpreadsheetLink, mySpreadsheetLinks, readSpreadsheetLink, revokeSpreadsheetLink, setSpreadsheetLinks,
  SPREADSHEET_HEADER, SPREADSHEET_LINKS_PER_PERSON, SPREADSHEET_PERIODS, SPREADSHEET_READS_PER_HOUR, SPREADSHEET_UNUSED_DAYS,
} from "./spreadsheet-links";
import { DEMO_WORKSPACE_ID } from "./team";
import { opened, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(options: { practice?: boolean } = {}) { const w = await workspace("Test", options); cleanups.push(w.cleanup); return w; }
const lines = async (secret: string) => {
  const r = await readSpreadsheetLink(secret);
  if (r.status !== "ok") throw new Error(`Expected the file, got ${r.status}`);
  expect(r.csv.endsWith("\r\n")).toBe(true);
  return r.csv.slice(0, -2).split("\r\n");
};
const NOT_FOUND = { status: "not_found" };
const stored = async (workspaceId: string) => (await db().from("spreadsheet_links").select("*").eq("workspace_id", workspaceId).throwOnError()).data ?? [];

/** Sara owns two Metrics with values; Ben is a member with a link to both. */
async function linked() {
  const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
  const revenue = await w.metric(sara, { name: "Revenue", unit: "EUR", decimals: 2 });
  const visits = await w.metric(sara, { name: "Visits" });
  await w.share(revenue.id, ben); await w.share(visits.id, ben);
  await w.value(revenue.id, "2026-02-01", 1234.5); await w.value(revenue.id, "2026-01-01", 1000);
  await w.value(visits.id, "2026-01-01", 7);
  const actor = w.actor(ben, "member");
  const { id, secret } = await makeSpreadsheetLink(actor, "My sheet", [visits.id, revenue.id]);
  return { w, sara, ben, actor, revenue, visits, id, secret };
}

describe("making and reading", () => {
  it("keeps only the hash and answers the picked Metrics in order, each oldest first", async () => {
    const { w, secret } = await linked();
    const rows = await stored(w.id);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(secret);
    expect(rows[0]!.secret_hash).toBe(secretHash(secret));
    expect(await lines(secret)).toEqual([
      SPREADSHEET_HEADER,
      '"Visits","",month,2026-01-01,7,final',
      '"Revenue","EUR",month,2026-01-01,1000,final',
      '"Revenue","EUR",month,2026-02-01,1234.5,final',
    ]);
    expect(await readSpreadsheetLink("A".repeat(43))).toEqual(NOT_FOUND);
    expect(await readSpreadsheetLink("../../etc/passwd")).toEqual(NOT_FOUND);
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", w.id).like("kind", "spreadsheet_link.%").order("id")).data, { dropId: true });
    expect(events).toEqual([{ kind: "spreadsheet_link.made", details: { metrics: 2 } }]);
    expect(JSON.stringify(events)).not.toContain(secret);
  });

  it("gives a hostile Metric name and unit as text", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: '=HYPERLINK("x");=1', unit: "@a" });
    await w.value(m.id, "2026-01-01", 1);
    const { secret } = await makeSpreadsheetLink(w.actor(sara), "s", [m.id]);
    expect((await lines(secret))[1]).toBe(`"'=HYPERLINK(""x"");'=1","'@a",month,2026-01-01,1,final`);
  });

  it("gives the stored value, not rounded to the Metric's decimals", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "Balance", decimals: 0 });
    await w.value(m.id, "2026-01-01", -12.5);
    const { secret } = await makeSpreadsheetLink(w.actor(sara), "s", [m.id]);
    expect((await lines(secret))[1]).toBe('"Balance","",month,2026-01-01,-12.5,final');
  });

  it("gives only the newest periods", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara);
    for (let i = 0; i <= SPREADSHEET_PERIODS; i++) await w.value(m.id, new Date(Date.UTC(2010, i, 1)).toISOString().slice(0, 10), i);
    const { secret } = await makeSpreadsheetLink(w.actor(sara), "s", [m.id]);
    const got = await lines(secret);
    expect(got).toHaveLength(SPREADSHEET_PERIODS + 1);
    expect(got[1]).toContain(",2010-02-01,1,");
  });
});

describe("what the person may see", () => {
  it("leaves out a Metric they no longer see or that is deleted, and keeps the header when none is left", async () => {
    const { w, ben, revenue, visits, secret } = await linked();
    await w.unshare(revenue.id, ben);
    expect(await lines(secret)).toEqual([SPREADSHEET_HEADER, '"Visits","",month,2026-01-01,7,final']);
    await db().from("observations").delete().eq("metric_id", visits.id).throwOnError();
    await db().from("metrics").delete().eq("id", visits.id).throwOnError();
    expect(await lines(secret)).toEqual([SPREADSHEET_HEADER]);
  });

  it("gives a Guest only what is shared with them", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await w.person("guest");
    const shared = await w.metric(sara, { name: "Shared" });
    const hidden = await w.metric(sara, { name: "Hidden" });
    await w.share(shared.id, gus);
    await w.value(shared.id, "2026-01-01", 1); await w.value(hidden.id, "2026-01-01", 2);
    const guest = w.actor(gus, "guest");
    await expect(makeSpreadsheetLink(guest, "s", [shared.id, hidden.id])).rejects.toThrow(Forbidden);
    const { secret } = await makeSpreadsheetLink(guest, "s", [shared.id]);
    // Also when the stored choice holds one they never saw.
    await db().from("spreadsheet_links").update({ metric_ids: [hidden.id, shared.id] }).eq("workspace_id", w.id).throwOnError();
    expect(await lines(secret)).toEqual([SPREADSHEET_HEADER, '"Shared","",month,2026-01-01,1,final']);
  });

  it("follows a member who became a Guest", async () => {
    const { w, ben, secret } = await linked();
    await w.setRole(ben, "guest");
    await db().from("shares").delete().eq("workspace_id", w.id).eq("user_id", ben).throwOnError();
    expect(await lines(secret)).toEqual([SPREADSHEET_HEADER]);
  });

  it("takes no Metric of another Workspace", async () => {
    const { w, sara } = await linked();
    const other = await ws(); const olga = await other.person("owner");
    const theirs = await other.metric(olga);
    await expect(makeSpreadsheetLink(w.actor(sara), "s", [theirs.id])).rejects.toThrow(Forbidden);
  });
});

describe("how an address ends or pauses", () => {
  it("ends when the person leaves, and a new membership revives nothing", async () => {
    const { w, sara, ben, secret } = await linked();
    await removeMember(w.actor(sara), ben, sara);
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    await db().from("memberships").insert({ workspace_id: w.id, user_id: ben, role: "member" }).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    expect(await stored(w.id)).toEqual([]);
  });

  it("is revoked by its person or an Owner, never by another member", async () => {
    const { w, sara, actor, id, secret } = await linked();
    const mia = await w.person("member");
    await revokeSpreadsheetLink(w.actor(mia, "member"), id);
    await lines(secret);
    await revokeSpreadsheetLink(w.actor(sara), id);
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    expect(await mySpreadsheetLinks(actor)).toEqual([]);
  });

  it("ends when an Owner switches the links off, and stays ended", async () => {
    const { w, sara, actor, visits, secret } = await linked();
    await expect(setSpreadsheetLinks(actor, false)).rejects.toThrow(Forbidden);
    await setSpreadsheetLinks(w.actor(sara), false);
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    await expect(makeSpreadsheetLink(actor, "s", [visits.id])).rejects.toThrow(Refused);
    await setSpreadsheetLinks(w.actor(sara), true);
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
  });

  it("gives nothing while the account or the Workspace waits to be deleted, or the Workspace is closed", async () => {
    const { w, ben, secret } = await linked();
    const later = new Date(Date.now() + 8 * 86_400_000).toISOString();
    await db().from("account_deletions").insert({ person_id: ben, code_hash: "0".repeat(64), code_expires_at: later, path: "later", confirmed_at: new Date().toISOString(), run_at: later }).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    await db().from("account_deletions").delete().eq("person_id", ben).throwOnError();
    await lines(secret);
    await db().from("workspace_deletions").insert({ workspace_id: w.id, by_installation_admin: true }).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    await db().from("workspace_deletions").delete().eq("workspace_id", w.id).throwOnError();
    await db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", w.id).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    await db().from("workspaces").update({ closed_by_admin_at: null }).eq("id", w.id).throwOnError();
    await lines(secret);
  });

  it("gives nothing once the Trial has ended", async () => {
    const { w, secret } = await linked();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", w.id).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
  });

  it("ends after the unused days without a read", async () => {
    const { w, actor, secret } = await linked();
    const long = new Date(Date.now() - (SPREADSHEET_UNUSED_DAYS + 1) * 86_400_000).toISOString();
    await db().from("spreadsheet_links").update({ created_at: long }).eq("workspace_id", w.id).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    expect(await mySpreadsheetLinks(actor)).toEqual([]);
  });

  it("goes with the person's row", async () => {
    const { w, ben } = await linked();
    const { data } = await db().from("person_references").select("erasing").eq("table_name", "spreadsheet_links").eq("column_name", "person_id").single().throwOnError();
    expect(data).toEqual({ erasing: "row" });
    expect((await db().rpc("person_reference_gaps").throwOnError()).data).toEqual([]);
    await w.dropMember(ben);
    expect(await stored(w.id)).toEqual([]);
  });
});

describe("limits and who may", () => {
  it("refuses reads over the hourly limit, and still says not found once ended", async () => {
    const { w, sara, id, secret } = await linked();
    await db().from("spreadsheet_links").update({ window_started_at: new Date().toISOString(), window_reads: SPREADSHEET_READS_PER_HOUR }).eq("id", id).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual({ status: "rate_limited" });
    await db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", w.id).throwOnError();
    expect(await readSpreadsheetLink(secret)).toEqual(NOT_FOUND);
    await revokeSpreadsheetLink(w.actor(sara), id);
  });

  it("holds a person to the number of links and a link to its Metrics", async () => {
    const { actor, visits } = await linked();
    for (let i = 1; i < SPREADSHEET_LINKS_PER_PERSON; i++) await makeSpreadsheetLink(actor, "s", [visits.id]);
    await expect(makeSpreadsheetLink(actor, "s", [visits.id])).rejects.toThrow(Refused);
    await expect(makeSpreadsheetLink(actor, "s", [])).rejects.toThrow(Refused);
    await expect(makeSpreadsheetLink(actor, "s", Array.from({ length: 51 }, (_, i) => i + 1))).rejects.toThrow(Refused);
    await expect(makeSpreadsheetLink(actor, " ", [visits.id])).rejects.toThrow(Refused);
  });

  it("lets no key or assistant make, see or change one, and the demo hands out none", async () => {
    const { w, sara, id, visits } = await linked();
    const keyed = { ...w.actor(sara), key: {} } as never;
    for (const f of [() => makeSpreadsheetLink(keyed, "s", [visits.id]), () => mySpreadsheetLinks(keyed), () => listSpreadsheetLinks(keyed), () => revokeSpreadsheetLink(keyed, id), () => setSpreadsheetLinks(keyed, false)]) await expect(f()).rejects.toThrow(Forbidden);
    await expect(makeSpreadsheetLink({ ...w.actor(sara), workspaceId: DEMO_WORKSPACE_ID }, "s", [1])).rejects.toThrow();
  });

  it("tells Owners who has one, without its name or Metrics, and tells members nothing", async () => {
    const { w, sara, ben, actor } = await linked();
    await expect(listSpreadsheetLinks(actor)).rejects.toThrow(Forbidden);
    const [holder] = await listSpreadsheetLinks(w.actor(sara));
    expect(Object.keys(holder!).sort()).toEqual(["id", "lastReadAt", "madeAt", "person", "personId"]);
    expect(holder!.personId).toBe(ben);
    expect(await mySpreadsheetLinks(w.actor(sara))).toEqual([]);
  });

  it("holds one in a Practice Workspace only for its person", async () => {
    const w = await ws({ practice: true });
    const me = await w.person("owner", { id: w.practiceFor! });
    const other = await w.madeUp("member");
    const m = await w.metric(me);
    await w.share(m.id, other);
    const { secret } = await makeSpreadsheetLink(w.actor(me), "s", [m.id]);
    expect(await lines(secret)).toEqual([SPREADSHEET_HEADER]);
    await expect(makeSpreadsheetLink(w.actor(other, "member"), "s", [m.id])).rejects.toThrow();
  });
});
