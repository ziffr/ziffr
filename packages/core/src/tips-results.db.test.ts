// What came of the Tips against the database (GLOSSARY: Tip, Installation Admin; spec 0091): counts of people sent each Tip
// and of those who have done it, for Installation Admins only, and never a name or an id.
import { afterAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { installationAdmin, workspace } from "./test/db-fixtures";
import { TIPS_RESULTS_SAMPLE, tipsResults } from "./tips-results";

const made: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const undo of made.reverse()) await undo(); });

describe("the Tips figures", () => {
  it("count who was sent a Tip and who has done it, and name nobody", async () => {
    const admin = await installationAdmin();
    made.push(admin.cleanup);
    const before = (await tipsResults(admin.actor)).tips.find((t) => t.id === "your-way")!;
    const w = await workspace("Tips figures");
    made.push(w.cleanup);
    const a = await w.person("member");
    const b = await w.person("member");
    for (const p of [a, b]) await db().from("tips_sent").insert({ person_id: p, tip: "your-way" }).throwOnError();
    // Only the first has done it: a quiet time of their own is one way of choosing how they are asked.
    await db().from("quiet_hours").insert({ workspace_id: w.id, person_id: a, from_hour: 22, to_hour: 7 }).throwOnError();
    const after = await tipsResults(admin.actor);
    const row = after.tips.find((t) => t.id === "your-way")!;
    expect(row.sent - before.sent).toBe(2);
    expect(row.didIt - before.didIt).toBe(1);
    expect(row.share).toBeGreaterThan(0);
    expect(after.reached).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(after)).not.toContain(a);
  });

  it("checks a bounded sample across all Tips and shows no share for a Tip that cannot be known", async () => {
    const admin = await installationAdmin();
    made.push(admin.cleanup);
    const w = await workspace("Tips figures sample");
    made.push(w.cleanup);
    const a = await w.person("owner");
    await db().from("tips_sent").insert([{ person_id: a, tip: "report" }, { person_id: a, tip: "your-way" }]).throwOnError();
    const r = await tipsResults(admin.actor);
    expect(r.sample).toBeLessThanOrEqual(TIPS_RESULTS_SAMPLE);
    for (const t of r.tips) expect(t.checked).toBeLessThanOrEqual(r.sample);
    expect(r.sampled).toBe(r.reached > r.sample || r.reachedCapped);
    const report = r.tips.find((t) => t.id === "report")!;
    expect(report.knowable).toBe(false);
    expect(report.share).toBeNull();
    expect(r.tips.find((t) => t.id === "your-way")!.knowable).toBe(true);
  });

  it("is for Installation Admins only", async () => {
    const w = await workspace("Tips figures refused");
    made.push(w.cleanup);
    const owner = await w.person("owner");
    await expect(tipsResults({ personId: owner, assurance: null })).rejects.toBeInstanceOf(Forbidden);
  });
});
