// The Dashboard card's layout picture (GLOSSARY: Dashboard, Widget): every mark is a stroked line, never a filled shape,
// and the picture is hidden from screen readers.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { thumbnailBlocks } from "@ziffr/core/dashboard-thumbnail-geometry";
import { DashboardThumbnail } from "./dashboard-thumbnail";

const BLOCKS = thumbnailBlocks(["number", "line", "table", "note"].map((template, i) => ({ template, x: i * 3, y: 0, w: 3, h: 4 })));

describe("DashboardThumbnail", () => {
  it("fills only the tiles, never a mark", () => {
    const html = renderToStaticMarkup(<DashboardThumbnail blocks={BLOCKS} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("<polyline");
    expect(html).not.toContain("fill-");
    expect([...html.matchAll(/fill="([^"]+)"/g)].map((m) => m[1]).sort()).toEqual([...BLOCKS.map(() => "none"), ...BLOCKS.map(() => "var(--card)")].sort());
  });
});
