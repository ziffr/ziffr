// Who may connect a Metric to its numbers (spec 0150), against the real database: its Submitters and those who may edit
// it, nobody else, and nothing at all for a Rating or an Archived Metric.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { metricConnection } from "./metric-connect";
import { createMetric } from "./metrics";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("metricConnection", () => {
  it("answers the owner and a Submitter, and not a Member who is neither", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ben = await w.person("member"); const sue = await w.person("member"); const cleo = await w.person("member");
    const made = await createMetric(w.actor(ben, "member"), { name: "Pipeline", submitters: [sue], sources: ["web_form"], connectWay: "spreadsheet" });
    if (!made || !("id" in made)) throw new Error("not made");
    const owner = await metricConnection(w.actor(ben, "member"), made.id);
    expect(owner).toMatchObject({ connectWay: "spreadsheet", arrived: false, maySetFeeds: true, mayMakeFeeds: false, file: null });
    const submitter = await metricConnection(w.actor(sue, "member"), made.id);
    expect(submitter).toMatchObject({ maySetFeeds: false, choices: [] });
    expect(submitter?.file?.id).toBe(made.id);
    expect(await metricConnection(w.actor(cleo, "member"), made.id)).toBeNull();
    expect(await metricConnection({ ...w.actor(ben, "member"), viaKey: true }, made.id)).toBeNull();
  });

  it("offers no new Feed in a Practice Workspace, not even to its Owner", async () => {
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    const ben = await w.person("owner", { id: w.practiceFor! });
    const made = await createMetric(w.actor(ben, "owner"), { name: "Leads", submitters: [ben], sources: ["web_form"], connectWay: "system" });
    if (!made || !("id" in made)) throw new Error("not made");
    expect(await metricConnection(w.actor(ben, "owner"), made.id)).toMatchObject({ mayMakeFeeds: false, maySetFeeds: false, noFeeds: true, choices: [] });
  });

  it("stores only the two ways, and answers nothing for an Archived Metric or an unknown id", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ben = await w.person("owner");
    const made = await createMetric(w.actor(ben, "owner"), { name: "Leads", connectWay: "'; drop" });
    if (!made || !("id" in made)) throw new Error("not made");
    expect(await metricConnection(w.actor(ben, "owner"), made.id)).toMatchObject({ connectWay: null, mayMakeFeeds: true });
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", made.id);
    expect(await metricConnection(w.actor(ben, "owner"), made.id)).toBeNull();
    expect(await metricConnection(w.actor(ben, "owner"), 0)).toBeNull();
  });
});
