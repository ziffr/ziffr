// Who the Ask Ziffr usage names (spec 0119, Privacy): current members by name, anyone who left as "A person who left", never a leaver's name.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { askUsageLast30Days } from "./ask-usage";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("askUsageLast30Days names", () => {
  it("names current members and calls everyone else A person who left", async () => {
    const w = await workspace("Ask names"); cleanups.push(w.cleanup);
    const ownerId = await w.person("owner");
    const gone = await w.person("member");
    await db().from("profiles").update({ name: "Zelda Leaver" }).eq("id", gone);
    const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await db().from("ask_usage_days").insert([ownerId, gone].map((p) => ({ workspace_id: w.id, person_id: p, day, provider: "anthropic", questions: 1 }))).throwOnError();
    await w.dropMember(gone);
    const rows = await askUsageLast30Days(w.actor(ownerId));
    expect(rows.map((r) => r.person).sort()).toEqual(["A person who left", expect.any(String)].sort());
    expect(JSON.stringify(rows)).not.toContain("Zelda Leaver");
  });
});
