// An Allowed range stored on a Metric against the real database (GLOSSARY: Allowed range; spec 0107, ticket 2): who may set
// it (the Metric Owner only), what is refused, how it is sealed, and that a Version carries it.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { setAllowedRange } from "./allowed-range-set";
import { actorForKey, createAccessKey } from "./access-keys";
import { db } from "./db";
import { createDerivedMetric } from "./derived-metrics";
import { saveSeriesRows, updateMetricDetails } from "./metrics";
import { share } from "./sharing";
import { auditRowsOf, opened, workspace } from "./test/db-fixtures";
import { isSealed } from "./workspace-keys";
import { listVersions, restoreVersion } from "./version-history";
const noEffects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const gus = await w.person("guest");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  const row = async () => (await db().from("metrics").select("allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed, target_min").eq("id", m.id).single()).data!;
  return { w, sara, ed, gus, m, row };
}

describe("setting an allowed range", () => {
  it("the Metric Owner sets and clears it; it is stored sealed and read back as numbers", async () => {
    const { w, sara, m, row } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 0, max: 100 });
    const stored = await row();
    // A Workspace that seals keeps the number sealed in the text column and none plain; one that does not keeps it plain. Never both.
    for (const [plain, sealed] of [[stored.allowed_min, stored.allowed_min_sealed], [stored.allowed_max, stored.allowed_max_sealed]] as const) expect((plain === null ? 0 : 1) + (sealed === null ? 0 : 1)).toBe(1);
    if (stored.allowed_min_sealed !== null) expect(isSealed(stored.allowed_min_sealed) && isSealed(stored.allowed_max_sealed as string)).toBe(true);
    const read = (await opened("metrics", w.id, [(await db().from("metrics").select("*").eq("id", m.id).single()).data!]))[0];
    expect([read.allowed_min, read.allowed_max]).toEqual([0, 100]);
    await setAllowedRange(w.actor(sara), m.id, { max: null });
    const after = (await opened("metrics", w.id, [(await db().from("metrics").select("*").eq("id", m.id).single()).data!]))[0];
    expect([after.allowed_min, after.allowed_max]).toEqual([0, null]);
    await setAllowedRange(w.actor(sara), m.id, { min: null, max: null });
    expect(await row()).toMatchObject({ allowed_min: null, allowed_max: null, allowed_min_sealed: null, allowed_max_sealed: null });
  });

  it("writes an Audit Log line and a Version for a change, and none for the same range sent back", async () => {
    const { w, sara, m } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    const lines = await auditRowsOf(w.id, "metric.allowed_range_changed");
    expect(lines).toHaveLength(1);
    expect(lines[0].details).toMatchObject({ from_lowest: null, from_highest: null, to_lowest: 1, to_highest: 5 });
    const { versions } = await listVersions(w.actor(sara), "metric", m.id);
    expect(versions.map((v) => v.message)).toContain("Changed its allowed range");
  });

  it("only the Metric Owner: an Editor, a Guest, a key and a member who does not see it are refused", async () => {
    const { w, sara, ed, gus, m, row } = await setup();
    await expect(setAllowedRange(w.actor(ed), m.id, { min: 0 })).rejects.toBeInstanceOf(Forbidden);
    await expect(updateMetricDetails(w.actor(ed), m.id, { allowedMax: 9 })).rejects.toBeInstanceOf(Forbidden);
    await expect(setAllowedRange(w.actor(gus), m.id, { min: 0 })).rejects.toBeInstanceOf(Forbidden);
    const key = await createAccessKey(w.actor(sara), { name: "k", scopes: ["metrics:edit"], expiresOn: new Date(Date.now() + 86400000 * 9).toISOString().slice(0, 10) });
    const viaKey = await actorForKey(key.secret);
    await expect(setAllowedRange(viaKey as never, m.id, { min: 0 })).rejects.toBeInstanceOf(Forbidden);
    expect(await row()).toMatchObject({ allowed_min: null, allowed_max: null, allowed_min_sealed: null, allowed_max_sealed: null });
  });

  it("an Editor still saves the description with the range sent back as it is", async () => {
    const { w, sara, ed, m } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 0, max: 100 });
    await updateMetricDetails(w.actor(ed), m.id, { description: "How happy", allowedMin: 0, allowedMax: 100 });
    expect((await db().from("metrics").select("description").eq("id", m.id).single()).data).toBeTruthy();
  });

  it("refuses ends that are not numbers, too big, or in the wrong order, and a Derived Metric", async () => {
    const { w, sara, m, row } = await setup();
    for (const bad of [{ min: NaN }, { max: Infinity }, { min: "x" as never }, { max: 1e16 }, { min: 5, max: 4 }]) {
      await expect(setAllowedRange(w.actor(sara), m.id, bad), JSON.stringify(bad)).rejects.toBeInstanceOf(Refused);
    }
    await expect(setAllowedRange(w.actor(sara), m.id, { min: 5 })).resolves.toBeUndefined();
    await expect(setAllowedRange(w.actor(sara), m.id, { max: 4 })).rejects.toBeInstanceOf(Refused);
    const kept = await row();
    expect([kept.allowed_min ?? kept.allowed_min_sealed, kept.allowed_max ?? kept.allowed_max_sealed]).toEqual([expect.anything(), null]);
    const other = await w.metric(sara, { name: "Other", period: "month" });
    const derived = await createDerivedMetric(w.actor(sara), { name: "Sum", formula: `{${m.slug}} + {${other.slug}}` }, noEffects);
    await expect(setAllowedRange(w.actor(sara), derived.id, { min: 0 })).rejects.toBeInstanceOf(Refused);
    const refusal = await db().from("metrics").update({ allowed_min: 1 }).eq("id", derived.id);
    expect(refusal.error).not.toBeNull();
  });

  it("refuses a range a Target Range or a Target Series value lies outside, and a Target outside the range", async () => {
    const { w, sara, m } = await setup();
    const owner = w.actor(sara);
    await updateMetricDetails(owner, m.id, { targetMin: 20, targetMax: 80 });
    await expect(setAllowedRange(owner, m.id, { min: 30, max: 100 })).rejects.toBeInstanceOf(Refused);
    await setAllowedRange(owner, m.id, { min: 0, max: 100 });
    await expect(updateMetricDetails(owner, m.id, { targetMax: 120 })).rejects.toBeInstanceOf(Refused);
    await expect(updateMetricDetails(owner, m.id, { targetMin: -1 })).rejects.toBeInstanceOf(Refused);
    await updateMetricDetails(owner, m.id, { targetMin: 0, targetMax: 100 });
    await saveSeriesRows(owner, m.id, "target", [{ period: "2026-01-01", value: 50 }], "");
    await expect(saveSeriesRows(owner, m.id, "target", [{ period: "2026-02-01", value: 101 }], "")).rejects.toBeInstanceOf(Refused);
    await expect(saveSeriesRows(owner, m.id, "projection", [{ period: "2099-02-01", value: 500 }], "")).resolves.toBeDefined();
    await updateMetricDetails(owner, m.id, { targetMin: null, targetMax: null });
    await expect(setAllowedRange(owner, m.id, { min: 60, max: 100 })).rejects.toBeInstanceOf(Refused);
    await setAllowedRange(owner, m.id, { min: 0, max: 100 });
  });

  it("a Version carries the range, and the owner's restore brings it back (an Editor cannot restore at all)", async () => {
    const { w, sara, ed, m } = await setup();
    const owner = w.actor(sara);
    await setAllowedRange(owner, m.id, { min: 0, max: 100 });
    const withRange = (await listVersions(owner, "metric", m.id)).versions[0];
    await setAllowedRange(owner, m.id, { min: 10, max: 90 });
    await expect(restoreVersion(w.actor(ed), withRange.id)).rejects.toBeInstanceOf(Forbidden);
    const read = async () => (await opened("metrics", w.id, [(await db().from("metrics").select("*").eq("id", m.id).single()).data!]))[0];
    expect([(await read()).allowed_min, (await read()).allowed_max]).toEqual([10, 90]);
    await restoreVersion(owner, withRange.id);
    expect([(await read()).allowed_min, (await read()).allowed_max]).toEqual([0, 100]);
  });
});
