// Reads shared by one screen (GLOSSARY: Value Note, Widget, Actor): what is read once for many Metrics is still decided per
// person, and two people asking in one process get their own answers (AGENTS.md rule 3).
import { afterEach, describe, expect, it, vi } from "vitest";
import { chartNotes } from "./chart-notes";
import { createMetric } from "./metrics";
import { getCanvasData } from "./access";
import { workspace } from "./test/db-fixtures";
import { writeValueNote } from "./value-notes";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.restoreAllMocks(); });
const PERIOD = "2026-11-02";

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const owner = w.actor(sara);
  const made = [];
  const names = ["Delivery", "Secret reorganisation", "Morale"];
  for (const name of names) made.push(await createMetric(owner, { name, kind: "number", period: "week" }));
  for (const m of made) await w.value(m.id, PERIOD, 4, sara);
  await w.share(made[0]!.id, ben);
  for (const [i, m] of made.slice(0, 2).entries()) await writeValueNote(owner, { metricId: m.id, period: PERIOD, words: `About ${names[i]}.` });
  return { owner, ben: w.actor(ben, "member"), made, asks: made.map((m) => ({ metricId: m.id, periods: [PERIOD] })) };
}

describe("reads shared by one screen", () => {
  it("gives each of two people their own chart notes and Metrics, asked together", async () => {
    const t = await setup();
    const [mine, theirs, myData, theirData] = await Promise.all([chartNotes(t.owner, t.asks), chartNotes(t.ben, t.asks), getCanvasData(t.owner.workspaceId, t.owner.personId), getCanvasData(t.ben.workspaceId, t.ben.personId)]);
    expect(Object.keys(mine).map(Number).sort()).toEqual([t.made[0]!.id, t.made[1]!.id].sort());
    expect(Object.keys(theirs).map(Number)).toEqual([t.made[0]!.id]);
    expect(JSON.stringify(theirs)).not.toContain("Secret");
    expect(myData.metrics.map((m) => m.name)).toContain("Secret reorganisation");
    expect(theirData.metrics.map((m) => m.name)).toEqual(["Delivery"]);
  });

  it("asks the database once for the notes of many Metrics that have none", async () => {
    const t = await setup();
    const real = globalThis.fetch;
    const calls = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => real(input, init));
    expect(await chartNotes(t.owner, [{ metricId: t.made[2]!.id, periods: [PERIOD] }, { metricId: t.made[2]!.id + 1000000, periods: [PERIOD] }])).toEqual({});
    expect(calls).toHaveBeenCalledTimes(1);
  });
});
