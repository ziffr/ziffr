// The What changed view (spec 0126): arrow and word, link, value, steady count, 44 px rows, text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WhatChangedFacts } from "@ziffr/core/what-changed-rank";
import { WhatChanged, WhatChangedFactsView } from "./what-changed";

const row = { id: 1, slug: "sign-ups", name: "<img src=x onerror=alert(1)>", direction: "up" as const, tone: "good" as const, value: 42, period: "2026-12-14", unit: { decimals: 0, unit: "", unit_position: "after" as const }, phrase: "highest in 14 months", distance: 2, trend: [1, 2, 3, 5] };
const style = { decimal: ".", thousands: "," } as never;

describe("WhatChangedFactsView", () => {
  it("shows the arrow and the word, the phrase, the link and the steady count, as text", () => {
    const facts: WhatChangedFacts = { rows: [row], more: 0, steady: 3, told: 0, young: 0 };
    const html = renderToStaticMarkup(<WhatChangedFactsView facts={facts} style={style} />);
    expect(html).toContain("↑");
    expect(html).toContain(">up<");
    expect(html).toContain("highest in 14 months");
    expect(html).toContain('href="/metrics/sign-ups"');
    expect(html).toContain("3 are steady");
    expect(html).toContain("min-h-11");
    expect(html).not.toContain("<img");
  });
  it("says so when nothing moved", () => {
    const html = renderToStaticMarkup(<WhatChangedFactsView facts={{ rows: [], more: 0, steady: 0, told: 0, young: 0 }} style={style} />);
    expect(html).toContain("Nothing has moved");
  });
  it("says plainly when there are too many to rank now", () => {
    const html = renderToStaticMarkup(<WhatChangedFactsView facts={{ rows: [], more: 0, steady: 0, told: 0, young: 0, busy: true }} style={style} />);
    expect(html).toContain("Too many to sort right now");
  });
});

// A View Link, Snapshot or deck draws from the data it carries: a value awaiting Approval and the period under way never count, and "today" is the data's own day.
describe("WhatChanged from carried data", () => {
  const metric = { id: 7, slug: "sales", name: "Sales", kind: "number", period: "month", polarity: "up_good", decimals: 0, unit: "", unit_position: "after", hidden_from_lists: false, archived_at: null, inputs_withheld: false };
  const months = ["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01"];
  const base = [10, 11, 10, 12, 11, 10, 11, 12, 11].map((value, i) => ({ period: months[i], value }));
  const draw = (extra: Record<string, unknown>, series: { period: string; value: number }[]) =>
    renderToStaticMarkup(<WhatChanged widget={{ metric_ids: [7], settings: { changeWindow: "since", changeSince: "2026-10-01" } }} data={{ metrics: [metric], series: { sales: series }, yearStart: 1, numberStyle: style, pending: {}, ...extra } as never} />);
  it("leaves out a value that waits for Approval", () => {
    const html = draw({ today: "2026-11-15", pending: { 7: ["2026-10-01"] } }, [...base, { period: "2026-10-01", value: 900 }]);
    expect(html).not.toContain("900");
    expect(html).toContain("Nothing has moved");
  });
  it("uses the data's own day, not the day it is looked at, and drops the period under way", () => {
    const html = draw({ today: "2026-10-20" }, [...base, { period: "2026-10-01", value: 900 }]);
    expect(html).not.toContain("900");
  });
  it("shows a final value that moved", () => {
    const html = draw({ today: "2026-11-15" }, [...base, { period: "2026-10-01", value: 900 }]);
    expect(html).toContain("900");
  });
});
