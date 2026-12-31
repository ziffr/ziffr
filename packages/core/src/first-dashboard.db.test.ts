// The first Dashboard of First Steps against the real database (spec 0151; GLOSSARY: First Steps, Dashboard): it shows
// only the person's own numbers, in the way they picked, and is refused to those who may not create.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { recordingOffer } from "./record-own-value";
import { addEarlierValues, createFirstDashboard, firstDashboardMetrics } from "./first-dashboard";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
async function ws() { const w = await workspace("Nord Co"); cleanups.push(w.cleanup); return w; }

describe("the first Dashboard", () => {
  it("holds the person's own numbers as Widgets of the picked type, and no one else's", async () => {
    const w = await ws();
    const sara = await w.person("owner");
    const ben = await w.person("member");
    const mine = await w.metric(ben, { name: "Calls" });
    await w.metric(sara, { name: "Revenue" });
    const actor = w.actor(ben, "member");
    expect(await firstDashboardMetrics(actor)).toEqual([mine.id]);
    const id = await createFirstDashboard(actor, "line");
    const { data } = await db().from("widgets").select("template, metric_ids").eq("dashboard_id", id);
    expect(data).toMatchObject([{ template: "line", metric_ids: [mine.id] }]);
  });

  it("refuses a Guest, an unknown way of showing, and a person without a number", async () => {
    const w = await ws();
    await expect(createFirstDashboard(w.actor(await w.person("guest"), "guest"), "line")).rejects.toBeInstanceOf(Forbidden);
    const actor = w.actor(await w.person("member"), "member");
    await expect(createFirstDashboard(actor, "pie")).rejects.toBeInstanceOf(Forbidden);
    await expect(createFirstDashboard(actor, "line")).rejects.toThrow("Add a number first.");
  });
});

describe("earlier values", () => {
  it("are recorded for a Metric one submits, past periods only, and by nobody else", async () => {
    const w = await ws();
    const ben = await w.person("member");
    const mine = await w.metric(ben, { name: "Calls" });
    await w.token(mine.id, ben);
    const actor = w.actor(ben, "member");
    const offer = (await recordingOffer(actor, mine.id))!;
    const past = offer.periods.filter((p) => p.start < offer.current).slice(0, 3).map((p) => p.start);
    await expect(addEarlierValues({ ...actor, workspaceId: DEMO_WORKSPACE_ID }, mine.id, [{ period: past[0], value: "1" }])).rejects.toBeInstanceOf(Forbidden);
    const result = await addEarlierValues(actor, mine.id, past.map((period, i) => ({ period, value: String(10 + i) })));
    expect(result).toEqual({ recorded: 3, refused: [] });
    expect((await recordingOffer(actor, mine.id))!.periods.filter((p) => p.has !== null)).toHaveLength(3);
    await expect(addEarlierValues(actor, mine.id, [{ period: offer.current, value: "1" }])).rejects.toBeInstanceOf(Refused);
    await expect(addEarlierValues(actor, mine.id, [{ period: past[0], value: " " }])).rejects.toBeInstanceOf(Refused);
    await expect(addEarlierValues(w.actor(await w.person("owner"), "owner"), mine.id, [{ period: past[0], value: "1" }])).rejects.toBeInstanceOf(Forbidden);
  });
});
