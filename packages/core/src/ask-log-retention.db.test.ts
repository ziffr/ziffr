// The retention of Ask Ziffr's question log (spec 0119, Privacy), against the database: rows past `delete_after` go, younger rows and every
// usage count stay.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { purgeAskLog } from "./ask-log-retention";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

describe("purgeAskLog", () => {
  it("deletes the rows whose day has passed and keeps the younger rows and the usage counts", async () => {
    const w = await workspace("Ask log"); cleanups.push(w.cleanup);
    const me = await w.person("member");
    const [old, young] = [randomUUID(), randomUUID()];
    await db().from("ask_log").insert([
      { id: old, workspace_id: w.id, person_id: me, words: "sealed-old", delete_after: days(-1) },
      { id: young, workspace_id: w.id, person_id: me, words: "sealed-young", delete_after: days(5) },
    ]).throwOnError();
    await db().from("ask_usage_days").insert({ workspace_id: w.id, person_id: me, day: "2027-01-05", provider: "anthropic", questions: 4 }).throwOnError();
    expect(await purgeAskLog()).toBeGreaterThanOrEqual(1);
    expect((await db().from("ask_log").select("id").eq("workspace_id", w.id)).data).toEqual([{ id: young }]);
    expect((await db().from("ask_usage_days").select("questions").eq("workspace_id", w.id)).data).toEqual([{ questions: 4 }]);
    expect(await purgeAskLog()).toBe(0);
  });
  it("deletes more than a thousand due rows and keeps the future ones", async () => {
    const w = await workspace("Ask log many"); cleanups.push(w.cleanup);
    const me = await w.person("member");
    const row = (n: number) => ({ id: randomUUID(), workspace_id: w.id, person_id: me, words: "x", delete_after: days(n) });
    await db().from("ask_log").insert([...Array.from({ length: 1200 }, () => row(-2)), row(3)]).throwOnError();
    expect(await purgeAskLog()).toBeGreaterThanOrEqual(1200);
    expect((await db().from("ask_log").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count).toBe(1);
  });
});
