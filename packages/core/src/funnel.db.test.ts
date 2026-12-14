// The Funnel widget against the real database (GLOSSARY: Funnel; spec 0117): the ordered list is checked on the server, and a step
// whose Metric the viewer may not see is not in what the core hands them: no name, no value.
import { afterEach, describe, expect, it } from "vitest";
import { getCanvasData } from "./access";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

describe("a Funnel's list of Metrics", () => {
  it("is refused when too short, too long, with a Metric twice, or with a Metric the person does not see", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const ms = [await w.metric(sara), await w.metric(sara), await w.metric(sara), await w.metric(sara), await w.metric(sara), await w.metric(sara), await w.metric(sara), await w.metric(sara), await w.metric(sara)];
    const dash = await createDashboard(w.actor(sara), "Funnels");
    const place = (ids: number[]) => placeWidget(w.actor(sara), dash, { type: "spec", template: "funnel", metricIds: ids });
    await expect(place([ms[0].id])).rejects.toThrow();
    await expect(place(ms.map((m) => m.id))).rejects.toThrow();
    await expect(place([ms[0].id, ms[0].id])).rejects.toThrow();
    const id = await place([ms[0].id, ms[1].id, ms[2].id]);
    // Changing the list later goes through the same check.
    await expect(updateWidget(w.actor(sara), id, { metricIds: [ms[0].id] })).rejects.toThrow();
    // Ben sees no Metric of the owner: he cannot make a funnel of them either.
    await w.share(ms[0].id, ben);
    await expect(placeWidget(w.actor(ben, "member"), dash, { type: "spec", template: "funnel", metricIds: [ms[0].id, ms[1].id] })).rejects.toThrow();
  });
});

describe("what a viewer is given for a Funnel's steps", () => {
  it("leaves out a step Metric the viewer may not see, for a person with a Share, a Guest and the owner", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest");
    const [a, b, c] = [await w.metric(sara), await w.metric(sara), await w.metric(sara)];
    for (const m of [a, b, c]) await w.value(m.id, "2026-06-01", 100);
    await w.share(a.id, ben); await w.share(c.id, ben);
    const ids = (d: Awaited<ReturnType<typeof getCanvasData>>) => d.metrics.map((m) => m.id).sort();
    // The owner sees every step; Ben everything but step 2, and with it no name, series or id of it.
    expect(ids(await getCanvasData(w.id, sara))).toEqual([a.id, b.id, c.id].sort());
    const bens = await getCanvasData(w.id, ben);
    expect(ids(bens)).toEqual([a.id, c.id].sort());
    expect(JSON.stringify(bens)).not.toContain(b.slug);
    expect(Object.keys(bens.series)).not.toContain(b.slug);
    // A Guest with no Share gets no step at all.
    const guest = await getCanvasData(w.id, gus);
    expect(guest.metrics).toEqual([]);
    expect(Object.keys(guest.series)).toEqual([]);
  });
});
