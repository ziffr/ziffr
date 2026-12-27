// Bulk changes to numbers, targets, visibility and Retention (spec 0138) against the real database: rights per Metric,
// the one yes, what a preview writes (nothing), Undo and Redo, and that a later change is left alone.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { applyChange, previewChange, redoChange, undoChange } from "./metric-bulk";
import { NUMBER_KINDS } from "./metric-bulk-numbers";
import { CHANGED_SINCE, updateMetricDetails } from "./metrics";
import { announceRetentions, retentionPreview, setRetention, settleRetentions } from "./retention-setting";
import { openOne } from "./sealed-columns";
import { getMetrics } from "./workspace-data";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 71).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

const pending = async (id: number) => (await db().from("metrics").select("retention_pending").eq("id", id).single()).data!.retention_pending;

async function team() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const id = (m: unknown) => (typeof m === "number" ? m : (m as { id: number }).id);
  const a = id(await w.metric(sara)); const b = id(await w.metric(sara)); const other = id(await w.metric(ben));
  // Read through the core: the Target Range is sealed in the row.
  const row = async (metricId: number) => (await getMetrics(w.id)).find((m) => m.id === metricId)! as unknown as Record<string, unknown>;
  return { w, a, b, other, as: w.actor(sara, "owner"), owner: sara, row };
}

