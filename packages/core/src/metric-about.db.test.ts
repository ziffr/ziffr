// The words behind the ⓘ of a Metric being picked, against the real database (GLOSSARY: Metric, Owner, Submitter,
// Feed, Derived Metric, Guest): a person is told only the names and the Metrics they may see.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createDerivedMetric } from "./derived-metrics";
import { createFeed } from "./feeds";
import { metricAbout } from "./metric-about";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const share = (w: { id: string }, metricId: number, person: string) => db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metricId, user_id: person, role: "viewer" });

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const a = await w.metric(sara, { name: "Alder ARR" });
  const b = await w.metric(sara, { name: "Birch ARR" });
  const made = await createDerivedMetric(w.actor(sara), { name: "Portfolio ARR", formula: `{${a.slug}} + {${b.slug}}`, period: "month" } as never);
  const { data } = await db().from("metrics").select("id").eq("workspace_id", w.id).eq("slug", made.slug).single();
  return { w, sara, ben, a, b, sum: Number(data!.id) };
}

describe("metricAbout", () => {
  it("writes out a calculation for someone who sees every Metric it reads", async () => {
    const { w, sara, sum } = await setup();
    expect(await metricAbout(w.actor(sara), sum)).toEqual({ owner: "you", from: "Calculated from other Metrics: Alder ARR + Birch ARR." });
  });

  it("names none of the inputs when one of them is not shared, and nothing of a Metric not shared", async () => {
    const { w, ben, a, b, sum } = await setup();
    await share(w, sum, ben);
    await share(w, a.id, ben);
    const about = await metricAbout(w.actor(ben, "member"), sum);
    expect(about?.from).toBe("Calculated from other Metrics.");
    expect(about?.owner).toEqual(expect.stringContaining("owner"));
    expect(await metricAbout(w.actor(ben, "member"), b.id)).toBeNull();
    expect(await metricAbout(w.actor(ben, "member"), "1")).toBeNull();
  });

  it("says who is asked and which Feed sends, and tells a Guest no one else's name", async () => {
    const { w, sara, ben, a } = await setup();
    expect((await metricAbout(w.actor(sara), a.id))?.from).toBe("Nobody is asked for it and no system sends it.");
    await db().from("tokens").insert({ code: `tk-about-${a.id}`, metric_id: a.id, submitter_id: ben, workspace_id: w.id });
    const feed = await createFeed(w.actor(sara), "Billing system");
    const { error } = await db().from("tokens").insert({ code: `tk-feed-${a.id}`, metric_id: a.id, submitter_id: feed.id, workspace_id: w.id });
    expect(error).toBeNull();
    expect((await metricAbout(w.actor(sara), a.id))?.from).toMatch(/^Asked of .*member.*\. Sent by a system: Billing system\.$/);
    const gus = await w.person("guest");
    await share(w, a.id, gus);
    expect(await metricAbout(w.actor(gus, "guest"), a.id)).toEqual({ owner: null, from: "Sent in by a person or a system." });
  });
});
