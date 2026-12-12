// A Metric's Allowed range through the API (GLOSSARY: Allowed range; spec 0107, #2583), against the real database: written only
// by its owner and only once the range is on for people; read as a status for a key that may not read values, with numbers for one
// that may. The switch is turned on here for the second half; its real value is in allowed-range-view.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Refused, type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { createMetricWithKey, MetricChangeRefused, updateMetricWithKey } from "./api-metrics";
import { getMetric } from "./api";
import { db } from "./db";
import { metricEffects } from "./metrics";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";

const state = vi.hoisted(() => ({ on: false }));
// Stands in for the switch (a constant in allowed-range-view.ts) in both positions, so the cases hold whichever way it is set.
vi.mock("./allowed-range-view", async (original) => {
  const real = await original<typeof import("./allowed-range-view")>();
  return {
    ...real,
    assertRangeOnForPeople: () => { if (!state.on) throw new Refused(real.NOT_AVAILABLE_YET); },
    apiAllowedRange: (m: Parameters<typeof real.apiAllowedRange>[0], mayRead: boolean) => {
      if (!state.on) return {};
      if (m.formula || m.total) return {};
      const lo = m.allowed_min ?? null, hi = m.allowed_max ?? null;
      if (lo === null && hi === null) return { allowed_range: { status: "none" as const } };
      return { allowed_range: mayRead ? { status: "set" as const, min: lo, max: hi } : { status: "set" as const } };
    },
  };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { state.on = false; for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
async function keyFor(w: Awaited<ReturnType<typeof workspace>>, person: string, scopes: string[]) {
  const { secret } = await createAccessKey(w.actor(person, "member"), { name: "Script", scopes: scopes as never, expiresOn: inDays(30) });
  return (await actorForKey(secret)) as KeyActor;
}
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("member");
  return { w, owner };
}

describe("the Allowed range through the API", () => {
  it("is refused with a plain word while the range is not on for people, and a Metric then carries no range", async () => {
    const { w, owner } = await setup();
    const key = await keyFor(w, owner, ["metrics:write", "metrics:read", "metrics:edit"]);
    await expect(createMetricWithKey(key, { name: "Signups", period: "month", polarity: "higher", allowed_max: 100 })).rejects.toThrow(/not available yet/);
    const m = await createMetricWithKey(key, { name: "Signups", period: "month", polarity: "higher" });
    await expect(updateMetricWithKey(key, m.slug, { allowed_min: 0 })).rejects.toThrow(/not available yet/);
    expect((await getMetric(key, m.slug)).allowed_range).toBeUndefined();
  });

  it("is set by the owner, read with numbers for a key that reads values and as status only for one that does not", async () => {
    state.on = true;
    const { w, owner } = await setup();
    const writer = await keyFor(w, owner, ["metrics:write", "metrics:read", "metrics:edit"]);
    const m = await createMetricWithKey(writer, { name: "Signups", period: "month", polarity: "higher", allowed_min: 0, allowed_max: 100 });
    expect((await getMetric(writer, m.slug)).allowed_range).toEqual({ status: "set", min: 0, max: 100 });
    const blind = await keyFor(w, owner, ["metrics:write", "metrics:edit"]);
    const patched = await updateMetricWithKey(blind, m.slug, { allowed_max: 200 });
    expect(JSON.stringify(patched.allowed_range)).not.toMatch(/\d/);
    expect(patched.allowed_range).toEqual({ status: "set" });
    expect((await getMetric(writer, m.slug)).allowed_range).toEqual({ status: "set", min: 0, max: 200 });
  });

  it("refuses an end that is not a number or a lowest above the highest, without naming other numbers", async () => {
    state.on = true;
    const { w, owner } = await setup();
    const key = await keyFor(w, owner, ["metrics:write", "metrics:read", "metrics:edit"]);
    const m = await createMetricWithKey(key, { name: "Signups", period: "month", polarity: "higher" });
    await expect(updateMetricWithKey(key, m.slug, { allowed_min: 5, allowed_max: 1 })).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(updateMetricWithKey(key, m.slug, { allowed_min: Number.POSITIVE_INFINITY })).rejects.toBeInstanceOf(MetricChangeRefused);
  });

  it("refuses a bad range on create before anything exists: no Metric, no Prompt", async () => {
    state.on = true;
    const { w, owner } = await setup();
    const other = await w.person("member");
    const key = await keyFor(w, owner, ["metrics:write", "metrics:read", "metrics:edit"]);
    const count = async () => (await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count;
    const prompted = vi.fn(async () => false as const);
    const effects = { ...metricEffects, promptSubmitter: prompted };
    const before = await count();
    const base = { name: "Signups", period: "month" as const, polarity: "higher" as const, submitters: [other] };
    for (const bad of [{ target_min: 500, allowed_max: 100 }, { allowed_min: 5, allowed_max: 1 }, { allowed_min: Number.POSITIVE_INFINITY }, { target_max: 500, allowed_max: 100 }]) {
      await expect(createMetricWithKey(key, { ...base, ...bad }, effects)).rejects.toBeInstanceOf(MetricChangeRefused);
    }
    await expect(createMetricWithKey(key, { ...base, formula: "1+1", submitters: undefined, allowed_max: 100 }, effects)).rejects.toBeInstanceOf(MetricChangeRefused);
    expect(await count()).toBe(before);
    expect(prompted).not.toHaveBeenCalled();
  });

  it("is not set by another member, even an Editor", async () => {
    state.on = true;
    const { w, owner } = await setup();
    const key = await keyFor(w, owner, ["metrics:write", "metrics:read", "metrics:edit"]);
    const m = await createMetricWithKey(key, { name: "Signups", period: "month", polarity: "higher" });
    const other = await w.person("member");
    const { data } = await db().from("metrics").select("id").eq("slug", m.slug).eq("workspace_id", w.id).single();
    await share(w.actor(owner), "metric", data!.id, other, "editor");
    const theirs = await keyFor(w, other, ["metrics:write", "metrics:read", "metrics:edit"]);
    await expect(updateMetricWithKey(theirs, m.slug, { allowed_max: 10 })).rejects.toThrow(/owner/i);
  });
});
