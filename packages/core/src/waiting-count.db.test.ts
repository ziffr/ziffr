// The menu's count equals Home's (spec 0080, ticket #1671): the same read, a number only, nothing of another person's.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { waitingCount } from "./waiting-count";
import { waitingForYou } from "./waiting-for-you";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const NOW = new Date("2026-11-19T12:00:00Z");

describe("waitingCount", () => {
  it("is Home's count of things for each person, and counts nothing of someone else's", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Cost", created_at: "2026-01-01T00:00:00Z" });
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id: ben, role: "viewer" });
    const { error } = await db().from("actions").insert({ question: "Ben's task", kind: "task", workspace_id: w.id, metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben });
    if (error) throw new Error(error.message);
    const bens = w.actor(ben, "member");
    expect(await waitingCount(bens, NOW)).toBe((await waitingForYou(bens, NOW)).count);
    expect(await waitingCount(bens, NOW)).toBeGreaterThan(0);
    expect(await waitingCount(w.actor(sara), NOW)).toBe(0);
  });

  it("is 0, not an error, for a Feed Key", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    expect(await waitingCount({ ...w.actor(await w.person("owner")), feed: true } as never, NOW)).toBe(0);
  });
});
