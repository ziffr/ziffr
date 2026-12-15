// Which Analyze layout is drawn (ticket #3180): the usual one unless the Installation chose the new one; never both.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./screen", () => ({ AnalyzeScreen: () => <p data-layout="new">new layout</p> }));
vi.mock("./legacy/screen", () => ({ AnalyzeScreen: () => <p data-layout="usual">usual layout</p> }));
import { AnalyzeLayout } from "./layout-choice";

const props = { data: {} as never, demo: false, onCanvas: [], offeredIds: [], writes: false, explained: null, open: false, headsUp: null };

describe("the Analyze layout switch", () => {
  it("off shows the usual layout and not the new one", () => {
    const html = renderToStaticMarkup(<AnalyzeLayout newLayout={false} {...props} />);
    expect(html).toContain('data-layout="usual"');
    expect(html).not.toContain('data-layout="new"');
  });
  it("on shows the new layout and not the usual one", () => {
    const html = renderToStaticMarkup(<AnalyzeLayout newLayout {...props} />);
    expect(html).toContain('data-layout="new"');
    expect(html).not.toContain('data-layout="usual"');
  });
});
