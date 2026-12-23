// What the Scheduled Export screens read before saving (spec 0132, ticket #3520): only Metrics every Member sees are named or
// counted, only for Owners and Admins.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { estimateExport, exportChoices, exportScreenRules } from "./export-choices";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
}, 120_000);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const shared = await w.metric(owner);
  const hidden = await w.metric(owner);
  const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: shared.id, group_id: group.id, role: "viewer" }));
  return { w, a: w.actor(owner), shared, hidden };
}

describe("choosing what a Scheduled Export writes", () => {
  it("names only the Metrics every Member sees and counts the others without a name", async () => {
    const { a, shared, hidden } = await setup();
    expect((await exportChoices(a)).metrics.map((m) => m.id)).toEqual([shared.id]);
    const e = await estimateExport(a, { metricIds: [shared.id, hidden.id, "1", -2], tagIds: "no", format: "csv" });
    expect(e).toMatchObject({ metrics: 1, leftOut: 1, rows: 0, tooMuch: false });
    expect(e.bytes).toBeGreaterThan(0);
    expect(await exportScreenRules(a)).toEqual({ push: true, why: null });
  });

  it("refuses Members", async () => {
    const { w } = await setup();
    const member = w.actor(await w.person("member"), "member");
    for (const read of [exportChoices(member), estimateExport(member, {}), exportScreenRules(member)]) await expect(read).rejects.toThrow(Forbidden);
  });
});
