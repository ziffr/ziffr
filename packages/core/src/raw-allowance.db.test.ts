// The allowance on Raw Records (spec 0110, ticket 11; GLOSSARY: Raw Record allowance): a write that would take a Workspace over it is refused whole with
// a machine-readable answer, the Owners are told once per allowance number, nothing is deleted, and raising it lifts the refusal. Against the real database.
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation, submitObservations } from "./api-submissions";
import { submitValueTable } from "./api-value-table";
import { addCorrectedValue } from "./replace-value";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { installationAdmin, opened, workspace } from "./test/db-fixtures";
import { rawAllowanceOf, RAW_ALLOWANCE_WORDS, setRawAllowance } from "./raw-allowance";

const first = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const periodAt = (i: number) => shiftPeriod(first, "month", -i);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup(allowance: number | null) {
  const w = await workspace("Raw allowance");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: "overwrite" });
  await w.token(m.id, ann); await w.share(m.id, ann);
  expect((await db().from("workspaces").update({ raw_allowance: allowance }).eq("id", w.id)).error).toBeNull();
  const actor = w.actor(ann, "member");
  const put = (i: number, value = i + 1) => submitObservation(actor, m.slug, { value, period: periodAt(i) });
  const live = async () => (await db().from("raw_records").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("state", "live")).count ?? 0;
  const notices = async () => (await db().from("deliveries").select("id, subject").eq("workspace_id", w.id).eq("kind", "notice")).data ?? [];
  return { w, owner, ann, actor, m, put, live, notices };
}

