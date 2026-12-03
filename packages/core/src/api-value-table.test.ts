// A table of values: what is refused before anything is read or written (spec 0082, #1731). No database: every case stops first.
import { describe, expect, it } from "vitest";
import { cellsOf, submitValueTable, TableRefused, TABLE_CELLS_MAX, TABLE_COLUMNS_MAX } from "./api-value-table";

const actor = { workspaceId: "w", personId: "p", key: { id: "1", scopes: ["values:submit"] } } as never;
const day = (n: number) => new Date(Date.UTC(2020, 0, 1 + n)).toISOString().slice(0, 10);

describe("submitValueTable before it writes", () => {
  it("refuses a key without the scope", async () => {
    await expect(submitValueTable({ workspaceId: "w", personId: "p", key: { id: "1", scopes: ["metrics:read"] } } as never, { metrics: ["a"], rows: [{ period: day(0), values: [1] }] })).rejects.toThrow();
  });
  it("refuses shapes and sizes whole", async () => {
    const one = { period: day(0), values: [1] };
    const cases: [unknown, RegExp][] = [
      [null, /Metrics and the rows/],
      [{ metrics: [], rows: [one] }, /Name 1 to/],
      [{ metrics: Array.from({ length: TABLE_COLUMNS_MAX + 1 }, (_, i) => `m${i}`), rows: [one] }, /Name 1 to/],
      [{ metrics: ["a", "a"], rows: [{ period: day(0), values: [1, 2] }] }, /once/],
      [{ metrics: ["a"], rows: [] }, /rows/],
      [{ metrics: ["a"], rows: [{ period: "2020-02-30", values: [1] }] }, /Row 1/],
      [{ metrics: ["a"], rows: [one, one] }, /twice/],
      [{ metrics: ["a"], rows: [{ period: day(0), values: [1, 2] }] }, /Row 1/],
      [{ metrics: ["a"], rows: [{ period: day(0), values: [null] }] }, /no value/],
      [{ metrics: ["a"], rows: Array.from({ length: TABLE_CELLS_MAX + 1 }, (_, i) => ({ period: day(i), values: [1] })) }, /rows|at most/],
    ];
    for (const [table, why] of cases) await expect(submitValueTable(actor, table as never)).rejects.toThrow(why);
  });
});

describe("a table that cannot be read", () => {
  it("is a TableRefused, which the route answers 422", () => {
    expect(() => cellsOf({ metrics: ["a", "a"], rows: [{ period: day(0), values: [1, 2] }] })).toThrow(TableRefused);
    expect(() => cellsOf({ metrics: ["a"], rows: [{ period: day(0), values: [1] }, { period: day(0), values: [2] }] })).toThrow(TableRefused);
    expect(() => cellsOf({ metrics: ["a"], rows: Array.from({ length: TABLE_CELLS_MAX + 1 }, (_, i) => ({ period: day(i), values: [1] })) })).toThrow(TableRefused);
  });
});
