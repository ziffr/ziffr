// @vitest-environment node
// The Dashboards list as cards and as a list (GLOSSARY: Dashboard): the list says and offers all a card does, without the
// picture, and only the two known cookie values are read.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("sonner", () => ({ toast: { success() {}, error() {}, info() {} } }));
vi.mock("@/app/pin-actions", () => ({ pinDashboard: async () => ({}), unpinDashboard: async () => ({}), reorderPinned: async () => ({}) }));
import { dashboardsViewOf } from "@/lib/layout-cookie";
import { DashboardItems, type DashboardItem } from "./dashboard-items";
import { DashboardViewSwitch } from "./dashboard-view-switch";

const item: DashboardItem = { id: 7, name: "Monthly overview", intro: "Revenue and cost.", who: "From Anna, you can look at it", widgetCount: 6, provisionalAsOf: "3 May", main: true, pinned: true, blocks: [] };

describe("the Dashboards list", () => {
  it.each(["cards", "list"] as const)("says and offers everything as %s", (view) => {
    const h = renderToStaticMarkup(<DashboardItems view={view} items={[item]} demo={false} />);
    for (const words of ['href="/dashboards/7"', "Monthly overview", "Main dashboard", "Revenue and cost.", "From Anna, you can look at it", "6 widgets", "Includes provisional numbers, as of 3 May", 'aria-label="Unpin Monthly overview from the sidebar"']) expect(h).toContain(words);
    expect(h.includes("viewBox=\"0 0 ") && h.includes("aspect-[12/5]")).toBe(view === "cards");
  });
  it("names both choices and presses the one shown", () => {
    const h = renderToStaticMarkup(<DashboardViewSwitch view="list" />);
    expect(h).toMatch(/aria-pressed="true"[^>]*aria-label="List"|aria-label="List"[^>]*aria-pressed="true"/);
    expect(h).toContain('aria-label="Cards"');
  });
  it("reads only the two known values, Cards otherwise", () => {
    expect(dashboardsViewOf("list")).toBe("list");
    for (const v of ["cards", undefined, "", "LIST", "grid"]) expect(dashboardsViewOf(v)).toBe("cards");
  });
});
