import { currentActor } from "@/lib/viewer";
import { promoteHref } from "@/lib/promote";
import { chosenHomeIdOnce, githubNoticeOnce, pinnedDashboardsOnce, switchableDashboardsOnce } from "@/lib/request-reads";
import { GithubNumbersNotice } from "@/components/github-numbers-notice";
import { closedDashboardOwner, dashboardWidgets, savedWidgets } from "@ziffr/core/page-data";
import { chartNotes } from "@ziffr/core/chart-notes";
import { getCanvasData, getRawShares, revealedBy } from "@/lib/access";
import { getToday } from "@/lib/data";
import { homeDashboard } from "@ziffr/core/home";
import { withSections } from "@ziffr/core/section-late";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { offeredTiles } from "@ziffr/core/offered-dashboards";
import { DashboardScreen } from "@/app/dashboards/screen";
import { maySendLink } from "@/components/desktop-only";
import { can } from "@ziffr/core/actor";
import { isDemo } from "@/lib/auth";
import { listDashboardTemplates } from "@ziffr/core/dashboard-templates";
import { listSnapshots } from "@ziffr/core/snapshots";
import { workspaceName } from "@ziffr/core/workspace-settings";
import { countView } from "@/lib/count-view";
import { DemoHomeRedirect } from "@/components/demo-visit-prefs";
import { followDemoSuccessor } from "@/lib/demo-follow";
import { visibleTags } from "@ziffr/core/tag-sight";
import { isTagWidget } from "@ziffr/core/tag-widgets";
import { exampleNote, startChoices } from "@ziffr/core/trial-example";
import { recordingOffers } from "@ziffr/core/record-own-value";
import { waitingForFirstFeed } from "@ziffr/core/pack-waiting";
import { frontPage } from "@ziffr/core/front-page";
import { frontPageOffered } from "@ziffr/core/front-page-on";

/** One dashboard of the viewer's, or their Home (spec 0010), with everything its screen needs; `view` is "read" for
 * its Read view (spec 0013) and, where the server offers it, "front" for its Front page of `period` (spec 0074), else
 * the grid. */
