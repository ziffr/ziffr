// The Dashboards list (GLOSSARY: Dashboard): reads on the server how this browser last chose to see it, so the first
// paint is already right.
import { cookies } from "next/headers";
import { DASHBOARDS_VIEW_COOKIE, dashboardsViewOf, type DashboardsView } from "@/lib/layout-cookie";

/** Cards unless this browser chose the list. */
export async function dashboardsView(): Promise<DashboardsView> {
  return dashboardsViewOf((await cookies()).get(DASHBOARDS_VIEW_COOKIE)?.value);
}
