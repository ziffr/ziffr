// A table of values against the real database (spec 0082, #1731; GLOSSARY: Access Key, In-period Aggregation): each cell is
// answered on its own with its place, a Metric the creator does not see answers as one that does not exist, a table that
// cannot be read records nothing, and a key without the scope is refused.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { submitValueTable } from "./api-value-table";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import type { SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const ago = (n: number) => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -n);

async function shop() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const over = { submission_rule: "overwrite" as const, sources: ["web_form" as const, "api" as const] };
  const orders = await w.metric(ben, over);
  const refunds = await w.metric(ben, { ...over, submission_rule: "reject" });
  const hidden = await w.metric(sara, over);
  await w.token(orders.id, ben);
  await w.token(refunds.id, ben);
  const key = async (scopes: ("metrics:read" | "values:submit")[] = ["metrics:read", "values:submit"]) => {
    const { secret } = await createAccessKey(w.actor(ben), { name: "Table import", scopes, expiresOn: inDays(30) });
    return (await actorForKey(secret)) as KeyActor;
  };
  return { orders, refunds, hidden, key };
}

const periodsOf = async (metricId: number) => ((await db().from("observations").select("period_start").eq("metric_id", metricId).order("period_start")).data ?? []).map((o) => o.period_start);

describe("a table of values", () => {
  it("answers each cell with its place; a refused, hidden or missing one stops no other", async () => {
    const { orders, refunds, hidden, key } = await shop();
    const { results } = await submitValueTable(await key(), {
      metrics: [orders.slug, refunds.slug, hidden.slug, "no-such-metric"],
      rows: [
        { period: ago(2), values: [1, 2, 3, 4] },
        { period: ago(1), values: [5, null, 6, 7] },
      ],
    }, quiet());
    expect(results.map((r) => [r.row, r.column, r.status])).toEqual([[0, 0, "recorded"], [0, 1, "recorded"], [0, 2, "refused"], [0, 3, "refused"], [1, 0, "recorded"], [1, 2, "refused"], [1, 3, "refused"]]);
    // Hidden and absent are one answer.
    const [h, a] = [results[2]!, results[3]!];
    expect(h.status === "refused" && a.status === "refused" && [h.code, a.code]).toEqual(["not_found", "not_found"]);
    expect(h.detail).toBe(a.detail);
    expect(await periodsOf(orders.id)).toEqual([ago(2), ago(1)]);
    expect(await periodsOf(hidden.id)).toEqual([]);
  });

  it("applies the Metric's rule to each cell: a second value for a period that rejects it is refused", async () => {
    const { refunds, key } = await shop();
    const actor = await key();
    await submitValueTable(actor, { metrics: [refunds.slug], rows: [{ period: ago(1), values: [1] }] }, quiet());
    const { results } = await submitValueTable(actor, { metrics: [refunds.slug], rows: [{ period: ago(1), values: [9] }, { period: ago(2), values: [8] }] }, quiet());
    expect(results.map((r) => r.status)).toEqual(["refused", "recorded"]);
    expect(await periodsOf(refunds.id)).toEqual([ago(2), ago(1)]);
  });

  it("refuses a table that cannot be read whole, and records nothing", async () => {
    const { orders, key } = await shop();
    const actor = await key();
    const bad = [
      { metrics: [orders.slug, orders.slug], rows: [{ period: ago(1), values: [1, 2] }] },
      { metrics: [orders.slug], rows: [{ period: ago(1), values: [1] }, { period: ago(1), values: [2] }] },
      { metrics: [orders.slug], rows: [{ period: "last", values: [1] }] },
      { metrics: [orders.slug], rows: [{ period: ago(1), values: [1, 2] }] },
      { metrics: [orders.slug], rows: [{ period: ago(1), values: [null] }] },
    ];
    for (const table of bad) await expect(submitValueTable(actor, table, quiet())).rejects.toThrow();
    expect(await periodsOf(orders.id)).toEqual([]);
  });

  it("refuses a key without the scope", async () => {
    const { orders, key } = await shop();
    await expect(submitValueTable(await key(["metrics:read"]), { metrics: [orders.slug], rows: [{ period: ago(1), values: [1] }] }, quiet())).rejects.toThrow();
  });
});
