// Changing many Metrics at once (spec 0138) against the real database: outcomes per Metric, partial success, Undo and Redo,
// the batch number in the Audit Log, and what a person who does not see or may not change a Metric learns.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import * as archived from "./archived-metrics";
import { restoreMetric } from "./archived-metrics";
import { db } from "./db";
import { applyChange, describeSelection, METRIC_BULK_MAX, previewChange, redoChange, undoChange } from "./metric-bulk";
import { metricTagNames } from "./tag-sight";
import { addMetricTags, changeMetricTagsReporting, removeMetricTags } from "./tags";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { reencryptionJob } from "./workspace-key-job";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 71).toString("base64"); });
afterEach(async () => {
  vi.restoreAllMocks();
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function team() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest");
  const a = await w.metric(sara); const b = await w.metric(sara); const hidden = await w.metric(ben);
  const as = w.actor(sara, "owner");
  const tagsOf = async (id: number) => (await metricTagNames(as, [id])).get(id) ?? [];
  const archived = async (id: number) => Boolean((await db().from("metrics").select("archived_at").eq("id", id).single()).data!.archived_at);
  return { w, sara, ben, gus, a, b, hidden, as, tagsOf, archived };
}
const id = (m: unknown) => (typeof m === "number" ? m : (m as { id: number }).id);

describe("changing many Metrics at once", () => {
  it("previews, adds Tags to what can take them, and undoes and redoes once", async () => {
    const t = await team();
    const [a, b, hidden] = [id(t.a), id(t.b), id(t.hidden)];
    await addMetricTags(t.as, a, ["Sales"]);
    const ids = [a, b, hidden, 2000000000];
    const input = { mode: "add", names: ["Sales"] };

    const preview = await previewChange(t.as, "tags", ids, input);
    expect(preview.map((r) => r.outcome)).toEqual(["already", "change", "cannot", "cannot"]);
    // A Metric the person does not see is told like a missing one, with no name.
    expect(preview[2]).toEqual({ ...preview[3], id: hidden });
    expect(preview[2].name).toBeNull();

    const done = await applyChange(t.as, "tags", ids, input);
    expect(done).toMatchObject({ changed: 1, already: 1 });
    expect(done.skipped.map((s) => s.id)).toEqual([hidden, 2000000000]);
    expect(await t.tagsOf(b)).toEqual(["Sales"]);

    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 1, skipped: [] });
    expect(await t.tagsOf(b)).toEqual([]);
    expect(await t.tagsOf(a)).toEqual(["Sales"]);
    await expect(undoChange(t.as, done.batch)).rejects.toBeInstanceOf(Refused);
    expect(await redoChange(t.as, done.batch)).toMatchObject({ changed: 1 });
    expect(await t.tagsOf(b)).toEqual(["Sales"]);
    await expect(redoChange(t.as, done.batch)).rejects.toBeInstanceOf(Refused);
  });

  it("brings back a removed Tag nothing else carried, and leaves alone what changed since", async () => {
    const t = await team();
    const [a, b] = [id(t.a), id(t.b)];
    await addMetricTags(t.as, a, ["Old"]);
    await addMetricTags(t.as, b, ["Old"]);
    const done = await applyChange(t.as, "tags", [a, b], { mode: "remove", names: ["old"] });
    expect(done.changed).toBe(2);
    await addMetricTags(t.as, b, ["Old"]);
    await removeMetricTags(t.as, b, ["Old"]);
    await addMetricTags(t.as, b, ["Old"]);
    const undone = await undoChange(t.as, done.batch);
    expect(undone.changed).toBe(1);
    expect(undone.skipped.map((s) => s.id)).toEqual([b]);
    expect(await t.tagsOf(a)).toEqual(["Old"]);
  });

  it("archives and restores, with the batch number on every Audit Log line", async () => {
    const t = await team();
    const [a, b] = [id(t.a), id(t.b)];
    const done = await applyChange(t.as, "archive", [a, b], null);
    expect(done.changed).toBe(2);
    expect([await t.archived(a), await t.archived(b)]).toEqual([true, true]);
    const lines = await auditRowsOf(t.w.id, "metric.archived");
    expect(lines.map((l) => (l as { details: { batch?: number } }).details.batch)).toEqual([done.batch, done.batch]);
    // Brought back by hand since: Undo leaves it.
    await restoreMetric(t.as, b);
    const undone = await undoChange(t.as, done.batch);
    expect(undone).toMatchObject({ changed: 1 });
    expect([await t.archived(a), await t.archived(b)]).toEqual([false, false]);
    expect(await redoChange(t.as, done.batch)).toMatchObject({ changed: 1 });
    expect([await t.archived(a), await t.archived(b)]).toEqual([true, false]);
    const back = await applyChange(t.as, "restore", [a, b], null);
    expect(back).toMatchObject({ changed: 1, already: 1 });
    // The next batch ends the one before.
    await expect(undoChange(t.as, done.batch)).rejects.toBeInstanceOf(Refused);
  });

  it("refuses a key's actor, skips a restored Metric changed since, and forgets after a day", async () => {
    const t = await team();
    const a = id(t.a);
    await expect(applyChange({ ...t.as, viaKey: true }, "archive", [a], null)).rejects.toBeInstanceOf(Forbidden);
    await applyChange(t.as, "archive", [a], null);
    const back = await applyChange(t.as, "restore", [a], null);
    await addMetricTags(t.as, a, ["Later"]);
    expect(await undoChange(t.as, back.batch)).toMatchObject({ changed: 0 });
    expect(await t.archived(a)).toBe(false);
    const done = await applyChange(t.as, "archive", [a], null);
    await db().from("metric_change_batches").update({ created_at: new Date(Date.now() - 2 * 86_400_000).toISOString() }).eq("workspace_id", t.w.id);
    await expect(undoChange(t.as, done.batch)).rejects.toBeInstanceOf(Refused);
  });

  it("reports only the Tags a call really put on or took off", async () => {
    const t = await team();
    const a = id(t.a);
    await addMetricTags(t.as, a, ["Sales"]);
    expect(await changeMetricTagsReporting(t.as, a, "add", ["sales", "New"])).toMatchObject({ added: ["New"], removed: [] });
    expect(await changeMetricTagsReporting(t.as, a, "remove", ["new", "Absent"])).toMatchObject({ added: [], removed: ["New"] });
  });

  it("keeps Undo for a change whose step failed afterwards, and never writes over a newer batch", async () => {
    const t = await team();
    const [a, b] = [id(t.a), id(t.b)];
    const archive = archived.archiveMetric;
    vi.spyOn(archived, "archiveMetric").mockImplementationOnce(async (...args) => { await archive(...args); throw new Error("boom"); });
    const done = await applyChange(t.as, "archive", [a], null);
    expect(done).toMatchObject({ changed: 1, skipped: [] });
    const restore = archived.restoreMetric;
    let newer: number | null = null;
    vi.spyOn(archived, "restoreMetric").mockImplementationOnce(async (...args) => {
      newer = (await applyChange(t.as, "archive", [b], null)).batch;
      return restore(...args);
    });
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 1 });
    expect(await undoChange(t.as, newer)).toMatchObject({ changed: 1 });
  });

  it("is dropped by the Workspace Key job when not under the current key, or older than a day", async () => {
    const t = await team();
    const a = id(t.a);
    const rows = async () => (await db().from("metric_change_batches").select("batch").eq("workspace_id", t.w.id)).data!.length;
    const job = () => reencryptionJob({ only: [t.w.id] });
    await applyChange(t.as, "archive", [a], null);
    await job();
    expect(await rows()).toBe(1);
    await db().from("metric_change_batches").update({ record: "plain" }).eq("workspace_id", t.w.id);
    await job();
    expect(await rows()).toBe(0);
    await applyChange(t.as, "restore", [a], null);
    await db().from("metric_change_batches").update({ created_at: new Date(Date.now() - 2 * 86_400_000).toISOString() }).eq("workspace_id", t.w.id);
    await job();
    expect(await rows()).toBe(0);
  });

  it("skips what the person may not change, and refuses Guests, others' batches and bad input", async () => {
    const t = await team();
    const a = id(t.a);
    const ben = t.w.actor(t.ben, "member");
    const theirs = await applyChange(ben, "archive", [a], null);
    expect(theirs).toMatchObject({ batch: null, changed: 0 });
    expect(await t.archived(a)).toBe(false);
    const done = await applyChange(t.as, "archive", [a], null);
    await expect(undoChange(ben, done.batch)).rejects.toBeInstanceOf(Refused);
    const gus = t.w.actor(t.gus, "guest");
    await expect(applyChange(gus, "archive", [a], null)).rejects.toBeInstanceOf(Forbidden);
    await expect(previewChange(gus, "archive", [a], null)).rejects.toBeInstanceOf(Forbidden);
    await expect(describeSelection(gus, "tags", [a])).rejects.toBeInstanceOf(Forbidden);
    await expect(applyChange(t.as, "delete", [a], null)).rejects.toBeInstanceOf(Refused);
    await expect(applyChange(t.as, "toString", [a], null)).rejects.toBeInstanceOf(Refused);
    await expect(applyChange(t.as, "archive", ["1"], null)).rejects.toBeInstanceOf(Refused);
    await expect(applyChange(t.as, "archive", Array.from({ length: METRIC_BULK_MAX + 1 }, (_, i) => i + 1), null)).rejects.toBeInstanceOf(Refused);
    await expect(applyChange(t.as, "tags", [a], { mode: "set", names: ["x"] })).rejects.toBeInstanceOf(Refused);
  });
});
