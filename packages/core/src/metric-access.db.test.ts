// Who may read who has access to a Metric (ticket #2019): its Metric Owner and the Workspace Owners, against the database.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { maySeeMetricAccess, whoCanSee } from "./sharing";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Metric access");
  cleanups.push(w.cleanup);
  const boss = await w.person("owner");
  const metricOwner = await w.person("member");
  const viewer = await w.person("member");
  const outsider = await w.person("member");
  const guest = await w.person("guest");
  const metric = await w.metric(metricOwner, { name: "Margin" });
  await w.share(metric.id, viewer);
  await w.share(metric.id, guest);
  return { w, boss, metricOwner, viewer, outsider, guest, metric };
}

describe("who can see a Metric", () => {
  it("lists members and Guests for the Metric Owner and a Workspace Owner who sees it, and nobody without access", async () => {
    const { w, boss, metricOwner, viewer, outsider, guest, metric } = await setup();
    const mine = await whoCanSee(w.actor(metricOwner), "metric", metric.id);
    expect(mine.people.map((p) => p.person).sort()).toEqual([metricOwner, viewer, guest].sort());
    expect(mine.people.find((p) => p.person === guest)?.how).toContain("Guest");
    expect(mine.people.some((p) => p.person === outsider)).toBe(false);
    expect(mine.offeredTo).toEqual([]);
    // A Workspace Owner who does not see the Metric learns nothing about it.
    await expect(whoCanSee(w.actor(boss, "owner"), "metric", metric.id)).rejects.toBeInstanceOf(Forbidden);
    await w.share(metric.id, boss);
    expect((await whoCanSee(w.actor(boss, "owner"), "metric", metric.id)).people.length).toBe(4);
  });

  it("refuses everyone else, whatever role their actor claims, and a made-up id", async () => {
    const { w, metricOwner, viewer, outsider, guest, metric } = await setup();
    for (const [person, role] of [[viewer, "owner"], [outsider, "owner"], [guest, "guest"]] as const) {
      await expect(whoCanSee(w.actor(person, role), "metric", metric.id)).rejects.toBeInstanceOf(Forbidden);
    }
    expect(await maySeeMetricAccess(w.actor(metricOwner), 999_999_999)).toBe(false);
    expect(await maySeeMetricAccess(w.actor(metricOwner), Number.NaN)).toBe(false);
  });

  it("says who gets an Alert, not counting a paused one", async () => {
    const { w, metricOwner, viewer, guest, metric } = await setup();
    const alert = { workspace_id: w.id, metric_id: metric.id, kind: "at_or_above", level: 5, delivery: "email", paused_by_person: false };
    await db().from("alerts").insert([{ ...alert, person_id: viewer }, { ...alert, person_id: guest, paused_by_person: true }]).throwOnError();
    const { people } = await whoCanSee(w.actor(metricOwner), "metric", metric.id);
    expect(people.find((p) => p.person === viewer)?.how).toContain("gets an Alert");
    expect(people.find((p) => p.person === guest)?.how).not.toContain("gets an Alert");
  });
});
