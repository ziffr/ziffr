// Home (spec 0010, ticket #146; GLOSSARY: Dashboard): the dashboard a person's Home opens, which they choose
// themselves, and the dashboards they can switch between, theirs first. Only dashboards the person may open count.
import { Forbidden, type Actor } from "./actor";
import { visibleDashboards, type DashboardAccess } from "./access";
import { db } from "./db";
import { membershipOf, settingsChanged } from "./workspace-row";

/** The dashboards the person may open, theirs first (by name), then those shared with them (by name). */
export async function switchableDashboards(actor: Actor): Promise<DashboardAccess[]> {
  // Archived ones are here too, with their flag: the Dashboard page opens through this list. What lists them leaves them out.
  const all = await visibleDashboards(actor.workspaceId, actor.personId);
  const byName = (a: DashboardAccess, b: DashboardAccess) => a.name.localeCompare(b.name);
  return [...all.filter((d) => d.role === "owner").sort(byName), ...all.filter((d) => d.role !== "owner").sort(byName)];
}

/** The dashboard Home opens: the one the person chose, while they may still open it; else the first they made (the
 * oldest they own); else the first shared with them; null when there is none. The optional `dashboards` and `chosen`
 * must be this actor's own `switchableDashboards` and `chosenHomeId`. */
export async function homeDashboard(actor: Actor, dashboards?: DashboardAccess[], chosen?: number | null): Promise<DashboardAccess | null> {
  // `dashboards` and `chosen` are the actor's own switchableDashboards and chosenHomeId when the caller has them already.
  const [list, choice] = await Promise.all([
    dashboards ? Promise.resolve(dashboards) : switchableDashboards(actor),
    chosen !== undefined ? Promise.resolve(chosen) : chosenHomeId(actor),
  ]);
  // An archived Dashboard is never Home.
  const open = list.filter((d) => !d.archived_at);
  const oldest = (ds: DashboardAccess[]) => ds.reduce<DashboardAccess | null>((a, d) => (!a || d.id < a.id ? d : a), null);
  return open.find((d) => d.id === choice) ?? oldest(open.filter((d) => d.role === "owner")) ?? oldest(open) ?? null;
}

/** The id of the dashboard the person chose as Home, or null (whether or not they may still open it). */
export async function chosenHomeId(actor: Actor): Promise<number | null> {
  const data = await membershipOf(actor.workspaceId, actor.personId);
  return (data?.home_dashboard_id as number | null) ?? null;
}

/** Makes a dashboard the person may open their Home, or clears the choice with null. Their own choice only. */
export async function setHomeDashboard(actor: Actor, dashboardId: number | null): Promise<void> {
  if (actor.key) throw new Forbidden();
  if (dashboardId !== null) {
    if (!Number.isInteger(dashboardId)) throw new Forbidden();
    // Only a dashboard they may open.
    if (!(await switchableDashboards(actor)).some((d) => d.id === dashboardId)) throw new Forbidden();
  }
  const { error } = await db().from("memberships").update({ home_dashboard_id: dashboardId }).eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId);
  settingsChanged();
  if (error) throw new Error("Home could not be set.");
}
