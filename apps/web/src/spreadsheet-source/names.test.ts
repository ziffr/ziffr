/**
 * Names on the `Ziffr` tab (spec 0147, "Names on the Ziffr tab"): which Metric a written name stands for, and that a
 * mapped Place holds on to the Metric, not to its name.
 */
import type { NameMatch, NamePairing, PlaceMetric } from "@ziffr/core/spreadsheet-source";
import { beforeAll, describe, expect, it } from "vitest";

<<<<<<< HEAD
import { reader } from "./corpus";
=======
import { BUILT, WAITING, reader } from "./corpus";
>>>>>>> origin/main

const metric = (id: number, name: string, ...otherNames: string[]): PlaceMetric => ({ id, name, otherNames });
const one = (metricId: number): NameMatch => ({ kind: "metric", metricId });
const unknown: NameMatch = { kind: "unknown" };

const REVENUE = metric(11, "Net revenue", "Umsatz", "Sales");
const CASH = metric(12, "Cash");

const cases: [string, string, PlaceMetric[], NamePairing[], NameMatch][] = [
  ["the displayed name", "Net revenue", [REVENUE, CASH], [], one(11)],
  ["an Other Name", "Umsatz", [REVENUE, CASH], [], one(11)],
  ["case and extra spaces", "  NET \u00a0 Revenue ", [REVENUE, CASH], [], one(11)],
  ["an id", "11", [REVENUE, CASH], [], unknown],
  ["a slug", "net-revenue", [REVENUE, CASH], [], unknown],
  ["a rename after pairing", "Net revenue", [metric(11, "Turnover"), CASH], [{ name: "Net revenue", metricId: 11 }], one(11)],
  ["the old name taken by another Metric", "Cash", [metric(12, "Bank"), metric(13, "Cash")], [{ name: "cash", metricId: 12 }], one(12)],
  ["a pairing with a Metric the person may not submit", "Old name", [CASH], [{ name: "Old name", metricId: 11 }], unknown],
  ["two Metrics with one name", "Cash", [CASH, metric(13, "cash")], [], { kind: "ambiguous", metricIds: [12, 13] }],
  ["an Other Name equal to another's name", "Sales", [REVENUE, metric(14, "Sales")], [], { kind: "ambiguous", metricIds: [11, 14] }],
  ["an ambiguous name once answered", "Sales", [REVENUE, metric(14, "Sales")], [{ name: "Sales", metricId: 14 }], one(14)],
];

<<<<<<< HEAD
describe("names on the Ziffr tab", () => {
=======
describe.skipIf(!BUILT)(`names on the Ziffr tab${WAITING}`, () => {
>>>>>>> origin/main
  let api: Awaited<ReturnType<typeof reader>>;
  beforeAll(async () => {
    api = await reader();
  });

  it.each(cases)("%s", (_, name, metrics, pairings, expected) => {
    const result = api.matchName(name, metrics, pairings);
    if (result.kind === "ambiguous") result.metricIds.sort((a, b) => a - b);
    expect(result).toEqual(expected);
  });
});
