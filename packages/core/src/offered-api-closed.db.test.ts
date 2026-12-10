// The API and MCP stay closed to Offered Metrics, and a Stand-in gains and loses nothing (spec 0100 ticket 9; GLOSSARY: Offer,
// Offered Metric, Access Key, Stand-in), against the real database: a key's analyses refuse an offered id however it is written,
// a key's Dashboard read carries no `offered` block with the Beyond-members switch off or on, `visibleMetricIds` never holds an
// offered id, and a Stand-in reads exactly what its own membership allows.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { visibleMetricIds } from "./access";
import type { Actor, KeyActor } from "./actor";
import { listAnalysesWithKey, runAnalysisWithKey } from "./api-analysis";
import { getDashboardWithKey } from "./api-dashboards";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { offeredTiles } from "./offered-dashboards";
import { readOfferedMetrics } from "./offered-metrics";
import { setOfferBeyondMembers } from "./offers";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 94).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const NAME = "Zebra pipeline";

async function setup() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const metric = await src.metric(owner, { name: NAME, unit: "EUR" });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"] | null) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role ?? "outsider"} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    if (role) await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const member = await person("member");
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner }).select("*").single())) as { id: string };
  const mine = actor(member);
  const board = await createDashboard(mine, "Board");
  await placeWidget(mine, board, { type: "metric", id: metric.id });
  const srcOwner: Actor = { personId: owner, workspaceId: src.id, role: "owner" };
  const flip = (on: boolean) => setOfferBeyondMembers(srcOwner, offerRow.id, on);
  return { src, metric, target, person, actor, member, mine, board, flip };
}

describe("a key of a target member", () => {
  it("is refused an offered Metric by every analysis call, however it is named, with the switch off or on", async () => {
    const s = await setup();
    const expires = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const key = (await actorForSecret((await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read", "dashboards:read"], expiresOn: expires })).secret)) as KeyActor;
    for (const on of [false, true]) {
      if (on) await s.flip(true);
      for (const named of [s.metric.slug, s.metric.id as unknown as string, String(s.metric.id)]) {
        await expect(runAnalysisWithKey(key, { method: "forecast", slots: { metric: [named] } }), `run ${String(named)} on=${on}`).rejects.toThrow(/not found/i);
        await expect(listAnalysesWithKey(key, [named]), `list ${String(named)} on=${on}`).rejects.toThrow(/not found/i);
      }
      // The Dashboard read has no offered block at all, and none of the offered words.
      const read = await getDashboardWithKey(key, s.board);
      expect(Object.keys(read)).not.toContain("offered");
      expect(JSON.stringify(read)).not.toContain(NAME);
      expect(JSON.stringify(read)).not.toContain(s.metric.slug);
    }
  });

  it("leaves visibleMetricIds without the offered id before and after the switch", async () => {
    const s = await setup();
    const seen = async () => visibleMetricIds(s.target, s.member, await getMetrics(s.target));
    expect((await seen()).has(s.metric.id)).toBe(false);
    await s.flip(true);
    expect((await seen()).has(s.metric.id)).toBe(false);
    await s.flip(false);
    expect((await seen()).has(s.metric.id)).toBe(false);
  });
});

describe("a Stand-in", () => {
  it("reads offered numbers by its own membership only: as any member when it is one, nothing when it is not, and the person stood in for is unchanged", async () => {
    const s = await setup();
    const standIn = await s.person("member");
    const outsider = await s.person(null);
    const guest = await s.person("guest");
    // One own Metric of the member per Stand-in (a token is one per Metric and submitter).
    const stands = async (id: string) => {
      const own = (await must(db().from("metrics").insert({
        slug: `m-${randomUUID().slice(0, 8)}`, name: "Own", owner_id: s.member, workspace_id: s.target, unit: "", format: "number", decimals: 0, period: "month",
        submission_rule: "overwrite", polarity: "higher", sources: ["web_form"],
      }).select("id").single()))! as { id: number };
      await must(db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: own.id, submitter_id: s.member, stand_in_id: id }));
    };
    const tiles = async (a: Actor) => JSON.stringify(await offeredTiles(a, [s.metric.id], "member"));
    const read = async (a: Actor) => (await readOfferedMetrics(a, [s.metric.id], "member"))[s.metric.id];
    const before = await tiles(s.mine);
    await stands(standIn); await stands(outsider); await stands(guest);
    // The member is unchanged by having Stand-ins.
    expect(await tiles(s.mine)).toBe(before);
    // A Stand-in with a membership reads like any member: the same tile, no more.
    expect(await tiles(s.actor(standIn))).toBe(before);
    expect(JSON.stringify(await read(s.actor(standIn)))).toBe(JSON.stringify(await read(s.mine)));
    // A Stand-in who is no member is nobody for offered numbers, even claiming a role; a Guest who stands in reads none.
    expect(await read(s.actor(outsider))).toBeNull();
    expect(await read({ ...s.actor(outsider), role: "owner" })).toBeNull();
    expect(await read(s.actor(guest, "guest"))).toBeNull();
  });
});
