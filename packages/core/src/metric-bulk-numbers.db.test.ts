// Bulk changes to numbers, targets, visibility and Retention (spec 0138) against the real database: rights per Metric,
// the one yes, what a preview writes (nothing), Undo and Redo, and that a later change is left alone.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { applyChange, previewChange, redoChange, undoChange } from "./metric-bulk";
import { NUMBER_KINDS } from "./metric-bulk-numbers";
import { CHANGED_SINCE, updateMetricDetails } from "./metrics";
import { retentionPreview, setRetention } from "./retention-setting";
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
  return { w, a, b, other, as: w.actor(sara, "owner"), row };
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
});
