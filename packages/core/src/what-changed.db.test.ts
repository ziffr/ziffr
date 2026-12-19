// What changed for a person, against the database (spec 0126; GLOSSARY: What changed (Metrics)): a Metric the person may not see leaves no name, no count and no gap;
// a Metric without history is not ranked; a move a Heads-up already told is not shown again; the carriers never take an "all I may see" widget.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { whatChanged } from "./what-changed";
import { readsAllSeen } from "./what-changed-rank";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const NOW = new Date("2026-12-19T09:00:00Z");
const SINCE = { changeWindow: "since", changeSince: "2026-11-01" };
const month = (k: number) => new Date(Date.UTC(2026, k, 1)).toISOString().slice(0, 10);
const calm = [10, 11, 10, 12, 11, 10, 11, 12, 10, 11];

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const make = async (name: string, polarity: string, values: number[]) => {
    const m = await w.metric(sara, { name, polarity });
    for (const [k, v] of values.entries()) await w.value(m.id, month(k), v);
    return m;
  };
  const seen = await make("Sign-ups", "higher", [...calm, 30]);
  const costs = await make("Costs", "lower", [...calm, 30]);
  const secret = await make("Secret churn", "higher", [...calm, 90]);
  const young = await make("Brand new", "higher", []);
  await w.value(young.id, month(8), 5); await w.value(young.id, month(9), 6); await w.value(young.id, month(10), 40);
  await w.share(seen.id, ben);
  await w.share(costs.id, ben);
  await w.share(young.id, ben);
  return { w, owner: w.actor(sara), ben: w.actor(ben, "member"), seen, costs, secret, young, sara, benId: ben };
}

describe("whatChanged", () => {
  it("shows a person only what they may see: no name, no count, no gap", async () => {
    const t = await setup();
    const mine = await whatChanged(t.ben, { metricSource: "all", ...SINCE }, NOW);
    expect(mine.rows.map((r) => r.name).sort()).toEqual(["Costs", "Sign-ups"]);
    expect(JSON.stringify(mine)).not.toContain("Secret");
    expect(mine).toEqual(await whatChanged(t.ben, { metricIds: [t.seen.id, t.costs.id, t.secret.id], ...SINCE }, NOW).then((r) => ({ ...r, young: mine.young })));
    expect((await whatChanged(t.owner, { metricSource: "all", ...SINCE }, NOW)).rows).toHaveLength(3);
  });
  it("does not rank a Metric without enough history and counts it apart", async () => {
    const t = await setup();
    const facts = await whatChanged(t.ben, { metricSource: "all", ...SINCE }, NOW);
    expect(facts.rows.map((r) => r.name)).not.toContain("Brand new");
    expect(facts.young).toBe(1);
  });
  it("reads Polarity both ways", async () => {
    const t = await setup();
    const facts = await whatChanged(t.ben, { metricSource: "all", ...SINCE }, NOW);
    expect(facts.rows.find((r) => r.name === "Sign-ups")?.tone).toBe("good");
    expect(facts.rows.find((r) => r.name === "Costs")?.tone).toBe("bad");
  });
  it("does not repeat a move a Heads-up already told this person", async () => {
    const t = await setup();
    await db().from("heads_up_told").insert({ workspace_id: t.w.id, person_id: t.benId, key: `unusual-for-season:${t.seen.id}` });
    const facts = await whatChanged(t.ben, { metricSource: "all", ...SINCE }, NOW);
    expect(facts.rows.map((r) => r.name)).toEqual(["Costs"]);
    expect(facts.told).toBe(1);
  });
  it("does not answer from a kept result once a Share is removed", async () => {
    const t = await setup();
    const first = await whatChanged(t.ben, { metricSource: "all", ...SINCE }, NOW);
    expect(first.rows.map((r) => r.name)).toContain("Costs");
    await t.w.unshare(t.costs.id, t.benId);
    const again = await whatChanged(t.ben, { metricSource: "all", ...SINCE }, NOW);
    expect(JSON.stringify(again)).not.toContain("Costs");
  });
  it("asks a few windows in a row, ignores a since day that is not real, and still answers", async () => {
    const t = await setup();
    for (const day of ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"]) {
      const facts = await whatChanged(t.ben, { metricSource: "all", changeWindow: "since", changeSince: day }, NOW);
      expect(facts.busy).not.toBe(true);
    }
    const week = await whatChanged(t.ben, { metricSource: "all", changeWindow: "week" }, NOW);
    expect(week.busy).not.toBe(true);
    for (const bad of ["2026-02-31", "1999-12-31", "2027-01-01", "x"]) {
      expect(await whatChanged(t.ben, { metricSource: "all", changeWindow: "since", changeSince: bad }, NOW)).toEqual(week);
    }
  });
  it("refuses ids that are not whole numbers or too many", async () => {
    const t = await setup();
    await expect(whatChanged(t.ben, { metricIds: ["1; drop"] }, NOW)).rejects.toBeInstanceOf(Forbidden);
    await expect(whatChanged(t.ben, { metricIds: Array.from({ length: 61 }, (_, i) => i + 1) }, NOW)).rejects.toBeInstanceOf(Forbidden);
  });
  it("is never carried by a Snapshot or View Link when it reads all", () => {
    expect(readsAllSeen("what-changed", { metricSource: "all" })).toBe(true);
    expect(readsAllSeen("what-changed", {})).toBe(false);
    expect(readsAllSeen("goals-changes", { metricSource: "all" })).toBe(false);
  });
});