export async function DashboardView({ id, view, period, numbers }: { id?: number; view?: string; period?: string; /** "final" leaves every Provisional value out (spec 0149). */ numbers?: string }) {
  const actor = await currentActor();
  const viewer = actor.personId;
  // Independent reads run together; each step below waits only for what it needs.
  const [dashboards, shares, saved, chosen, pinnedList, today, demo, github] = await Promise.all([switchableDashboardsOnce(actor), getRawShares(), savedWidgets(actor), chosenHomeIdOnce(actor), pinnedDashboardsOnce(actor), getToday(), isDemo(), githubNoticeOnce(actor)]);
  // Home alone may offer where to start instead of a dashboard (#1292).
  const start = id ? null : await startChoices(actor, dashboards.filter((d) => !d.archived_at));
  const home = start ? null : await homeDashboard(actor, dashboards, chosen);
  // The Main dashboard marked in menus is the one the person chose and may still open, the one Dashboards opens; Home's own
  // fallback (the oldest they made) is not marked, or the check would promise what entering Dashboards does not do.
  const chosenHome = dashboards.some((d) => d.id === chosen) ? chosen : null;
  const current = id ? dashboards.find((d) => d.id === id) ?? null : home;
  // Opened by a signed-in person who sees it (Home counts as the dashboard it shows): one View Count, no person.
  if (current) void countView(actor, { kind: "dashboard", id: current.id });
  const offersFront = frontPageOffered();
  const [ws, snapshots, example, front, sendLink, tags, workspace] = await Promise.all([
    current ? dashboardWidgets(actor, current.id, dashboards) : [],
    current ? listSnapshots(actor, current.id, dashboards) : [],
    current ? exampleNote(actor, current.id) : null,
    offersFront && view === "front" && current ? frontPage(actor, current.id, { period }) : null,
    // Whether Edit mode on a phone offers the person their own link to this dashboard.
    current ? maySendLink() : false,
    // Those who place widgets pick a Tag by name; a Tag is shown only through Metrics the person sees (spec 0038).
    can(actor, "create") || current?.role === "editor" ? visibleTags(actor) : null,
    // The heading of the printed page.
    current ? workspaceName(actor) : "",
  ]);
  // Only the series this dashboard draws go to the browser; a widget placed or a Metric picked later fetches its own.
  // The Front page brings what it draws itself.
  const loaded = await getCanvasData(viewer, front ? [] : [...new Set(ws.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))], { noteCounts: !front });
  // Offered Metrics (spec 0088 ticket 5): a person looking at their own dashboard in the target is a `member`; the block is
  // its own, never merged into the Workspace's Metrics, and absent while Offers are off or no Widget names one.
  // A Guest of the target is beyond members (D1): they read it only while the Offer's beyond-members switch is on.
  const audience = actor.role === "guest" ? "beyond" : "member";
  const offered = front ? undefined : await offeredTiles(actor, ws.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)), audience);
  // The Front page draws a Widget that names an Offered Metric beside the Edition, like any other Metric of the person's own screen (spec 0100):
  // the same block, read for the widgets that page draws, same audience.
  if (front?.also) {
    const frontOffered = await offeredTiles(actor, front.also.widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)), audience);
    if (frontOffered) front.also = { ...front.also, data: { ...front.also.data, offered: frontOffered } };
  }
  const withTags = tags ? { ...loaded, tags: tags.map((t) => ({ id: t.id, name: t.name })) } : loaded;
  const withOffered = offered ? { ...withTags, offered } : withTags;
  // Notes for the points of line and columns Widgets, as this person may read them (spec 0064). Only this page asks: what
  // goes out through a View Link or into a Snapshot never carries them.
  const noted = front ? [] : [...new Set(ws.filter((w) => (w.template === "line" || w.template === "bars") && w.settings.showNotes !== "off").flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))];
  const notes = await chartNotes(actor, noted.flatMap((metricId) => {
    const m = loaded.metrics.find((x) => x.id === metricId);
    return m ? [{ metricId, periods: (loaded.series[m.slug] ?? []).map((p) => p.period) }] : [];
  }));
  // What a Section's line needs, cut to this person as the rest is (GLOSSARY: Section). The Front page draws no Section, but its widgets go to the browser too.
  const { widgets: placed, data } = await withSections(actor.workspaceId, ws, { ...withOffered, chartNotes: notes });
  // Where a Widget has nothing to draw yet, someone who submits its Metric may record the first value there. Not in the
  // Read view, which only reads, nor on the Front page, which offers its own; the core answers only for the viewer's own
  // submitting.
  const empty = current && view !== "read" && !front ? ws.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)).filter((id) => {
    const m = loaded.metrics.find((x) => x.id === id);
    return m && !loaded.series[m.slug]?.length;
  }) : [];
  const [offers, waiting, reveals, dashboardTemplates] = await Promise.all([
    recordingOffers(actor, empty),
    // Told to Owners and Admins only: which of the empty ones wait for a Pack's Feed (spec 0068).
    waitingForFirstFeed(actor, empty),
    // Only the owner shares, so only they need to know what a share would also show. A Tag widget's Metrics are no one's through the Share (spec 0038).
    current?.role === "owner" ? revealedBy([...new Set(ws.filter((w) => !isTagWidget(w)).flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))], current.owner_id) : {},
    // Only someone who may create starts a dashboard, so only they get the templates.
    can(actor, "create") ? listDashboardTemplates(actor, new Set(data.metrics.map((m) => m.id))) : [],
  ]);
  // Opened by link but not shared: offer to ask the owner, without showing its name.
  let closed: { id: number; owner: string } | null = null;
  if (id && !current) {
    // Only a dashboard of this workspace; one elsewhere stays unknown.
    const owner = await closedDashboardOwner(actor, id);
    if (owner) closed = { id, owner };
    else await followDemoSuccessor("dashboard", id, view === "read" ? "?view=read" : offersFront && view === "front" ? "?view=front" : "");
  }
  // Only the owner's Share dialog uses Shares, and only this dashboard's: nobody else gets the workspace's list.
  const own = current?.role === "owner" ? shares.filter((s) => s.object_type === "dashboard" && s.object_id === current.id) : [];
  // The line under the title: how many of the Metrics drawn here hold a Provisional value, and since when.
  const drawn = data.metrics.filter((m) => placed.some((w) => widgetMetricIds(w.metric_ids, w.settings).includes(m.id)));
  const early = drawn.flatMap((m) => data.provisional?.[m.id] ?? []);
  const provisionalLine = !front && early.length ? { count: early.length, of: drawn.length, asOf: early.map((p) => p.asOf).sort().at(-1)!, final: numbers === "final" } : undefined;
  if (numbers === "final") delete data.provisional;
  return <>
    {/* Home is the visit's own where visitors may change the demo (demo-visit-prefs.tsx): go to it when it is not the one drawn. */}
    {demo && !id && <DemoHomeRedirect shownId={current?.id ?? null} />}
    {github && <GithubNumbersNotice notice={github} />}
    <DashboardScreen provisionalLine={provisionalLine} promote={current ? await promoteHref("dashboard", current.id) : null} data={data} today={today} dashboards={dashboards.filter((d) => !d.archived_at || d.id === current?.id)} current={current} widgets={placed} saved={saved} shares={own} reveals={reveals} closed={closed} homeId={chosenHome} pinned={current ? pinnedList.some((d) => d.id === current.id) : false} demo={demo} canCreate={can(actor, "create")} canInvite={can(actor, "manage-members")} dashboardTemplates={dashboardTemplates} reading={view === "read"} front={front} frontOffered={offersFront} snapshots={snapshots} workspace={workspace} sendLink={sendLink} offers={offers} waiting={waiting} start={start} example={example} />
  </>;
}
