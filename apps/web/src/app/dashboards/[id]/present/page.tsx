import { notFound } from "next/navigation";
import { currentActor, viewerId } from "@/lib/viewer";
import { dashboardWidgets } from "@ziffr/core/page-data";
import { getCanvasData, visibleDashboards } from "@/lib/access";
import { PresentDashboard } from "@/components/present-dashboard";
import { withSections } from "@ziffr/core/section-late";
import { isSection } from "@ziffr/core/section-rules";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { countView } from "@/lib/count-view";
import { offeredTiles } from "@ziffr/core/offered-dashboards";
import { followDemoSuccessor } from "@/lib/demo-follow";

export default async function PresentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ at?: string; view?: string }> }) {
  const id = Number((await params).id);
  const viewer = await viewerId();
  const current = (await visibleDashboards(viewer)).find((d) => d.id === id);
  if (!current) {
    await followDemoSuccessor("dashboard", id, "/present");
    notFound();
  }
  const actor = await currentActor();
  void countView(actor, { kind: "dashboard", id });
  const widgets = await dashboardWidgets(actor, id);
  // Presenting draws only these widgets: only their series go to the browser.
  const data = await getCanvasData(viewer, [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))], { noteCounts: true });
  // An Offered Metric on a Widget draws as it does on the Dashboard (spec 0100): the person looking is a member of the target, a Guest is beyond members.
  const offered = await offeredTiles(actor, widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)), actor.role === "guest" ? "beyond" : "member");
  // `at` is a Widget's id (#826); an unknown or hidden id starts at the first Widget. Only widgets this person may see are in the list.
  const q = await searchParams;
  // One at a time walks through the cards; a Section is only their heading.
  const sorted = widgets.filter((w) => !isSection(w)).sort((a, b) => a.y - b.y || a.x - b.x);
  const start = Math.max(0, sorted.findIndex((w) => String(w.id) === q.at));
  const drawn = await withSections(actor.workspaceId, widgets, offered ? { ...data, offered } : data);
  return <PresentDashboard dashboard={current} data={drawn.data} widgets={drawn.widgets} start={start} single={q.view === "one"} />;
}
