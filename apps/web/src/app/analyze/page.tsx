import { currentActor } from "@/lib/viewer";
import { canvasAdd, canvasExplain, canvasSet, canvasState } from "@ziffr/core/dashboards";
import { getCanvasData } from "@/lib/access";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/auth";
import { AnalyzeLayout } from "./layout-choice";
import { newAnalyzeLayoutOn } from "@ziffr/core/analyze-layout-switch";
import { HeadsUpsSection } from "./heads-ups";
import { DesktopOnly } from "@/components/desktop-only";
import { Suspense } from "react";
import { offeredCanvasView } from "@ziffr/core/offered-canvas";
import { headsUpOnCanvas } from "@ziffr/core/heads-up-canvas";
import { OfferedStrip } from "./offered-strip";

export default async function AnalyzePage({ searchParams }: { searchParams: Promise<{ add?: string; metric?: string; headsup?: string }> }) {
  const actor = await currentActor();
  const viewer = actor.personId;
  const sp = await searchParams;
  const adding = sp.add && /^\d{1,12}$/.test(sp.add) ? Number(sp.add) : null;
  const demo = await isDemo();
  // "Analyze" from a metric page drops that metric onto the canvas (the core checks the person sees it). The demo
  // saves nothing, so there it is only drawn on the canvas this time (#827).
  // `?metric=<slug>` comes from "Pick a question for <Metric>" on a Metric page: that Metric goes on the canvas as the one to explain and the
  // picker opens. The slug is looked up among the Metrics this person sees only, so a hidden slug, an unknown one, an archived one and a
  // missing one behave the same (nothing is added, the screen is as it would be without it): the page never says whether a Metric exists.
  const slug = typeof sp.metric === "string" && /^[a-z0-9][a-z0-9-]{0,80}$/.test(sp.metric) ? sp.metric : null;
  const before = await canvasState(actor);
  const named = slug ? (await getCanvasData(viewer, before.ids)).metrics.find((m) => m.slug === slug && !m.archived_at)?.id ?? null : null;
  const wanted = adding ?? named;
  // The Metric the person came for is the one to explain, whether they came with its slug or with its id (`?add=` from a Metric's menu): the
  // sentence starts on it, not on whatever was on the canvas before.
  // Only the new layout explains a Metric that came by id; the usual one explains the one named by slug, as in v0.37.0.
  const newLayout = await newAnalyzeLayoutOn();
  if (wanted !== null && !demo) { await canvasAdd(actor, [wanted]).catch(() => {}); if (named !== null || newLayout) await canvasExplain(actor, wanted).catch(() => {}); }
  // `?headsup=<key>` comes from Look on a Heads-up: its Metrics go first on the canvas, so the picker's Slots start on them, and what
  // was there stays after them. The core looks the key up among this person's own Heads-ups only; any other is as if it were not there.
  const heads = sp.headsup ? await headsUpOnCanvas(actor, sp.headsup) : null;
  const withHeads = (ids: number[]) => (heads ? [...heads.ids, ...ids.filter((i) => !heads.ids.includes(i))] : ids);
  // The save is refused as a whole when the canvas still holds a Metric the person has lost; the Heads-up's Metrics are then drawn for
  // this visit only (what is read below is still only what they see).
  const unsaved = heads && !demo ? await canvasSet(actor, withHeads(before.ids), heads.ids[0]).then(() => false, () => true) : false;
  const state = (wanted !== null || heads) && !demo ? await canvasState(actor) : before;
  const canvas = demo ? withHeads(wanted !== null && !state.ids.includes(wanted) ? [...state.ids, wanted] : state.ids) : unsaved ? withHeads(state.ids) : state.ids;
  // The series of what is on the canvas, of Metrics the person sees; analyses of other Metrics fetch theirs.
  const data = await getCanvasData(viewer, canvas);
  const onCanvas = canvas.filter((id) => data.metrics.some((m) => m.id === id));
  // The offered Metrics the person has on the canvas and may read now (the core decides; empty while Offers are off, in the demo and
  // for anyone but a person for themselves): they reach the picker, which reads them live as the member, never copied into `data`.
  const offered = demo ? null : await offeredCanvasView(actor);
  const offeredIds = offered ? offered.onCanvas.filter((m) => m.state === "available").map((m) => m.id) : [];
  // Which layout (ticket #3180): the Installation Setting ZIFFR_ANALYZE_LAYOUT, read here on the server and decided once for the whole page. Off, the
  // default, is the screen of v0.37.0 (./legacy); on is the new one. The two are never mixed. No server action, API route or MCP tool belongs to the
  // new layout alone: both call canvasAdd, canvasSet, pickerList, pickerRun and the save-widget action, so none needs to refuse when it is off. The one
  // action of the usual layout only, canvasExplain (canvas-actions.ts), stays available, as before.
  const props = { data, demo, onCanvas, offeredIds, writes: actor.role === "owner" || actor.role === "admin", explained: demo ? heads?.ids[0] ?? (newLayout ? wanted : named) : state.explains !== null && onCanvas.includes(state.explains) ? state.explains : null, open: named !== null, headsUp: heads };
  return (
    <>
      <PageHeader title="Analyze" sub={newLayout ? "Ask a question of your numbers: finish the sentence at the bottom and read the Takeaway." : "Ask a question of your numbers: add a Metric, pick a question, read the answer."} />
      {/* How many Heads-ups there are, in a block of its own; the list is in the side panel behind it. In a Workspace over the scan's cap
          the list scans the person's own Metrics: the page does not wait for it, and shows no block until it knows there is one. */}
      <Suspense fallback={null}>
        <HeadsUpsSection actor={actor} demo={demo} />
      </Suspense>
      <DesktopOnly path="/analyze" />
      {/* Empty while Offers are off and for anyone but a person for themselves (the core decides); nothing is drawn then. */}
      {offered && <OfferedStrip view={offered} />}
      <AnalyzeLayout newLayout={newLayout} {...props} />
    </>
  );
}
