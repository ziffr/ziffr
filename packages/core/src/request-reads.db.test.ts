// Reads kept for one request (docs/guides/request-reads.md; GLOSSARY: Share, Group, Token, Item Access): sharing them
// changes nobody's answer, is never carried to another request, and keeps a page's database calls from growing with the people.
import { afterEach, describe, expect, it } from "vitest";
import { visibleDashboards, visibleDecks, visibleMetricIds, visibleMetricIdsStrict, visibleSight } from "./access";
import { db } from "./db";
import { whoCanBeAsked } from "./questions";
import { workspace } from "./test/db-fixtures";
import { getMetrics, getOrdinaryMetrics } from "./workspace-data";
import { registerRequestMemo } from "./workspace-row";

const cleanups: (() => Promise<void>)[] = [];
const realFetch = globalThis.fetch;
afterEach(async () => { registerRequestMemo((fn) => fn); globalThis.fetch = realFetch; for (const c of cleanups.splice(0)) await c(); });

async function insert(table: string, row: Record<string, unknown>) {
  const { data, error } = await db().from(table).insert(row).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as number;
}

/** One request, as the web app has it: every kept read lives in a map that ends with it. */
async function inOneRequest<T>(run: () => Promise<T>): Promise<T> {
  registerRequestMemo((fn) => {
    const kept = new Map<string, ReturnType<typeof fn>>();
    return (...args) => { const key = JSON.stringify(args); if (!kept.has(key)) kept.set(key, fn(...args)); return kept.get(key)!; };
  });
  try { return await run(); } finally { registerRequestMemo((fn) => fn); }
}

/** A Workspace with every way to see a Metric: owned, shared with a person, a Group and Everyone, on a dashboard, in a deck, submitted. */
async function scene(members: number) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const guest = await w.person("guest");
  const others: string[] = []; for (let i = 0; i < members; i++) others.push(await w.person("member"));
  const [ben, anna] = others;
  const ops = await insert("groups", { name: "Ops", workspace_id: w.id });
  for (const u of [ben, guest]) await db().from("group_members").insert({ group_id: ops, user_id: u, workspace_id: w.id });
  const names = ["Direct", "Grouped", "Everyone", "On a dashboard", "In a deck", "Submitted", "Hidden"];
  const [direct, grouped, all, boarded, decked, submitted, hidden] = await Promise.all(names.map((name) => w.metric(owner, { name })));
  await w.metric(ben, { name: "Ben's own" });
  const { data: everyone } = await db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).maybeSingle();
  const board = await insert("dashboards", { name: "Board", owner_id: owner, workspace_id: w.id });
  await insert("widgets", { owner_id: owner, dashboard_id: board, template: "line", metric_ids: [boarded.id], settings: {}, workspace_id: w.id });
  const deck = await insert("decks", { name: "Deck", owner_id: owner, workspace_id: w.id, document: { slides: [{ blocks: [{ metric_ids: [decked.id] }] }] } });
  const give = (type: string, id: number, to: Record<string, unknown>, role = "viewer") => insert("shares", { object_type: type, object_id: id, role, workspace_id: w.id, ...to });
  await give("metric", direct.id, { user_id: anna });
  await give("metric", grouped.id, { group_id: ops }, "editor");
  if (everyone) await give("metric", all.id, { group_id: everyone.id });
  await give("dashboard", board, { group_id: ops });
  await give("dashboard", board, { user_id: ben }, "editor");
  await give("deck", deck, { user_id: anna });
  await w.token(submitted.id, ben);
  return { w, owner, guest, others, ben, anna, direct, grouped, boarded, hidden };
}

describe("reads kept for one request", () => {
  it("answer an Owner, Members and a Guest exactly as separate reads do", async () => {
    const s = await scene(3); const people = [s.owner, s.guest, ...s.others];
    const ask = async (p: string) => {
      const metrics = await getMetrics(s.w.id);
      const sight = await visibleSight(s.w.id, p, metrics);
      return {
        seen: [...(await visibleMetricIds(s.w.id, p, metrics))].sort(), strict: [...(await visibleMetricIdsStrict(s.w.id, p, metrics))].sort(), sight: [...sight.seen].sort(),
        boards: (await visibleDashboards(s.w.id, p)).map((d) => [d.id, d.role]), decks: (await visibleDecks(s.w.id, p)).map((d) => [d.id, d.role]),
        sightBoards: sight.dashboards.map((d) => [d.id, d.role]), ordinary: (await getOrdinaryMetrics(s.w.id)).map((m) => m.id),
      };
    };
    const apart = []; for (const p of people) apart.push(await ask(p));
    const together = await inOneRequest(() => Promise.all(people.map(ask)));
    expect(together).toEqual(apart);
    // The scene says something: the ways to see differ from person to person.
    expect(new Set(apart.map((a) => a.seen.join())).size).toBeGreaterThan(3);
    for (const a of apart) { expect(a.strict).toEqual(a.seen); expect(a.sight).toEqual(a.seen); expect(a.sightBoards).toEqual(a.boards); }
    expect(apart[2].boards.map(([, role]) => role)).toEqual(["editor"]);
    expect(apart[1].seen).not.toContain(s.hidden.id);
  });

  it("see a Share taken back in the next request, and in the same one where a write decides", async () => {
    const s = await scene(2);
    await inOneRequest(async () => {
      const metrics = await getMetrics(s.w.id);
      expect((await visibleMetricIds(s.w.id, s.anna, metrics)).has(s.direct.id)).toBe(true);
      await db().from("shares").delete().eq("workspace_id", s.w.id).eq("object_type", "metric").eq("object_id", s.direct.id);
      expect((await visibleMetricIdsStrict(s.w.id, s.anna, metrics)).has(s.direct.id)).toBe(false);
    });
    await inOneRequest(async () => expect((await visibleMetricIds(s.w.id, s.anna, await getMetrics(s.w.id))).has(s.direct.id)).toBe(false));
  });

  it("do not grow with the people who could be asked about a Metric", async () => {
    const calls = async (members: number) => {
      const s = await scene(members); let n = 0;
      globalThis.fetch = ((...a: Parameters<typeof fetch>) => { n++; return realFetch(...a); }) as typeof fetch;
      const asked = await inOneRequest(() => whoCanBeAsked(s.w.actor(s.owner), s.grouped.id, [s.owner, s.guest, ...s.others]));
      globalThis.fetch = realFetch;
      expect(asked.sort()).toEqual([s.owner, s.guest, s.ben].sort());
      return n;
    };
    const few = await calls(2); const many = await calls(12);
    expect(many).toBeLessThanOrEqual(few + 2);
    expect(many).toBeLessThanOrEqual(30);
  });
});
