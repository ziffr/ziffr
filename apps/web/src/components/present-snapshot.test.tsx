// A Snapshot as slides (spec 0139; GLOSSARY: Snapshot, Present): "View as slides" opens on the first slide, one part each.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PresentDashboard } from "./present-dashboard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/components/widget-frame", () => ({ WidgetFrame: ({ widget }: { widget: { id: number } }) => <p>part {widget.id}</p> }));
vi.mock("@/components/missing-box", () => ({ MissingBox: () => null }));
vi.mock("@/components/theme-scope", () => ({ ThemeScope: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/brand-bar", () => ({ BrandBar: () => null }));
vi.mock("@/components/judgement-line", () => ({ WidgetsJudgementLine: () => null }));

const widgets = [{ id: 1, x: 0, y: 0, w: 6, h: 4 }, { id: 2, x: 6, y: 0, w: 6, h: 4 }] as never;
const data = { themes: [] } as never;

describe("a Snapshot as slides", () => {
  it("shows one part at a time, starting with the first", () => {
    const html = renderToStaticMarkup(<PresentDashboard dashboard={{ id: 1, name: "Month", theme_id: null, font_set: null } as never} data={data} widgets={widgets} start={0} snapshot={{ id: 3, title: "October 2026", missing: null }} />);
    expect(html).toContain("part 1");
    expect(html).not.toContain("part 2");
    expect(html).toContain("1 / 2");
  });
});
