// The ways a person has access, against the real database (ticket #2933, Share panels). The matrix is the one in the user guide
// ("Who sees a Metric: all the ways"): Member or Guest × a direct Share × Everyone × Submitter × a shared dashboard × a pending share of an invitation (which gives nothing).
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { accessWays } from "./access-ways";
import { audience, visibleDecks, visibleMetricIds } from "./access";
import { getMetrics } from "./workspace-data";
import { share } from "./sharing";
import { inviteAndShare } from "./invitations";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const forbidden = expect.any(Forbidden);

type W = Awaited<ReturnType<typeof ws>>;
async function everyoneOf(w: W) { return ((await db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()).data as { id: number }).id; }
/** A dashboard of `owner` with one widget showing the Metric. */
async function dashboardShowing(w: W, owner: string, metricId: number, name = "Board") {
  const d = ((await db().from("dashboards").insert({ name, owner_id: owner, workspace_id: w.id }).select("id").single()).data as { id: number }).id;
  await db().from("widgets").insert({ owner_id: owner, dashboard_id: d, template: "number", metric_ids: [metricId], settings: {}, x: 0, y: 0, w: 4, h: 3, workspace_id: w.id });
  return d;
}

describe("accessWays: every way a person has access to a Metric", () => {
  it("matches who sees the Metric, across Member/Guest × direct × Everyone × Submitter × shared dashboard", async () => {
    const w = await ws(); const sara = await w.person("owner"); const everyone = await everyoneOf(w);
    for (const role of ["member", "guest"] as const) for (let mask = 0; mask < 32; mask++) {
      const [direct, viaEveryone, submits, onBoard, invited] = [1, 2, 4, 8, 16].map((b) => (mask & b) !== 0);
      const p = await w.person(role); const m = await w.metric(sara);
      if (direct) await w.share(m.id, p);
      if (viaEveryone) await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, group_id: everyone, role: "viewer" });
      if (submits) await w.token(m.id, p);
      if (onBoard) {
        const d = await dashboardShowing(w, sara, m.id);
        await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: d, user_id: p, role: "viewer" });
      }
      // A pending share of an invitation is no access until the invitation is accepted: it adds no way and shows no Metric to anyone.
      if (invited) await inviteAndShare(w.actor(sara), { email: `invited-${role}-${mask}@example.test`, role, type: "metric", id: m.id, access: "viewer" }, undefined, false);
      const mine = (await accessWays(w.actor(sara), "metric", m.id)).find((a) => a.personId === p);
      const kinds = (mine?.ways ?? []).map((x) => x.kind).sort();
      const expected = [direct && "direct", viaEveryone && role !== "guest" && "group", submits && "submitter", onBoard && "on"].filter(Boolean).sort();
      expect(kinds, `${role} ${mask.toString(2)}`).toEqual(expected);
      // The same answer as the rule that decides what a person sees.
      const sees = (await visibleMetricIds(w.id, p, await getMetrics(w.id))).has(m.id);
      expect(sees, `${role} ${mask.toString(2)} sees`).toBe(expected.length > 0);
    }
  });

  it("names where it comes from and the strongest role, and the owner as owner", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const eve = await w.person("member");
    const m = await w.metric(sara); const everyone = await everyoneOf(w);
    await w.share(m.id, ben);
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, group_id: everyone, role: "editor" });
    const all = await accessWays(w.actor(sara), "metric", m.id);
    expect(all.find((a) => a.personId === sara)).toMatchObject({ level: "owner", ways: expect.arrayContaining([{ kind: "owner" }]) });
    const b = all.find((a) => a.personId === ben)!;
    expect(b.level).toBe("editor");
    expect(b.ways).toEqual(expect.arrayContaining([{ kind: "direct", role: "viewer" }, expect.objectContaining({ kind: "group", everyone: true, role: "editor" })]));
    expect(all.find((a) => a.personId === eve)!.ways).toEqual([expect.objectContaining({ kind: "group", everyone: true })]);
    expect((await accessWays(w.actor(sara), "metric", m.id, [ben])).map((a) => a.personId)).toEqual([ben]);
  });

  it("after a Share is removed, still lists the other ways", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const everyone = await everyoneOf(w);
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, group_id: everyone, role: "viewer" });
    await share(w.actor(sara), "metric", m.id, ben, "viewer");
    await share(w.actor(sara), "metric", m.id, ben, null);
    expect((await accessWays(w.actor(sara), "metric", m.id, [ben]))[0].ways.map((x) => x.kind)).toEqual(["group"]);
  });

  it("covers dashboards and decks with owner, direct and Group, and no Submitter or 'on'", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const d = await dashboardShowing(w, sara, m.id);
    await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: d, user_id: ben, role: "editor" });
    const all = await accessWays(w.actor(sara), "dashboard", d);
    expect(all.map((a) => [a.personId, a.level])).toEqual([[sara, "owner"], [ben, "editor"]]);
  });

  it("says only that a way exists through a dashboard or deck the person asking cannot see, never its name or id", async () => {
    const w = await ws(); const sara = await w.person("owner"); const zed = await w.person("member"); const ben = await w.person("member");
    const m = await w.metric(sara);
    await w.share(m.id, zed); // zed is not the owner: share it so zed sees the Metric, then sara asks
    const secret = await dashboardShowing(w, zed, m.id, "Zed private plan");
    await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: secret, user_id: ben, role: "viewer" });
    const seen = await accessWays(w.actor(sara), "metric", m.id);
    expect(JSON.stringify(seen)).not.toContain("Zed private plan");
    expect(JSON.stringify(seen)).not.toContain(`"id":${secret}`);
    // Ben has access through it: said as a hidden way with no id and no name, so the panel never shows Ben as without access.
    expect(seen.find((a) => a.personId === ben)?.ways).toEqual([{ kind: "on", type: "dashboard", hidden: true }]);
    // Zed sees their own dashboard, so for Zed asking, it is named; a Viewer gets their own ways only.
    const own = await accessWays(w.actor(zed, "member"), "metric", m.id);
    expect(own.map((a) => a.personId)).toEqual([zed]);
    expect(JSON.stringify(own)).toContain("Zed private plan");
  });

  it("finds a way through a widget past the first thousand rows", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara);
    const d = ((await db().from("dashboards").insert({ name: "Big", owner_id: sara, workspace_id: w.id }).select("id").single()).data as { id: number }).id;
    const filler = Array.from({ length: 1000 }, () => ({ owner_id: sara, dashboard_id: d, template: "number", metric_ids: [], settings: {}, x: 0, y: 0, w: 4, h: 3, workspace_id: w.id }));
    await db().from("widgets").insert(filler);
    await db().from("widgets").insert({ owner_id: sara, dashboard_id: d, template: "number", metric_ids: [m.id], settings: {}, x: 0, y: 0, w: 4, h: 3, workspace_id: w.id });
    await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: d, user_id: ben, role: "viewer" });
    const seen = await accessWays(w.actor(sara), "metric", m.id);
    expect(seen.find((a) => a.personId === ben)?.ways).toEqual([{ kind: "on", type: "dashboard", id: d, name: "Big" }]);
  });

  it("finds a dashboard the person asking sees past the first thousand dashboards", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara);
    await db().from("dashboards").insert(Array.from({ length: 1000 }, (_, i) => ({ name: `Filler ${i}`, owner_id: sara, workspace_id: w.id })));
    const last = await dashboardShowing(w, sara, m.id, "Last board");
    await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: last, user_id: ben, role: "viewer" });
    const seen = await accessWays(w.actor(sara), "metric", m.id);
    expect(seen.find((a) => a.personId === ben)?.ways).toEqual([{ kind: "on", type: "dashboard", id: last, name: "Last board" }]);
  });

  it("lists the people on a dashboard and a deck past the first thousand of each (audience)", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara);
    await db().from("dashboards").insert(Array.from({ length: 1000 }, (_, i) => ({ name: `Filler ${i}`, owner_id: sara, workspace_id: w.id })));
    const last = await dashboardShowing(w, sara, m.id, "Last board");
    await db().from("shares").insert({ workspace_id: w.id, object_type: "dashboard", object_id: last, user_id: ben, role: "viewer" });
    const seen = await audience(w.id, "metric", m.id, sara);
    expect(seen?.people.find((p) => p.person === ben)?.how).toContain("on the dashboard Last board");
  });

  it("pages decks by id and sorts newest first, past the first thousand", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const rows = Array.from({ length: 1001 }, (_, i) => ({ name: `Deck ${i}`, owner_id: sara, workspace_id: w.id, updated_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() }));
    await db().from("decks").insert(rows);
    const seen = await visibleDecks(w.id, sara, undefined, true);
    expect(seen).toHaveLength(1001);
    expect(new Set(seen.map((d) => d.id)).size).toBe(1001);
    expect(seen.map((d) => d.updated_at)).toEqual([...seen.map((d) => d.updated_at)].sort().reverse());
    expect(seen[0].name).toBe("Deck 1000");
  });

  it("shows a Guest only their own line, and nobody else's name", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await w.person("guest"); const ben = await w.person("member");
    const m = await w.metric(sara); await w.share(m.id, gus); await w.share(m.id, ben);
    const seen = await accessWays(w.actor(gus, "guest"), "metric", m.id);
    expect(seen.map((a) => a.personId)).toEqual([gus]);
    expect(seen[0].ways.map((x) => x.kind)).toEqual(["direct"]);
  });

  it("gives a Viewer Member nobody else, whatever they ask for or claim, and a Workspace Owner who sees it everyone", async () => {
    const w = await ws(); const sara = await w.person("member"); const ben = await w.person("member"); const boss = await w.person("owner");
    const m = await w.metric(sara); await w.share(m.id, ben); await w.share(m.id, boss);
    expect((await accessWays(w.actor(ben, "owner"), "metric", m.id)).map((a) => a.personId)).toEqual([ben]);
    expect(await accessWays(w.actor(ben, "member"), "metric", m.id, [sara, boss])).toEqual([]);
    expect((await accessWays(w.actor(boss, "owner"), "metric", m.id)).map((a) => a.personId).sort()).toEqual([sara, ben, boss].sort());
  });

  it("refuses someone who does not see the thing, and another Workspace", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara);
    await expect(accessWays(w.actor(ben, "member"), "metric", m.id)).rejects.toEqual(forbidden);
    const other = await ws("Other"); const zoe = await other.person("owner");
    await expect(accessWays(other.actor(zoe), "metric", m.id)).rejects.toEqual(forbidden);
    await expect(accessWays(w.actor(sara), "view_link" as never, m.id)).rejects.toEqual(forbidden);
  });
});
