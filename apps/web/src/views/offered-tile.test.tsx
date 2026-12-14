// The tile of an Offered Metric (spec 0100 ticket 12): its name links to the Metric's page only when the core marked the tile for a member for themselves.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { OfferedMetric } from "@ziffr/core/offered-metrics";
import { OfferedTileBody } from "./offered-tile";

const metric = { id: 7, name: "ARR", description: "", unit: "$", unit_position: "after", format: "number", decimals: 0, period: "month", polarity: "higher", target_min: null, target_max: null, source_workspace_name: "Alder", owner_name: null, breakdowns: {}, series: [{ period: "2026-01-01", value: 10 }] } as OfferedMetric;
const style = sampleCanvasData("v", "1,234.5").numberStyle;

describe("an Offered Metric tile", () => {
  it("links its name to the page for a member, names the source, and never links without the mark", () => {
    const linked = renderToStaticMarkup(<OfferedTileBody tile={{ state: "available", metric, page: true }} numberStyle={style} />);
    expect(linked).toContain('href="/metrics/offered/7"');
    expect(linked).toContain("Offered by Alder");
    const plain = renderToStaticMarkup(<OfferedTileBody tile={{ state: "available", metric }} numberStyle={style} />);
    expect(plain).not.toContain("href=");
    expect(plain).toContain("ARR");
  });
});
