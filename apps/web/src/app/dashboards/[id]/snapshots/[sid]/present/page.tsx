// A Snapshot as slides (spec 0139; GLOSSARY: Snapshot, Present): one widget a slide with the numbers the Snapshot kept, and what
// was missing as the last one. Built for whoever looks, from the same core read as the Snapshot page (openSnapshot), so
// it shows nobody more than that page does. No file is made or sent.
import { madeUpLine } from "@/components/demo-data-bar";
import { notFound, redirect } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { formatDate } from "@ziffr/core/format";
import { snapshotTitle } from "@ziffr/core/snapshot-periods";
import { openSnapshot, type OpenSnapshot } from "@ziffr/core/snapshots";
import { PresentDashboard } from "@/components/present-dashboard";
import { currentActor } from "@/lib/viewer";

export default async function PresentSnapshotPage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const [dashboardId, snapshotId] = [Number(id), Number(sid)];
  if (!Number.isInteger(dashboardId) || !Number.isInteger(snapshotId)) notFound();
  let s: OpenSnapshot;
  try {
    s = await openSnapshot(await currentActor(), snapshotId, { asPerson: true });
  } catch (err) {
    // One the person may not open looks like one that does not exist.
    if (err instanceof Forbidden) notFound();
    throw err;
  }
  if (s.dashboardId !== dashboardId) redirect(`/dashboards/${s.dashboardId}/snapshots/${s.id}/present`);
  return <PresentDashboard dashboard={{ id: s.dashboardId, name: s.name, theme_id: s.themeId }} banner={s.demoData ? madeUpLine : null} data={s.data} widgets={s.widgets} start={0} snapshot={{ id: s.id, title: snapshotTitle(s, formatDate), missing: s.missing }} />;
}
