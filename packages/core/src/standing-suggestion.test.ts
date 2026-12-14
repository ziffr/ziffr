// What the Analysis Canvas suggests as Peers (GLOSSARY: Peers, Total; issue #2843).
import { describe, expect, it } from "vitest";
import { suggestPeers } from "./standing-suggestion";
import type { Metric } from "./types";

const metric = (id: number, over: Partial<Metric> = {}) => ({ id, slug: `m${id}`, unit: "€", unit_position: "prefix", format: "number", polarity: "higher", formula: null, ...over }) as Metric;

describe("the suggested Peers", () => {
  it("ticks three or more of one kind, and nothing below that", () => {
    expect(suggestPeers([metric(1), metric(2), metric(3, { unit: "%" })]).ticked).toEqual([]);
    expect(suggestPeers([metric(1), metric(2), metric(3, { unit: "%" }), metric(4)]).ticked).toEqual([1, 2, 4]);
    expect(suggestPeers([1, 2, 3].map((i) => metric(i, { polarity: "target" }))).ticked).toEqual([]);
  });

  it("never ticks a Metric calculated from the others: a Total, a formula through another Metric, offered inputs", () => {
    const total = metric(4, { formula: "{m1} + {m2} + {m3}", total: { targets: "own", open: true } });
    expect(suggestPeers([total, metric(1), metric(2), metric(3)])).toEqual({ ticked: [1, 2, 3], calculated: [4] });
    const between = metric(9, { formula: "{m1} * 2" });
    const through = metric(5, { formula: "{m9} + 1" });
    expect(suggestPeers([through, metric(1), metric(2), metric(3)], [through, between, metric(1), metric(2), metric(3)]).calculated).toEqual([5]);
    const offered = metric(6, { offered_inputs: [{ metric: 1, offer: "a" }] });
    expect(suggestPeers([offered, metric(1), metric(2), metric(3)]).calculated).toEqual([6]);
  });

  it("keeps a calculated Metric whose inputs are not among the others, such as two Totals side by side", () => {
    const totals = [1, 2, 3].map((i) => metric(i, { formula: `{part${i}}` }));
    expect(suggestPeers(totals)).toEqual({ ticked: [1, 2, 3], calculated: [] });
  });
});
