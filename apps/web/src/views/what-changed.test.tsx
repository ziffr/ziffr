// The What changed view (spec 0126): arrow and word, link, value, steady count, 44 px rows, text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WhatChangedFacts } from "@ziffr/core/what-changed-rank";
import { WhatChangedFactsView } from "./what-changed";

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
    expect(html).toContain("Too many to rank right now");
  });
});
