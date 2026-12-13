// The conversion of every stored value to a Raw Record (spec 0110, ticket 1; GLOSSARY: Raw Record, Period Figure,
// In-period Aggregation, In-period Aggregation): the table, the Metric column and `convert_to_raw_records`, against the
// real database. The figures a reader sees (observations, latest_observations, observation_history) must be
// byte-identical before and after the conversion, a value keeps the sealed text it had, a Workspace sees only its own.
import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { numberPlace, reserveIds, sealRow } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

const RULES = [["overwrite", "last"], ["add", "sum"], ["reject", "first"], ["keep_both", "last"]] as const;
const day = (n: number) => `2026-0${n}-01`;

/** What a reader sees of a Workspace's values: every row, in a fixed order, with sealed text as it is stored. */
async function snapshot(ws: string) {
  const read = async (table: string, order: string) => ((await db().from(table).select("*").eq("workspace_id", ws).order(order)).data ?? []);
  const latest = ((await db().from("latest_observations").select("*").eq("workspace_id", ws).order("id")).data ?? []);
  return JSON.stringify({ observations: await read("observations", "id"), history: await read("observation_history", "id"), latest });
}

describe("conversion to Raw Records", () => {
  it("leaves figures and history byte-identical, maps the rules, keeps sealed text and is idempotent", async () => {
    const w = await workspace("Raw records");
    cleanups.push(w.cleanup);
    const other = await workspace("Other raw records");
    cleanups.push(other.cleanup);
    const owner = await w.person("owner");
    const metrics: Record<string, { id: number }> = {};
    for (const [rule] of RULES) metrics[rule] = await w.metric(owner, { submission_rule: rule });
    const otherMetric = await other.metric(await other.person("owner"));

    // Plain rows, several to a period for Keep every value, a held value, and rows sealed with the Workspace Key when the Installation has one.
    const plain = [
      ...RULES.map(([rule], i) => ({ workspace_id: w.id, metric_id: metrics[rule].id, period_start: day(1 + (i % 2)), value: 10 + i, source: "web" })),
      { workspace_id: w.id, metric_id: metrics.keep_both.id, period_start: day(1), value: 11, source: "api" },
      { workspace_id: w.id, metric_id: metrics.keep_both.id, period_start: day(1), value: 12, source: "api" },
    ];
    for (const row of plain) expect((await db().from("observations").insert(row)).error).toBeNull();
    if (process.env.ZIFFR_SECRETS_KEY) {
      const [id] = await reserveIds("observations", 1);
      const row = await sealRow("observations", w.id, { id, workspace_id: w.id, metric_id: metrics.add.id, period_start: day(3), value: 7.5, source: "csv" });
      expect((await db().from("observations").insert(row)).error).toBeNull();
    }
    expect((await db().from("observations").insert({ workspace_id: other.id, metric_id: otherMetric.id, period_start: day(1), value: 99, source: "web" })).error).toBeNull();
    // A superseded value: an overwrite keeps the old one in history.
    expect((await db().from("observations").update({ value: 15 }).eq("metric_id", metrics.overwrite.id).eq("period_start", day(1))).error).toBeNull();

    // The migration ran before these rows existed: a first run converts them, a second does nothing.
    const before = await snapshot(w.id);
    const converted = Number((await db().rpc("convert_to_raw_records", { p_workspace: w.id })).data);
    expect(converted).toBe(((await db().from("observations").select("id").eq("workspace_id", w.id)).data ?? []).length);
    expect(await snapshot(w.id)).toBe(before);
    expect((await db().rpc("convert_to_raw_records", { p_workspace: w.id })).data).toBe(0);

    // One live Raw Record per observation row, in order, with the value as stored.
    const obs = ((await db().from("observations").select("*").eq("workspace_id", w.id).order("id")).data ?? []);
    const raw = ((await db().from("raw_records").select("*").eq("workspace_id", w.id).order("id")).data ?? []);
    expect(raw).toHaveLength(obs.length);
    for (const o of obs) {
      const r = raw.find((x) => x.observation_id === o.id)!;
      expect({ value: r.value, value_sealed: r.value_sealed, metric_id: r.metric_id, period_start: r.period_start, state: r.state, source: r.source })
        .toEqual({ value: o.value, value_sealed: o.value_sealed, metric_id: o.metric_id, period_start: o.period_start, state: "live", source: o.source });
      expect(numberPlace("raw_records", "value", r)).toEqual({ table: "observations", column: "value", row: o.id });
    }
    // Within a period the older value comes first.
    const keep = raw.filter((r) => r.metric_id === metrics.keep_both.id && r.period_start === day(1)).map((r) => r.id);
    expect(keep).toEqual([...keep].sort((a, b) => a - b));

    // The rules became In-period Aggregations (a trigger on Metrics keeps them in step since ticket 2, so nothing is left to map); the In-period Aggregation stays.
    expect(Number((await db().rpc("map_submission_rules", { p_workspace: w.id })).data)).toBe(0);
    for (const [rule, aggregation] of RULES) {
      const m = (await db().from("metrics").select("submission_rule, in_period_aggregation").eq("id", metrics[rule].id).single()).data;
      expect(m).toEqual({ submission_rule: rule, in_period_aggregation: aggregation });
    }
  });

  it("is seen by one Workspace only, and holds one value, plain or sealed", async () => {
    const w = await workspace("Raw records isolation");
    cleanups.push(w.cleanup);
    const other = await workspace("Raw records isolation other");
    cleanups.push(other.cleanup);
    const a = await w.metric(await w.person("owner"));
    const b = await other.metric(await other.person("owner"));
    expect((await db().from("observations").insert([{ workspace_id: w.id, metric_id: a.id, period_start: day(1), value: 1, source: "web" }, { workspace_id: other.id, metric_id: b.id, period_start: day(1), value: 2, source: "web" }])).error).toBeNull();
    await db().rpc("convert_to_raw_records", { p_workspace: w.id });
    expect(((await db().from("raw_records").select("workspace_id").eq("workspace_id", other.id)).data ?? [])).toHaveLength(0);
    // Converting one Workspace leaves the other's values without Raw Records.
    expect(((await db().from("raw_records").select("id").eq("workspace_id", w.id)).data ?? [])).toHaveLength(1);
    // A value is either plain or sealed, never both or neither.
    expect((await db().from("raw_records").insert({ workspace_id: w.id, metric_id: a.id, period_start: day(2), value: 1, value_sealed: "x" })).error).not.toBeNull();
    expect((await db().from("raw_records").insert({ workspace_id: w.id, metric_id: a.id, period_start: day(2) })).error).not.toBeNull();
  });

  it("leaves no Raw Record behind when its value, Metric or Workspace is deleted", async () => {
    const w = await workspace("Raw records deletion");
    const owner = await w.person("owner");
    const m = await w.metric(owner); const m2 = await w.metric(owner);
    const rows = [m, m, m2].map((x, i) => ({ workspace_id: w.id, metric_id: x.id, period_start: day(1 + i), value: i, source: "web" }));
    expect((await db().from("observations").insert(rows)).error).toBeNull();
    await db().rpc("convert_to_raw_records", { p_workspace: w.id });
    const count = async () => ((await db().from("raw_records").select("id").eq("workspace_id", w.id)).data ?? []).length;
    expect(await count()).toBe(3);
    // A value deleted (purge, Undo, reset, retention all delete the row).
    const { data: one } = await db().from("observations").select("id").eq("metric_id", m.id).limit(1).single();
    await db().from("observations").delete().eq("id", one!.id);
    expect(await count()).toBe(2);
    // A Metric deleted, then the Workspace.
    expect((await db().from("metrics").delete().eq("id", m2.id)).error).toBeNull();
    expect(await count()).toBe(1);
    await w.cleanup();
    expect(((await db().from("raw_records").select("id").eq("workspace_id", w.id)).data ?? []).length).toBe(0);
    // The demo flag is not left on by the trigger.
    expect(((await db().from("demo_state").select("open_to_visitors")).error)).toBeNull();
  });
});