describe("the allowance on Raw Records", () => {
  it("takes writes under it, refuses the one over it with a machine answer, tells the Owner once and deletes nothing", async () => {
    const s = await setup(20);
    for (let i = 0; i < 20; i++) expect((await s.put(i)).ok, `period ${i}`).toBe(true);
    expect(await s.live()).toBe(20);
    expect(await s.notices()).toHaveLength(0);
    const refused = await s.put(20);
    expect(refused).toMatchObject({ ok: false, reason: "raw_allowance", detail: RAW_ALLOWANCE_WORDS });
    expect(RAW_ALLOWANCE_WORDS).not.toMatch(/\d/);
    expect(await s.live()).toBe(20);
    const { data: figures } = await db().from("observations").select("id").eq("metric_id", s.m.id);
    expect(figures).toHaveLength(20);
    expect(await s.notices()).toHaveLength(1);
    // Again and again: still refused, still one notice, still nothing deleted.
    for (let i = 21; i < 24; i++) expect(await s.put(i)).toMatchObject({ ok: false, reason: "raw_allowance" });
    expect(await s.notices()).toHaveLength(1);
    expect(await s.live()).toBe(20);
    const { data: ws } = await db().from("workspaces").select("raw_allowance_told").eq("id", s.w.id).single();
    expect(ws?.raw_allowance_told).toBe(20);
  });

  it("is lifted by raising the allowance, and the Owner is told again only for a new number", async () => {
    const s = await setup(12);
    const admin = await installationAdmin(); cleanups.push(admin.cleanup);
    for (let i = 0; i < 12; i++) expect((await s.put(i)).ok).toBe(true);
    expect(await s.put(12)).toMatchObject({ ok: false, reason: "raw_allowance" });
    await setRawAllowance(admin.actor, s.w.id, 15);
    expect(await rawAllowanceOf(s.w.id)).toBe(15);
    for (let i = 12; i < 15; i++) expect((await s.put(i)).ok).toBe(true);
    expect(await s.put(15)).toMatchObject({ ok: false, reason: "raw_allowance" });
    expect(await s.notices()).toHaveLength(2);
    // Back to the default: far above, writes pass.
    await setRawAllowance(admin.actor, s.w.id, null);
    expect(await rawAllowanceOf(s.w.id)).toBe(100_000);
    expect((await s.put(15)).ok).toBe(true);
    expect(await s.live()).toBe(16);
    // Only whole numbers in the range, only an Installation Admin.
    await expect(setRawAllowance(admin.actor, s.w.id, 3)).rejects.toThrow(/whole number/);
    await expect(setRawAllowance(admin.actor, s.w.id, 12.5)).rejects.toThrow(/whole number/);
    await expect(setRawAllowance({ personId: s.owner, signedInAt: admin.actor.signedInAt }, s.w.id, 50)).rejects.toThrow();
    const { data: ws } = await db().from("workspaces").select("raw_allowance").eq("id", s.w.id).single();
    expect(ws?.raw_allowance).toBeNull();
  });

  it("takes the plan's Metrics into account, 2000 for each, never below 100000", async () => {
    const s = await setup(null);
    expect(await rawAllowanceOf(s.w.id)).toBe(100_000);
    await db().from("workspace_limits").upsert({ workspace_id: s.w.id, metrics: 200, label: "Big", set_by: "installation_admin" });
    expect(await rawAllowanceOf(s.w.id)).toBe(400_000);
    await db().from("workspace_limits").upsert({ workspace_id: s.w.id, metrics: 10, label: "Small", set_by: "installation_admin" });
    expect(await rawAllowanceOf(s.w.id)).toBe(100_000);
    await db().from("workspace_limits").delete().eq("workspace_id", s.w.id);
  });

  it("lets no more than the allowance through when many writes arrive at the last rows at once", async () => {
    const s = await setup(20);
    for (let i = 0; i < 18; i++) expect((await s.put(i)).ok).toBe(true);
    const results = await Promise.all(Array.from({ length: 10 }, (_, k) => s.put(18 + k)));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok && r.reason === "raw_allowance")).toHaveLength(8);
    expect(await s.live()).toBe(20);
    expect(await s.notices()).toHaveLength(1);
  });

  it("does not refuse a write that adds no row on balance (a fold makes room)", async () => {
    const s = await setup(12);
    await db().from("metrics").update({ raw_keep_newest: 2 }).eq("id", s.m.id);
    // One period takes many values: the fold keeps it to a few rows, so the allowance is never reached by it.
    for (let v = 1; v <= 30; v++) expect((await s.put(0, v)).ok, `value ${v}`).toBe(true);
    expect(await s.live()).toBeLessThanOrEqual(12);
  });

  it("answers a Correction into an empty period in plain words and tells the Owners once", async () => {
    const s = await setup(12);
    for (let i = 0; i < 12; i++) expect((await s.put(i)).ok).toBe(true);
    await expect(addCorrectedValue({ workspaceId: s.w.id, metricId: s.m.id, period: periodAt(12) }, 5, s.owner, true)).rejects.toThrow(RAW_ALLOWANCE_WORDS);
    expect(await s.live()).toBe(12);
    expect(await s.notices()).toHaveLength(1);
  });

  it("does not keep a call with only allowance refusals as settled: the batch says untouched", async () => {
    const s = await setup(12);
    for (let i = 0; i < 12; i++) expect((await s.put(i)).ok).toBe(true);
    const r = await submitObservations(s.actor, [{ metric: s.m.slug, value: 1, period: periodAt(12) }, { metric: s.m.slug, value: 2, period: periodAt(13) }]);
    expect(r.results.every((x) => x.status === "refused" && x.code === "raw_allowance")).toBe(true);
    expect(r.untouched).toBe(true);
  });

  it("says a table refused whole by the allowance is untouched, and a table where one cell was recorded is not", async () => {
    const s = await setup(12);
    for (let i = 0; i < 11; i++) expect((await s.put(i)).ok).toBe(true);
    const row = (i: number) => ({ period: periodAt(i), values: [i + 1] });
    const mixed = await submitValueTable(s.actor, { metrics: [s.m.slug], rows: [row(11), row(12)] });
    expect(mixed.results.map((x) => x.status)).toEqual(["refused", "recorded"]);
    expect(mixed.untouched).toBe(false);
    const whole = await submitValueTable(s.actor, { metrics: [s.m.slug], rows: [row(13), row(14)] });
    expect(whole.results.every((x) => x.status === "refused" && x.code === "raw_allowance")).toBe(true);
    expect(whole.untouched).toBe(true);
  });

  it("measures a sealed Raw Record (the number the spec records)", async () => {
    const s = await setup(null);
    expect((await s.put(0, 1234567.89)).ok).toBe(true);
    const { data } = await db().from("raw_records").select("value, value_sealed").eq("workspace_id", s.w.id);
    const opened1 = await opened("raw_records", s.w.id, data ?? []);
    const sealed = (data ?? [])[0]?.value_sealed as string | null;
    console.info("sealed Raw Record value text length:", sealed?.length ?? "plain", "opened:", opened1[0]?.value);
    expect(sealed === null || sealed.length < 200).toBe(true);
  });
});
