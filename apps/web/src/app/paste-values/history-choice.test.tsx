// Record as history on Paste values (spec 0026; GLOSSARY: Import): the box for all of them ticks only what is offered.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HistoryChoice, withAll } from "./history-choice";

const html = (metrics: { id: number; name: string }[], chosen: number[]) =>
  renderToStaticMarkup(<HistoryChoice metrics={metrics} chosen={new Set(chosen)} disabled={false} onChange={() => {}} />);
const two = [{ id: 1, name: "Revenue" }, { id: 2, name: "Signups" }];

describe("withAll", () => {
  it("ticks and unticks the offered Metrics and leaves other choices alone", () => {
    expect([...withAll(new Set([9]), [1, 2], true)].sort()).toEqual([1, 2, 9]);
    expect([...withAll(new Set([1, 2, 9]), [1, 2], false)]).toEqual([9]);
  });
});

describe("HistoryChoice", () => {
  it("offers all of them at once only with more than one", () => {
    expect(html(two, [])).toContain("All 2 Metrics below");
    expect(html(two.slice(0, 1), [])).not.toContain("Metrics below");
  });

  it("ticks the box for all only when each is ticked", () => {
    expect(html(two, [1]).match(/checked=""/g)).toHaveLength(1);
    expect(html(two, [1, 2]).match(/checked=""/g)).toHaveLength(3);
  });
});
