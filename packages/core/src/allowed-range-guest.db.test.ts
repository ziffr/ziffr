// A Guest is never given the Allowed range (spec 0107, #2583): cut at the loaders, so a Dashboard, a Deck, a Metric page read and a
// form link carry no numbers; a member still gets them. Against the real database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { allSeriesFor, getCanvasData } from "./access";
import { db } from "./db";
import { createDashboard, placeWidget } from "./dashboards";
import { makeDeckFromDashboard } from "./deck-write";
import { readDeck } from "./deck-read";
import { submissionForm } from "./page-data";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const gus = await w.person("guest"); const ben = await w.person("member");
  const m = await w.metric(sara, { name: "Visits" });
  await db().from("metrics").update({ allowed_min: 1, allowed_max: 500 }).eq("id", m.id);
  await w.value(m.id, "2026-01-01", 10);
  await share(w.actor(sara), "metric", m.id, gus, "viewer");
  await share(w.actor(sara), "metric", m.id, ben, "viewer");
  const dashboard = await createDashboard(w.actor(sara), "Board");
  await placeWidget(w.actor(sara), dashboard, { type: "metric", id: m.id });
  const deck = await makeDeckFromDashboard(w.actor(sara), dashboard);
  await share(w.actor(sara), "deck", deck, gus, "viewer");
  await share(w.actor(sara), "deck", deck, ben, "viewer");
  return { w, sara, gus, ben, m, deck };
}
const range = (x: { allowed_min?: number | null; allowed_max?: number | null } | undefined) => [x?.allowed_min ?? null, x?.allowed_max ?? null];

describe("the Allowed range for a Guest", () => {
  it("is null in the canvas data, the Metric page read and a deck read, while a member gets the numbers", async () => {
    const { w, gus, ben, sara, m, deck } = await setup();
    const g = w.actor(gus, "guest"), mem = w.actor(ben, "member");
    expect(range((await getCanvasData(w.id, gus)).metrics.find((x) => x.id === m.id))).toEqual([null, null]);
    expect(range((await allSeriesFor(g)).metrics.find((x) => x.id === m.id))).toEqual([null, null]);
    expect(range((await readDeck(g, deck)).data.metrics.find((x) => x.id === m.id))).toEqual([null, null]);
    expect(JSON.stringify(await readDeck(g, deck))).not.toContain("allowed_max\":500");
    expect(range((await getCanvasData(w.id, ben)).metrics.find((x) => x.id === m.id))).toEqual([1, 500]);
    expect(range((await allSeriesFor(mem)).metrics.find((x) => x.id === m.id))).toEqual([1, 500]);
    expect(range((await readDeck(mem, deck)).data.metrics.find((x) => x.id === m.id))).toEqual([1, 500]);
    expect(range((await getCanvasData(w.id, sara)).metrics.find((x) => x.id === m.id))).toEqual([1, 500]);
  });

  it("is not on the form of a link holder", async () => {
    const { w, ben, sara, m } = await setup();
    const code = await w.token(m.id, ben);
    const form = await submissionForm(code);
    expect(range(form?.metric)).toEqual([null, null]);
    void sara;
  });
});
