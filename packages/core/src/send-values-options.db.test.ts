// The Metrics offered on Feed’s "Send values": only what takes values from a program, and nothing for a Member or a
// Guest (spec 0043, ticket 8).
import { afterEach, describe, expect, it } from "vitest";
import { feedSendableMetrics } from "./send-values-options";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("feedSendableMetrics", () => {
  it("offers an Owner the visible Metrics that take values from the API, not Derived, Archived or API-less ones", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const plain = await w.metric(sara, { name: "Plain" });
    await w.metric(sara, { name: "Computed", formula: `{${plain.slug}} * 2` });
    const old = await w.metric(sara, { name: "Old" });
    await import("./db").then(({ db }) => db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", old.id));
    await w.metric(sara, { name: "Form only", sources: ["web_form"] });
    const got = await feedSendableMetrics(w.actor(sara));
    expect(got).toEqual([expect.objectContaining({ slug: plain.slug, name: "Plain" })]);
  });

  it("never offers an Admin a Metric nobody shared with them", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const ada = await w.person("admin");
    const hidden = await w.metric(sara, { name: "Salaries" }); // Sara's, shared with nobody
    const got = await feedSendableMetrics(w.actor(ada, "admin"));
    expect(JSON.stringify(got)).not.toMatch(new RegExp(`${hidden.slug}|Salaries`));
  });

  it("offers a Member and a Guest nothing, also for Metrics they submit to", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ben = await w.person("member");
    const gus = await w.person("guest");
    const mine = await w.metric(ben, { name: "Ben's visits" });
    await w.token(mine.id, ben);
    await w.token(mine.id, gus);
    expect(await feedSendableMetrics(w.actor(ben, "member"))).toEqual([]);
    expect(await feedSendableMetrics(w.actor(gus, "guest"))).toEqual([]);
  });
});
