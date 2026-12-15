// Deleting a Dashboard (GLOSSARY: Dashboard, Snapshot, View Link, Share). Its owner types its name and it is gone at once,
// with what hangs off it: Widgets, Snapshots and their words, Versions, Shares, View Links, pins, its Metric set and its
// automatic Snapshots. Metrics and their values, saved Widgets, templates and decks stay (a deck that drew a Snapshot of it
// then says the Snapshot is not available). Security: only the owner, never a key, never the demo; the typed name is
// compared on the server; the Audit Log keeps the id and name, never content.
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { openOne } from "./sealed-columns";
import { revokeViewLinksOf } from "./view-links";
import { sameTypedName } from "./workspace-deletion-request";

const FAILED = "The dashboard could not be deleted. Try again in a moment.";
const must = (r: { error: unknown }) => { if (r.error) throw new Error(FAILED); };

/** Deletes a dashboard at once, for its owner only, who types its name to confirm. Metrics and their values stay; the
 * dashboard's Widgets, Snapshots, Versions, Shares, View Links, pins and Metric set go. Refused for a key and in the demo. */
export async function deleteDashboard(actor: Actor, dashboardId: number, typedName: unknown): Promise<void> {
  refuseInDemo(actor);
  if (actor.key || !Number.isSafeInteger(dashboardId) || dashboardId <= 0) throw new Forbidden();
  const ws = actor.workspaceId;
  const row = await openOne("dashboards", ws, (await db().from("dashboards").select("id, name, owner_id").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle()).data);
  // The same answer for a dashboard that is not there, one the person cannot see and one they only edit.
  if (!row || row.owner_id !== actor.personId) throw new Forbidden("Only the dashboard's owner deletes it.");
  const name = String(row.name ?? "");
  if (!sameTypedName(typedName, name)) throw new Refused("Type the dashboard's name exactly to confirm.");
  // Links first, each with its Audit Log line; if this fails everything stays and the person tries again.
  await revokeViewLinksOf(actor, "dashboard", dashboardId);
  const [widgets, snaps] = await Promise.all([
    db().from("widgets").select("id").eq("workspace_id", ws).eq("dashboard_id", dashboardId),
    db().from("dashboard_snapshots").select("id").eq("workspace_id", ws).eq("dashboard_id", dashboardId),
  ]);
  must(widgets); must(snaps);
  const widgetIds = (widgets.data ?? []).map((w) => w.id as number);
  const snapIds = (snaps.data ?? []).map((s) => s.id as number);
  // Rows that name the dashboard by a number only, with no foreign key to cascade from.
  for (const table of ["shares", "access_requests", "invitation_shares", "view_links"] as const)
    must(await db().from(table).delete().eq("workspace_id", ws).eq("object_type", "dashboard").eq("object_id", dashboardId));
  must(await db().from("pack_setup_items").delete().eq("workspace_id", ws).eq("kind", "dashboard").eq("object_id", dashboardId));
  for (const [type, ids] of [["dashboard", [dashboardId]], ["widget", widgetIds], ["snapshot", snapIds]] as const)
    if (ids.length) must(await db().from("versions").delete().eq("object_type", type).in("object_id", [...ids]));
  const { data: gone, error } = await db().from("dashboards").delete().eq("id", dashboardId).eq("workspace_id", ws).eq("owner_id", actor.personId).select("id");
  if (error || !gone?.length) throw new Error(FAILED);
  await audit(actor, { kind: "dashboard.deleted", object: { type: "dashboard", id: dashboardId, name }, details: { snapshots: snapIds.length } });
}
