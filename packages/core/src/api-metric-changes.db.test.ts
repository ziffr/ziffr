// Changing many Metrics through a key (spec 0138, "Elsewhere"), against the real database: scopes, what stays with a person,
// unseen Metrics, a dry run that writes nothing, no Undo record, and "Ask them now" where Prompts are not combined.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KeyActor, Scope } from "./actor";
import { changeMetricsWithKey } from "./api-metric-changes";
import { combinedPromptsOn } from "./combined-switch";
import { db } from "./db";
import { applyChange, undoChange } from "./metric-bulk";
import { workspace } from "./test/db-fixtures";

vi.mock("./combined-switch", () => ({ combinedPromptsOn: vi.fn(() => true) }));

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 72).toString("base64"); vi.mocked(combinedPromptsOn).mockReturnValue(true); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function team() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member", { email: "ben@people.test" });
  const a = await w.metric(sara); const b = await w.metric(sara); const hidden = await w.metric(ben);
  const key = (scopes: Scope[], person = sara): KeyActor => ({ ...w.actor(person, "owner"), viaKey: undefined, key: { id: "0", scopes } }) as unknown as KeyActor;
  const sent = async (person: string) => (await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("recipient_id", person)).data ?? [];
  return { w, sara, ben, a, b, hidden, key, sent, as: w.actor(sara, "owner") };
}

describe("changing many Metrics through a key", () => {
  it("previews without writing, applies, and answers per Metric", async () => {
    const t = await team();
    const k = t.key(["metrics:edit"]);
    const input = { metrics: [t.a.slug, t.b.slug, "nothing"], change: "tags", mode: "add", names: ["Bulk"] } as const;
    const tagsOf = async () => (await db().from("metric_tags").select("metric_id").eq("workspace_id", t.w.id)).data?.length ?? 0;
    const dry = await changeMetricsWithKey(k, { ...input, metrics: [...input.metrics], names: ["Bulk"], dry_run: true });
    expect(dry).toMatchObject({ dry_run: true, changed: 2, cannot: 1 });
    expect(await tagsOf()).toBe(0);
    const done = await changeMetricsWithKey(k, { ...input, metrics: [...input.metrics], names: ["Bulk"] });
    expect(done).toMatchObject({ changed: 2, already: 0, cannot: 1 });
    expect(done.metrics[2]).toMatchObject({ metric: "nothing", name: null, outcome: "cannot" });
    expect(await tagsOf()).toBe(2);
  });

  it("leaves the person's own Undo alone and keeps none of its own", async () => {
    const t = await team();
    const mine = await applyChange(t.as, "tags", [t.a.id], { mode: "add", names: ["Mine"] });
    await changeMetricsWithKey(t.key(["metrics:edit"]), { metrics: [t.b.slug], change: "tags", mode: "add", names: ["Theirs"] });
    expect(await undoChange(t.as, mine.batch)).toMatchObject({ changed: 1 });
  });

  it("holds the key to its scopes, keeps hand-over with a person, and hides unseen names", async () => {
    const t = await team();
    const k = t.key(["metrics:edit"]);
    await expect(changeMetricsWithKey(k, { metrics: [t.a.slug], change: "access", mode: "add", person: t.ben })).rejects.toThrow();
    await expect(changeMetricsWithKey(k, { metrics: [t.a.slug], change: "archive" })).rejects.toThrow();
    for (const change of ["owner", "retention", "lists"]) {
      await expect(changeMetricsWithKey(k, { metrics: [t.a.slug], change: change as never })).rejects.toThrow(/Ziffr/);
    }
    const unseen = await changeMetricsWithKey(k, { metrics: [t.hidden.slug], change: "tags", mode: "add", names: ["x"] });
    expect(unseen.metrics).toEqual([{ metric: t.hidden.slug, name: null, outcome: "cannot", reason: expect.any(String) }]);
  });

  it("asks nobody and says so where Prompts are not combined", async () => {
    const t = await team();
    vi.mocked(combinedPromptsOn).mockReturnValue(false);
    const done = await changeMetricsWithKey(t.key(["metrics:edit"]), { metrics: [t.a.slug, t.b.slug], change: "submitters", mode: "add", person: t.ben, ask_now: true });
    expect(done).toMatchObject({ changed: 2 });
    expect(done.note).toMatch(/Nobody was asked now/);
    expect(await t.sent(t.ben)).toEqual([]);
  });
});