describe("bulk changes to numbers", () => {
  it("previews without writing, asks one yes where there are values, and undoes only what is unchanged", async () => {
    const t = await team();
    await t.w.value(t.a, "2026-01-01", 5);
    const input = { patch: { unit: "kg", decimals: 2 } };
    const preview = await previewChange(t.as, "numbers", [t.a, t.b, t.other], input);
    expect(preview.map((r) => [r.outcome, r.ask ?? false])).toEqual([["change", true], ["change", false], ["cannot", false]]);
    expect(preview[2].name).toBeNull();
    expect((await t.row(t.b)).unit).not.toBe("kg");

    const refused = await applyChange(t.as, "numbers", [t.a, t.b], input);
    expect(refused).toMatchObject({ changed: 1 });
    expect(refused.skipped.map((s) => s.id)).toEqual([t.a]);

    const done = await applyChange(t.as, "numbers", [t.a, t.b], { ...input, confirmed: [t.a] });
    expect(done).toMatchObject({ changed: 1, already: 1 });
    await updateMetricDetails(t.as, t.a, { decimals: 3 });
    const undone = await undoChange(t.as, done.batch);
    expect(undone.changed).toBe(0);
    expect((await t.row(t.a)).unit).toBe("kg");
  });

  it("sets targets and leaves unset ends alone, refuses a lower end above the upper one, undoes and redoes", async () => {
    const t = await team();
    await updateMetricDetails(t.as, t.a, { targetMax: 10 });
    const input = { patch: { targetMin: 20 } };
    expect((await previewChange(t.as, "targets", [t.a, t.b], input)).map((r) => r.outcome)).toEqual(["cannot", "change"]);
    const done = await applyChange(t.as, "targets", [t.a, t.b], input);
    expect(done.changed).toBe(1);
    expect(done.skipped[0].reason).toBe("The lower target is above the upper one.");
    expect(Number((await t.row(t.b)).target_min)).toBe(20);
    expect((await undoChange(t.as, done.batch)).changed).toBe(1);
    expect((await t.row(t.b)).target_min).toBeNull();
    expect((await redoChange(t.as, done.batch)).changed).toBe(1);
    expect(Number((await t.row(t.b)).target_min)).toBe(20);
  });

  it("keeps the Allowed range to the Metric's owner", async () => {
    const t = await team();
    const input = { patch: { allowedMin: 0 } };
    const done = await applyChange(t.as, "allowed", [t.a, t.other], input);
    expect(done.changed).toBe(1);
    expect(done.skipped.map((s) => s.id)).toEqual([t.other]);
    expect((await t.row(t.other)).allowed_min).toBeNull();
  });

  it("hides and shows, and undo puts it back", async () => {
    const t = await team();
    expect((await previewChange(t.as, "lists", [t.a], { on: true }))[0].outcome).toBe("change");
    expect((await t.row(t.a)).hidden_from_lists).toBeFalsy();
    const done = await applyChange(t.as, "lists", [t.a, t.b], { on: true });
    expect(done.changed).toBe(2);
    expect((await undoChange(t.as, done.batch)).changed).toBe(2);
    expect((await t.row(t.a)).hidden_from_lists).toBe(false);
  });

  it("sets a Retention only with what was shown and the typed word, and undo cancels it while it waits", async () => {
    const t = await team();
    await t.w.value(t.a, "2020-01-01", 5);
    const setting = { keep_months: 24, then: "delete" };
    const [row] = await previewChange(t.as, "retention", [t.a], { setting });
    // Finding 2: everything it removes comes with the row, in counts.
    expect(row).toMatchObject({ outcome: "change", ask: true, preview: { periods: 1, values: 1 } });
    expect(await pending(t.a)).toBeNull();
    expect((await applyChange(t.as, "retention", [t.a], { setting, shown: { [t.a]: row.shown } })).changed).toBe(0);
    const done = await applyChange(t.as, "retention", [t.a], { setting, shown: { [t.a]: row.shown }, typed: "delete" });
    expect(done.changed).toBe(1);
    expect(await pending(t.a)).not.toBeNull();
    expect((await undoChange(t.as, done.batch)).changed).toBe(1);
    expect(await pending(t.a)).toBeNull();
  });

  it("writes only over the values it compared, and a Metric without a unit is not refused for that", async () => {
    const t = await team();
    const before = (await getMetrics(t.w.id)).find((m) => m.id === t.a)!;
    await db().from("metrics").update({ unit: null }).eq("id", t.b);
    const done = await applyChange(t.as, "numbers", [t.b], { patch: { unit: "kg" } });
    expect(done.changed).toBe(1);
    expect((await undoChange(t.as, done.batch)).changed).toBe(1);
    expect((await redoChange(t.as, done.batch)).changed).toBe(1);

    // An edit made after the Metric was read is left alone.
    await updateMetricDetails(t.as, t.a, { decimals: 4 });
    await expect(NUMBER_KINDS.numbers.apply(t.as, null, before, { patch: { decimals: 1 }, confirmed: [] })).rejects.toThrow(CHANGED_SINCE);
    expect(Number((await t.row(t.a)).decimals)).toBe(4);
  });

  it("takes the yes only for the Metrics that were named", async () => {
    const t = await team();
    await t.w.value(t.a, "2026-01-01", 5);
    await t.w.value(t.b, "2026-01-01", 5);
    const done = await applyChange(t.as, "numbers", [t.a, t.b], { patch: { unit: "kg" }, confirmed: [t.a] });
    expect(done.changed).toBe(1);
    expect(done.skipped.map((s) => s.id)).toEqual([t.b]);
  });

  it("tells each person once about the Retentions of a batch", async () => {
    const t = await team();
    const setting = { keep_months: 24, then: "delete" };
    const rows = await previewChange(t.as, "retention", [t.a, t.b], { setting });
    const shown = Object.fromEntries(rows.map((r) => [r.id, r.shown]));
    expect((await applyChange(t.as, "retention", [t.a, t.b], { setting, shown, typed: "delete" })).changed).toBe(2);
    const { data } = await db().from("deliveries").select("recipient_id").eq("workspace_id", t.w.id).eq("kind", "notice");
    expect(data).toHaveLength(1);
  });

  it("says that a waiting Retention it replaced has to be set again", async () => {
    const t = await team();
    const first = { keep_months: 36, then: "delete" };
    const name = String((await getMetrics(t.w.id)).find((m) => m.id === t.a)!.name);
    await setRetention(t.as, t.a, first, (await retentionPreview(t.as, t.a, first)).fingerprint, name);
    const setting = { keep_months: 24, then: "delete" };
    const [row] = await previewChange(t.as, "retention", [t.a], { setting });
    const done = await applyChange(t.as, "retention", [t.a], { setting, shown: { [t.a]: row.shown }, typed: "delete" });
    const undone = await undoChange(t.as, done.batch);
    expect(undone.changed).toBe(1);
    expect(undone.notes?.map((n) => n.id)).toEqual([t.a]);
  });

  it("does not cancel a confirmation made after the batch", async () => {
    const t = await team();
    const setting = { keep_months: 24, then: "delete" };
    const [row] = await previewChange(t.as, "retention", [t.a], { setting });
    const done = await applyChange(t.as, "retention", [t.a], { setting, shown: { [t.a]: row.shown }, typed: "delete" });
    const name = String((await getMetrics(t.w.id)).find((m) => m.id === t.a)!.name);
    // The same setting confirmed again is a new confirmation with its own id.
    await setRetention(t.as, t.a, setting, row.shown, name);
    expect((await undoChange(t.as, done.batch)).changed).toBe(0);
    expect(await pending(t.a)).not.toBeNull();
  });

  it("remembers the earlier Retention when a step fails after the write", async () => {
    const t = await team();
    const earlier = { keep_months: 36, then: "delete" };
    await db().from("metrics").update({ retention: earlier }).eq("id", t.a);
    const m = (await getMetrics(t.w.id)).find((x) => x.id === t.a)!;
    const setting = { keep_months: 24, then: "delete" as const };
    const [row] = await previewChange(t.as, "retention", [t.a], { setting });
    const input = { setting, shown: { [t.a]: row.shown! }, typed: "delete" };
    const had = await NUMBER_KINDS.retention.load(t.as, [m]);
    await NUMBER_KINDS.retention.apply(t.as, had, m, input);
    const record = await NUMBER_KINDS.retention.found(t.as, had, m, m, input);
    expect(record).toMatchObject({ before: { retention: earlier, pending: null }, setting });
    expect(record!.pendingId).toBeTruthy();
  });

  /** A Retention step on Metric `a` taken apart, to look at what `found` claims. */
  async function step(t: Awaited<ReturnType<typeof team>>) {
    const setting = { keep_months: 24, then: "delete" as const };
    const m = (await getMetrics(t.w.id)).find((x) => x.id === t.a)!;
    const [row] = await previewChange(t.as, "retention", [t.a], { setting });
    const input = { setting, shown: { [t.a]: row.shown! }, typed: "delete" };
    const had = await NUMBER_KINDS.retention.load(t.as, [m]);
    return { m, input, had };
  }
  const notices = async (ws: string) => (await db().from("deliveries").select("recipient_id").eq("workspace_id", ws).eq("kind", "notice")).data!;

  it("claims after a failed step only the confirmation that step made", async () => {
    const t = await team();
    const { m, input, had } = await step(t);
    const record = (await NUMBER_KINDS.retention.apply(t.as, had, m, input))!;
    const mine = (await pending(t.a)) as Record<string, unknown>;
    // Someone else's confirmation of the same setting is not this step's.
    await db().from("metrics").update({ retention_pending: { ...mine, id: "another", set_by: "someone-else" } }).eq("id", t.a);
    expect(await NUMBER_KINDS.retention.found(t.as, had, m, m, input)).toBeNull();
    // Nor is one that was there before the step.
    had.set(t.a, { ...had.get(t.a)!, pendingId: record.pendingId });
    await db().from("metrics").update({ retention_pending: mine }).eq("id", t.a);
    expect(await NUMBER_KINDS.retention.found(t.as, had, m, m, input)).toBeNull();
  });

  it("has the daily job send the notice of a change that was cut off, once", async () => {
    const t = await team();
    const { m, input, had } = await step(t);
    await NUMBER_KINDS.retention.apply(t.as, had, m, input);
    expect(await pending(t.a)).toMatchObject({ told: false });
    expect(await notices(t.w.id)).toHaveLength(0);
    const later = new Date(Date.now() + 3_600_000);
    await settleRetentions(later, { workspaceId: t.w.id });
    await settleRetentions(later, { workspaceId: t.w.id });
    expect(await notices(t.w.id)).toHaveLength(1);
    expect(await pending(t.a)).toMatchObject({ told: true });
  });

  it("announces only the confirmations the batch made", async () => {
    const t = await team();
    const { m, input, had } = await step(t);
    await NUMBER_KINDS.retention.apply(t.as, had, m, input);
    await announceRetentions(t.as, [{ metricId: t.a, pendingId: "an-older-one" }]);
    expect(await notices(t.w.id)).toHaveLength(0);
  });

  it("names every Metric of a long batch in the notice", async () => {
    const t = await team();
    const ids = [t.a, t.b];
    for (let i = 0; i < 10; i++) { const made = await t.w.metric(t.owner); ids.push(typeof made === "number" ? made : (made as { id: number }).id); }
    const setting = { keep_months: 24, then: "delete" };
    const rows = await previewChange(t.as, "retention", ids, { setting });
    expect((await applyChange(t.as, "retention", ids, { setting, shown: Object.fromEntries(rows.map((r) => [r.id, r.shown])), typed: "delete" })).changed).toBe(12);
    const { data } = await db().from("deliveries").select("*").eq("workspace_id", t.w.id).eq("kind", "notice");
    expect(data).toHaveLength(1);
    const text = JSON.stringify(await openOne("deliveries", t.w.id, data![0] as Record<string, unknown>));
    for (const metric of (await getMetrics(t.w.id)).filter((x) => ids.includes(x.id))) expect(text).toContain(metric.name);
  });
});
