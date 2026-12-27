// Changing many Metrics through a key (spec 0138, "Elsewhere"), against the real database: scopes, what stays with a person,
// unseen Metrics, a dry run that writes nothing, no Undo record, and "Ask them now" where Prompts are not combined.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KeyActor, Scope } from "./actor";
import { createAccessKey } from "./access-keys";
import { changeMetricsWithKey } from "./api-metric-changes";
import { combinedPromptsOn } from "./combined-switch";
import { db } from "./db";
import { applyChange, undoChange } from "./metric-bulk";
import { claimFirstPrompt } from "./metrics";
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

  it("keeps a key to what it may choose for one Metric's Workflow", async () => {
    const t = await team();
    const make = async (owner: string, type: "tell" | null) => {
      const steps = type ? [{ type, id: "tell-step-0001", condition: { kind: "below", value: "5" }, people: [t.ben], groups: [] }] : [];
      return (await db().from("workflows").insert({ workspace_id: t.w.id, owner_id: owner, name: `w ${owner} ${type}`, config: { dueWorkingDays: 3, steps } }).select("id").single()).data!.id as number;
    };
    const tell = await make(t.sara, "tell"); const plain = await make(t.sara, null); const theirs = await make(t.ben, null);
    const k = t.key(["metrics:edit"]);
    const of = async () => (await db().from("metrics").select("workflow_id").eq("id", t.a.id).single()).data!.workflow_id as number | null;
    for (const workflow of [tell, theirs]) {
      for (const dry_run of [true, false]) {
        expect(await changeMetricsWithKey(k, { metrics: [t.a.slug], change: "workflow", workflow, dry_run })).toMatchObject({ changed: 0, cannot: 1 });
      }
    }
    expect(await of()).toBeNull();
    expect(await changeMetricsWithKey(k, { metrics: [t.a.slug], change: "workflow", workflow: plain })).toMatchObject({ changed: 1 });
    expect(await of()).toBe(plain);
    await db().from("metrics").update({ workflow_id: tell }).eq("id", t.a.id);
    expect(await changeMetricsWithKey(k, { metrics: [t.a.slug], change: "workflow", workflow: null })).toMatchObject({ cannot: 1 });
    expect(await of()).toBe(tell);
  });

  it("asks within the programs' limit of first asks, and says when it did not", async () => {
    const t = await team();
    for (let i = 0; i < 5; i++) await claimFirstPrompt(t.w.id, (await t.w.metric(t.sara)).id, t.ben, 5);
    const done = await changeMetricsWithKey(t.key(["metrics:edit"]), { metrics: [t.a.slug, t.b.slug], change: "submitters", mode: "add", person: t.ben, ask_now: true });
    expect(done).toMatchObject({ changed: 2 });
    expect(done.note).toMatch(/Not asked now for 2/);
    expect(await t.sent(t.ben)).toEqual([]);
  });

  it("asks for no more Metrics than the limit of first asks", async () => {
    const t = await team();
    const metrics = [t.a, t.b];
    for (let i = 0; i < 5; i++) metrics.push(await t.w.metric(t.sara));
    const done = await changeMetricsWithKey(t.key(["metrics:edit"]), { metrics: metrics.map((m) => m.slug), change: "submitters", mode: "add", person: t.ben, ask_now: true });
    expect(done).toMatchObject({ changed: 7 });
    expect(done.note).toMatch(/Not asked now for 2/);
    expect((await db().from("prompts").select("id").eq("workspace_id", t.w.id).eq("submitter_id", t.ben)).data).toHaveLength(5);
  });

  it("tells the owner about an unreachable person once, however often a key adds them again", async () => {
    const t = await team();
    const nobody = await t.w.person("member");
    for (const m of [t.a, t.b]) await t.w.patchMetric(m.id, { sources: ["api"] });
    const change = { metrics: [t.a.slug, t.b.slug], change: "submitters", person: nobody } as const;
    const k = t.key(["metrics:edit"]);
    const notices = async () => (await db().from("deliveries").select("id").eq("workspace_id", t.w.id).eq("recipient_id", t.sara).eq("kind", "notice")).data ?? [];
    for (let i = 0; i < 3; i++) {
      expect(await changeMetricsWithKey(k, { ...change, metrics: [...change.metrics], mode: "add", ask_now: true })).toMatchObject({ changed: 2 });
      await changeMetricsWithKey(k, { ...change, metrics: [...change.metrics], mode: "remove" });
    }
    expect(await notices()).toHaveLength(1);
  });

  it("names the changed fields in the Audit Log, and refuses what no single call changes", async () => {
    const t = await team();
    const k = t.key(["metrics:edit"]);
    const made = await createAccessKey(t.as, { name: "Script", scopes: ["metrics:edit"], expiresOn: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
    k.key!.id = String(made.id);
    const done = await changeMetricsWithKey(k, { metrics: [t.a.slug], change: "collecting", accepts_future_periods: true });
    expect(done).toMatchObject({ changed: 1 });
    const log = (await db().from("audit_events").select("access_key_id").eq("workspace_id", t.w.id).eq("kind", "metric.details_changed")).data ?? [];
    expect(log).toEqual([{ access_key_id: made.id }]);
    await expect(changeMetricsWithKey(k, { metrics: [t.a.slug], change: "numbers", decimals: 2 })).rejects.toThrow(/Ziffr/);
  });

  it("refuses a target beyond what the single call takes, before the preview", async () => {
    const t = await team();
    const k = t.key(["metrics:edit"]);
    for (const dry_run of [true, false]) await expect(changeMetricsWithKey(k, { metrics: [t.a.slug], change: "targets", target_min: 2e15, dry_run })).rejects.toThrow("A target must be a number between");
  });
});
