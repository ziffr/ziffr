// Ask Ziffr's daily caps and usage (spec 0119, ticket 10; GLOSSARY: Ask Ziffr), against the database: only an Owner or Admin sets or reads,
// bounds are checked on the server, and usage holds counts and names, never a question.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { askUsageLast30Days, setAskCaps } from "./ask-usage";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Caps"); cleanups.push(w.cleanup);
  const ownerId = await w.person("owner");
  const owner = w.actor(ownerId);
  const member = w.actor(await w.person("member"), "member");
  return { w, ownerId, owner, member };
}
const keyRow = (workspaceId: string) => ({ workspace_id: workspaceId, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd", privacy_ack_at: new Date().toISOString() });

describe("setAskCaps", () => {
  it("sets both caps for an Owner, writes the Audit Log and refuses a Member, bad numbers and a missing key", async () => {
    const { w, owner, member } = await setup();
    await expect(setAskCaps(owner, { person: 5, workspace: 50 })).rejects.toThrow(/no key yet/);
    await db().from("workspace_model_keys").insert(keyRow(w.id));
    await setAskCaps(owner, { person: 5, workspace: 50 });
    const { data } = await db().from("workspace_model_keys").select("daily_cap_person, daily_cap_workspace").eq("workspace_id", w.id).single();
    expect(data).toEqual({ daily_cap_person: 5, daily_cap_workspace: 50 });
    expect((await auditRowsOf(w.id, "ask_ziffr.caps_changed")).length).toBe(1);
    await expect(setAskCaps(member, { person: 6, workspace: 60 })).rejects.toThrow();
    await expect(setAskCaps({ ...owner, viaKey: true as const }, { person: 6, workspace: 60 })).rejects.toThrow();
    for (const bad of [{ person: 0, workspace: 50 }, { person: 1.5, workspace: 50 }, { person: 5, workspace: 10001 }, { person: 60, workspace: 50 }, { person: "5" as unknown as number, workspace: 50 }]) {
      await expect(setAskCaps(owner, bad)).rejects.toThrow();
    }
    expect((await db().from("workspace_model_keys").select("daily_cap_person").eq("workspace_id", w.id).single()).data?.daily_cap_person).toBe(5);
  });
});

describe("askUsageLast30Days", () => {
  it("lists the last 30 days with names and token sums for an Owner, and nothing for a Member", async () => {
    const { w, ownerId, owner, member } = await setup();
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
    await db().from("ask_usage_days").insert([
      { workspace_id: w.id, person_id: ownerId, day: day(1), provider: "anthropic", questions: 3, input_tokens: 1000, output_tokens: 200, refusals: 1 },
      { workspace_id: w.id, person_id: ownerId, day: day(40), provider: "anthropic", questions: 9, input_tokens: 1, output_tokens: 1, refusals: 0 },
    ]);
    const rows = await askUsageLast30Days(owner);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ day: day(1), questions: 3, tokens: 1200, refusals: 1 });
    expect(typeof rows[0].person).toBe("string");
    await expect(askUsageLast30Days(member)).rejects.toThrow();
  });
});
