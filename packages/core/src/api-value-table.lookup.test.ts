// A table of values: a Metric that is hidden or missing costs one lookup per column, the same as each other (spec 0082, #1731).
import { describe, expect, it, vi } from "vitest";

const submit = vi.hoisted(() => vi.fn());
vi.mock("./api-submissions", () => ({ submitObservations: submit, resumedResults: (progress: { done?: unknown[] } | undefined, max: number) => (Array.isArray(progress?.done) ? progress.done.slice(0, max) : []) }));
import { submitValueTable } from "./api-value-table";

const actor = { workspaceId: "w", personId: "p", key: { id: "1", scopes: ["values:submit"] } } as never;
const day = (n: number) => new Date(Date.UTC(2020, 0, 1 + n)).toISOString().slice(0, 10);

describe("submitValueTable lookups", () => {
  it("looks a not_found Metric up once and answers its other cells the same", async () => {
    submit.mockImplementation(async (_a: unknown, items: { metric: string }[]) => ({
      untouched: items[0]!.metric === "gone",
      results: [items[0]!.metric === "gone" ? { metric: "gone", status: "refused", code: "not_found", detail: "Not found." } : { metric: items[0]!.metric, status: "recorded", detail: "ok" }],
    }));
    const rows = Array.from({ length: 5 }, (_, i) => ({ period: day(i), values: [1, 2] }));
    const { results } = await submitValueTable(actor, { metrics: ["gone", "here"], rows });
    expect(submit.mock.calls.filter((c) => c[1][0].metric === "gone")).toHaveLength(1);
    expect(submit.mock.calls.filter((c) => c[1][0].metric === "here")).toHaveLength(5);
    const gone = results.filter((r) => r.column === 0);
    expect(gone).toHaveLength(5);
    for (const r of gone) expect(r).toMatchObject({ metric: "gone", status: "refused", code: "not_found", detail: "Not found." });
    expect(gone.map((r) => r.row)).toEqual([0, 1, 2, 3, 4]);
  });
});
