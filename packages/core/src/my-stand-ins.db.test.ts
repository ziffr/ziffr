// A person's own Stand-ins and the end of the ticket system as a Delivery Preference, against the real database.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { waysFor } from "./deliveries";
import { myStandIns } from "./my-stand-ins";
import { myDeliverySettings } from "./profile";
import { ask, setPreference } from "./questions";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

describe("your Stand-ins", () => {
  it("names who is asked for your own Metrics, and nothing of anyone else's", async () => {
    const w = await ws(); const owner = await w.person("owner"); const ben = await w.person("member"); const jo = await w.person("member");
    const mine = await w.metric(ben, { name: "Orders" });
    const archived = await w.metric(ben, { name: "Old", archived_at: new Date().toISOString() });
    const theirs = await w.metric(owner, { name: "Payroll" });
    await w.token(mine.id, ben, { stand_in_id: jo });
    await w.token(archived.id, ben, { stand_in_id: jo });
    await w.token(theirs.id, owner, { stand_in_id: jo });
    expect(await myStandIns(w.actor(ben, "member"))).toEqual([{ name: expect.stringMatching(/^member /), metrics: ["Orders"] }]);
    expect(await myStandIns(w.actor(jo, "member"))).toEqual([]);
    expect(await myStandIns(w.actor(ben, "guest"))).toEqual([]);
  });
});

describe("the ticket system as a Delivery Preference", () => {
  it("cannot be chosen, and a stored choice counts as not set", async () => {
    const w = await ws(); const owner = await w.person("owner"); const ben = await w.person("member");
    await expect(setPreference(w.actor(ben, "member"), ben, "task", "tickets")).rejects.toThrow();
    await expect(setPreference(w.actor(owner), null, "task", "tickets")).rejects.toThrow();
    await setPreference(w.actor(owner), null, "task", "slack");
    await db().from("delivery_preferences").insert({ workspace_id: w.id, user_id: ben, kind: "task", connector: "tickets", position: 0 });
    expect(await waysFor(w.id, ben, "task")).toEqual(["slack"]);
    expect((await myDeliverySettings(w.actor(ben, "member"))).mine).toEqual([]);
  });

  it("cannot be picked for one message either", async () => {
    const w = await ws(); const owner = await w.person("owner"); const ben = await w.person("member");
    const metric = await w.metric(owner, { name: "Orders" });
    await w.share(metric.id, ben);
    const id = await ask(w.actor(owner), { metricId: metric.id, period: "2026-01-01", assigneeId: ben, kind: "task", text: "Look into it", via: "tickets" });
    const { data } = await db().from("deliveries").select("connector").eq("action_id", id).eq("recipient_id", ben);
    expect(data).toEqual([{ connector: "email" }]);
  });
});
