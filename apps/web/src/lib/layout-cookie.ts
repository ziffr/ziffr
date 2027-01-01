// Layout preferences this browser remembers in cookies: whether the sidebar is collapsed to icons
// (docs/specs/0036-app-layout.md) and how the Dashboards list is shown (GLOSSARY: Dashboard).
// They hold a preference and nothing about who may see what.

/** Cookie remembering whether the sidebar is collapsed to icons (`collapsed`). */
export const SIDEBAR_COOKIE = "ziffr-sidebar";

/** Cookie remembering how this browser shows the Dashboards list (`cards` or `list`). */
export const DASHBOARDS_VIEW_COOKIE = "ziffr-dashboards-view";

/** The two ways the Dashboards list is shown. */
export type DashboardsView = "cards" | "list";

/** The view a cookie value says: only `list` is read as the list, so anything else, forged or absent, is Cards. */
export function dashboardsViewOf(value: string | undefined): DashboardsView {
  return value === "list" ? "list" : "cards";
}
