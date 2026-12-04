import { describe, expect, it } from "vitest";
import { reverseFromParam, sortFromParam, sortRows, type SortRow } from "./metric-sort";

const row = (createdOrder: number, name: string, extra: Partial<SortRow> = {}): SortRow => ({ createdOrder, name, latest: null, off: false, due: null, ...extra });
const names = (rows: SortRow[]) => rows.map((r) => r.name);

describe("the Metrics list's order", () => {
  it("takes only known words from the address", () => {
    expect(sortFromParam("due")).toBe("due");
    expect(sortFromParam(["name", "due"])).toBe("name");
    expect(sortFromParam("; drop table")).toBe("created");
    expect(sortFromParam(undefined)).toBe("created");
    expect(reverseFromParam("reverse")).toBe(true);
    expect(reverseFromParam("x")).toBe(false);
  });
  it("keeps creation order by default and turns it round for newest", () => {
    const rows = [row(2, "b"), row(1, "a"), row(3, "c")];
    expect(names(sortRows(rows, "created"))).toEqual(["a", "b", "c"]);
    expect(names(sortRows(rows, "newest"))).toEqual(["c", "b", "a"]);
  });
  it("sorts by name without regard to case", () => {
    expect(names(sortRows([row(1, "beta"), row(2, "Alpha"), row(3, "gamma")], "name"))).toEqual(["Alpha", "beta", "gamma"]);
  });
  it("puts the latest value first and Metrics without values last", () => {
    const rows = [row(1, "none"), row(2, "old", { latest: "2026-01-01" }), row(3, "new", { latest: "2026-12-01" })];
    expect(names(sortRows(rows, "updated"))).toEqual(["new", "old", "none"]);
  });
  it("puts late first, then the soonest, then none", () => {
    const rows = [row(1, "none"), row(2, "later", { due: { date: "2026-12-20", late: false } }), row(3, "late", { due: { date: "2026-12-01", late: true } }), row(4, "soon", { due: { date: "2026-12-05", late: false } }), row(5, "later-late", { due: { date: "2026-12-03", late: true } })];
    expect(names(sortRows(rows, "due"))).toEqual(["late", "later-late", "soon", "later", "none"]);
  });
  it("puts Metrics off target first and keeps creation order among equals", () => {
    const rows = [row(1, "a"), row(2, "b", { off: true }), row(3, "c"), row(4, "d", { off: true })];
    expect(names(sortRows(rows, "off"))).toEqual(["b", "d", "a", "c"]);
  });
  it("reverses, and leaves the input alone", () => {
    const rows = [row(1, "a"), row(2, "b"), row(3, "c")];
    expect(names(sortRows(rows, "name", true))).toEqual(["c", "b", "a"]);
    expect(names(rows)).toEqual(["a", "b", "c"]);
  });
});
