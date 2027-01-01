// Dashboards and widgets (GLOSSARY: Dashboard, Widget, Widget Template, Pool, Note Widget, Free Layout, Analysis
// Canvas). Every function takes the Actor first and works only inside the actor's Workspace: owners and Editors change
// a dashboard, saved widgets are their owner's, and every Metric a widget draws must be one the actor sees. A Note
// Widget draws none: it keeps only its words, checked here. A Free Layout is made or changed only where the slide
// editor that draws it has its key.
import { isRecipeOf, missingQuestion, questionsOfWidget, templateRecipe } from "./analyses-design";
import { analysesPlanOf } from "./analyses-plan";
import { currentForecasts } from "./forecast-values";
import { assertNoRatingAdded, assertNoRatingOnWidget, ratingIdsAmong, readsAllRatings } from "./rating-widget-guard";
import { assertRevealConfirmed } from "./reveal-consent";
import { track } from "./analytics";
import { db } from "./db";
import { insertSealed, openOne, openRows, sealedPatch, sealRow } from "./sealed-columns";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { funnelListProblem } from "./funnel-figures";
import { visibleDashboards, readableActions, visibleMetricIds, seriesFor } from "./access";
import { getMetrics, heldPeriods } from "./workspace-data";
import { currentValueNotes } from "./value-notes";
import { assertSeesMetrics } from "./sharing";
import { readOfferedMetrics } from "./offered-metrics";
import { assertOfferedFit, assertSeesMetricsOrOffered, notOwn } from "./offered-dashboards";
import { offeredViewRefusal } from "./offered-limits";
import { readRecipe, type PinnedRecipe, recipeMetricIds, recipeName, type KeptResult, readKept } from "./pinned-analysis";
import { assertOfferedForCanvas, clearOfferedCanvas, markOfferedExplained, offeredCanvasRows, removeOfferedFromCanvas, writeOfferedCanvas } from "./offered-canvas";
import { fillsComplete, fromTemplate } from "./team-templates";
import { widgetMetricIds } from "./widget-metrics";
import { DEFAULT_TEMPLATE, isDashboardView, TEMPLATES, templateOf } from "./widget-templates";
import { designSettings } from "./built-in-designs";
import { allowedDesign } from "./view-designs";
import { assertSettingsDesigns, checkedDesignSetting } from "./widget-designs";
import { ensureBaseline, recordVersion } from "./versions";
import { inDemoVisit, visitorOptionalText, visitorSettings, visitorText } from "./demo-visitor-words";
import { chargeVisitorBytes, DemoSizeRefused, visitorSize } from "./demo-visitor-limits";
import { visitorSharedStaysSeen } from "./demo-visitor-sharing";
import { demoData } from "./demo-query";
import { DEMO_STORE_MAX } from "./demo-limits";
import { refuseSeeded } from "./demo-seeded-rows";
import { fontSet } from "./font-sets";
import { assertNoOutsideContent } from "./deck-content";
import { holdsSnapshotPart } from "./snapshot-parts";
import { firstFreePlace } from "./free-place";
import { isDisplayPeriod, SHOWN_BY } from "./display-periods";
import { checkTagSource, resolveTagWidgets } from "./tag-widgets";
import { SECTION_LINES, SECTION_PICK_MAX, SECTION_SIZE, sectionLineOf, sectionPicks } from "./section-rules";
import { cleanRatingSource } from "./goals-overview";
import { isVarianceBack, isVarianceColumns } from "./variance-table";
import { CHANGE_WINDOWS, cleanWhatChanged, isSinceDay } from "./what-changed-rank";
import { keepThenNowScale } from "./goals-then-now";
import { holdsManyRatings } from "./rating-widget-kinds";
import { PERIODS } from "./periods";
import { tagSourceId, takesTagSource, withoutNestedTagSources } from "./tag-source";
import { SLOPE_CHOICES } from "./view-design";
import type { TeamTemplate, TemplateId, Widget, WidgetSettings, WidgetTemplate } from "./types";
import { cleanNoteHeading, cleanNoteText, NOTE_HEADING_MAX, type NoteWords } from "./note-widget";
import { explainedOf, markAfterRemoval } from "./canvas-roles";
import { assertSharedMayShow } from "./derived-offered";

/** What can be dropped onto a dashboard or saved to the Pool. */
export type DropSource =
  | { type: "metric"; id: number }
  | { type: "widget"; id: number }
  | { type: "spec"; template: TemplateId; metricIds: number[]; settings?: WidgetSettings; title?: string }
  /** A team template; fills holds the Metrics per slot, asked for when it is dropped. */
  | { type: "template"; id: number; fills?: number[][] };

/** The largest settings a widget may store, so a browser cannot fill the database. */
const MAX_SETTINGS = 200_000;
const title = (t: unknown) => (t === null || t === undefined ? null : String(t).slice(0, 200));

/** The title a pinned analysis may keep (spec 0100 ticket 7b). A title is stored apart from the recipe and is not looked at again on
 * read, so it must not carry what an Offer shows only to members. Strict rule, no name matching to get wrong (accents, partial words,
 * spacing): an analysis over any offered input keeps only the Method's generic question; one over the Workspace's own Metrics keeps
 * what it was given. Never names the Metric. */
async function analysisTitle(actor: Actor, template: string, metricIds: number[], settings: WidgetSettings | undefined, text: string | null): Promise<string | null> {
  if (template !== "analysis" || text === null) return text;
  const recipe = readRecipe(settings?.analysis);
  if (!recipe) return text;
  if (!(await notOwn(actor.workspaceId, [...new Set([...metricIds, ...recipeMetricIds(recipe)])])).length) return text;
  return title(recipeName(recipe));
}
/** The settings a pinned analysis keeps: its recipe and the plain display flags, never text a browser could add (headline, footnote,
 * kicker, subline, source, note, panels, callouts). A pinned analysis over Offered Metrics shows only what the Method computes. */
const ANALYSIS_KEEPS = ["analysis", "asOf", "display", "window", "rows", "showTarget", "compareTarget", "fullPeriods"] as const;
function analysisOnly(v: WidgetSettings): WidgetSettings {
  const out: Record<string, unknown> = {};
  for (const k of ANALYSIS_KEEPS) if (v[k] !== undefined) out[k] = v[k];
  return out as WidgetSettings;
}
const ids = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter(Number.isInteger).slice(0, 50) : []);
function settings(s: unknown): WidgetSettings {
  const v = (s && typeof s === "object" && !Array.isArray(s) ? s : {}) as WidgetSettings;
  if (JSON.stringify(v).length > MAX_SETTINGS) throw new Error("This widget is too large to save.");
  // A widget drawn as of a day (spec 0013) names that day and nothing else.
  if (v.asOf !== undefined && v.asOf !== null && !(typeof v.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.asOf))) throw new Error("This widget's day is not one.");
  // Show by (spec 0018): one of the Display Periods or nothing; any other text would draw nothing sensible.
  if (v.display !== undefined && !isDisplayPeriod(v.display)) throw new Error("A widget is shown by a week, month, quarter, half-year or year.");
  // What a slope chart compares (spec 0024): one of the known choices, never other text.
  if (v.slope !== undefined && !(SLOPE_CHOICES as readonly unknown[]).includes(v.slope)) throw new Error("A slope chart compares rows against the period before or a year earlier, or several Metrics.");
  // How a Goal tile draws its Scale (spec 0124): one of two words, never other text.
  if (v.scaleAs !== undefined && v.scaleAs !== "bar" && v.scaleAs !== "gauge") throw new Error("A Goal tile shows its Scale as a bar or a gauge.");
  // The Scale a Then and now draws (spec 0124): an opaque key of 16 hex characters; cleanRatingSource keeps it only where it means something, keepThenNowScale only when a Rating the person chose or sees is on that Scale.
  if (v.thenNowScale !== undefined && (typeof v.thenNowScale !== "string" || !/^[0-9a-f]{16}$/.test(v.thenNowScale))) throw new Error("A Then and now draws one Scale.");
  // The one cadence a Goals heatmap draws (spec 0124): a known period word, never other text.
  if (v.heatmapPeriod !== undefined && !(PERIODS as readonly unknown[]).includes(v.heatmapPeriod)) throw new Error("A Goals heatmap draws a day, week, month, quarter or year.");
  // The window of a What changed (spec 0126): a known word and a real day, never other text; cleanWhatChanged keeps them only where they mean something.
  if (v.changeWindow !== undefined && !(CHANGE_WINDOWS as readonly unknown[]).includes(v.changeWindow)) throw new Error("What changed looks at a week, a month or since a day.");
  if (v.changeSince !== undefined && !isSinceDay(v.changeSince)) throw new Error("What changed looks since a real day from the year 2000 on, written as year-month-day.");
  // The period and columns of a Variance table (spec 0126): a small whole number and known column words, never other text.
  if (v.varianceBack !== undefined && !isVarianceBack(v.varianceBack)) throw new Error("A Variance table reads the latest finished period or one of the eleven before it.");
  if (v.varianceColumns !== undefined && !isVarianceColumns(v.varianceColumns)) throw new Error("A Variance table shows the Target, the variance and the period before, each once.");
  if (v.showNotes !== undefined && v.showNotes !== "chart" && v.showNotes !== "off") throw new Error("A widget shows notes on hover, on the chart or not at all.");
  // The Calm look of a Number widget: that one word or nothing (With trend).
  if (v.numberLook !== undefined && v.numberLook !== "calm") throw new Error("A number is shown with its trend or calm.");
  // Whether the Comparison strip shows the target: yes or no, never other text.
  if (v.compareTarget !== undefined && typeof v.compareTarget !== "boolean") throw new Error("A widget shows its target or hides it.");
  // A pinned analysis (spec 0100 ticket 7b) is only a recipe the one reader rebuilds: a Method, Metric ids, numbers; nothing else is kept.
  if (v.analysis !== undefined) {
    const recipe = readRecipe(v.analysis);
    if (!recipe) throw new Refused("That analysis can't be pinned.");
    v.analysis = recipe;
  }
  // A free layout keeps a drawing document: nothing in it may load from another site (spec 0009).
  assertNoOutsideContent((v as { canvas?: { document?: unknown } | null }).canvas?.document, "layout");
  // A Snapshot Part is shown to who may open its Snapshot, which only a deck's slides ask (spec 0061).
  if (holdsSnapshotPart((v as { canvas?: { document?: unknown } | null }).canvas?.document)) throw new Refused("A Snapshot Part stands on a deck's slides only.");
  // A View Design in a widget, in the widget a Free layout starts from, or in a widget on its artboard, is checked like
  // a file brought in (spec 0024), at every depth.
  if (v.design !== undefined) v.design = checkedDesignSetting(v.design);
  assertSettingsDesigns(v);
  // What drawing adds for one viewer (spec 0038) is never kept. Inside a free layout or its seed a widget has a list, never a Tag.
  delete v.tagView;
  if (v.canvas) v.canvas = withoutNestedTagSources(v.canvas);
  if (v.canvasSeed) v.canvasSeed = withoutNestedTagSources(v.canvasSeed);
  return v;
}

/** Settings as a browser sent them: never the widget a Free layout starts from, which only the server sets (when a
 * widget becomes a Free layout). `keep` is the seed the widget has now; a browser may only clear it (null). */
function fromBrowser(s: unknown, keep?: WidgetSettings["canvasSeed"]): WidgetSettings {
  const v = settings(s);
  const sent = (s as WidgetSettings | null | undefined)?.canvasSeed;
  delete v.canvasSeed;
  if (sent !== null && keep) v.canvasSeed = keep;
  else if (sent === null) v.canvasSeed = null;
  return v;
}

/** Refuses what would make or change a Free Layout: Ziffr no longer draws them. Showing, moving and removing one stay,
 * so nothing is lost. */
function refuseFreeLayout(): never {
  throw new Refused("Ziffr no longer draws free layouts. The ones already made are kept as they are.");
}

const kept = (words: NoteWords) => {
  if (!words.ok) throw new Refused(words.problem);
  return words.text;
};
/** A Note Widget's settings as they are kept: its text and its look, and nothing else a browser sent, so a note never
 * draws a Metric or holds a drawing. The text is untrusted and shown to others: cleaned and within its limits. */
function noteSettings(actor: Actor, sent: unknown): WidgetSettings {
  const s = (sent && typeof sent === "object" ? sent : {}) as WidgetSettings;
  return visitorSettings(actor, { note: kept(cleanNoteText(s.note)), ...(s.noteHighlight === true ? { noteHighlight: true } : {}) });
}
/** A Note Widget's heading, kept as its title: one line within its limit, or none. */
const noteHeading = (actor: Actor, sent: unknown) => String(visitorOptionalText(actor, kept(cleanNoteHeading(sent)), "name")) || null;

/** The first free place for a new widget: on a dashboard with Sections, in the last one, so it never lands under a heading further up that says something else. */
function freePlaceIn(existing: { x: number; y: number; w: number; h: number; template?: unknown }[], w: number, h: number) {
  const from = Math.max(0, ...existing.filter((o) => o.template === "section").map((o) => o.y));
  const at = firstFreePlace(existing.filter((o) => o.y + o.h > from).map((o) => ({ ...o, y: o.y - from })), w, h);
  return { x: at.x, y: at.y + from };
}

/** A Section's settings as they are kept (GLOSSARY: Section): what its line says, the maker's words for it, the Metrics picked for it and whether it starts folded; nothing else a browser
 * sent. A Metric is picked from the cards of this Dashboard and only by who sees it, so the line can tell nobody of a Metric no card shows them. */
async function sectionSettings(actor: Actor, dashboardId: number | null, sent: unknown, stored: readonly number[] = []): Promise<WidgetSettings> {
  const s = (sent && typeof sent === "object" ? sent : {}) as WidgetSettings;
  if (s.sectionLine !== undefined && !SECTION_LINES.includes(s.sectionLine)) throw new Refused("Choose what the line beside the heading says: problems, metrics, words or none.");
  const words = String(visitorOptionalText(actor, kept(cleanNoteHeading(s.sectionWords)), "description"));
  let picks = s.sectionMetrics === undefined || s.sectionMetrics === null ? [] : ids(s.sectionMetrics);
  if (picks.length > SECTION_PICK_MAX) throw new Refused("A Section's line shows one or two Metrics.");
  if (picks.length) {
    const drawn = new Set(dashboardId === null ? [] : await metricsDrawnOn(actor, dashboardId));
    // A pick kept from before that no card draws any more, or that this person does not see, is dropped; only newly sent ones are refused.
    const stale = new Set<number>();
    for (const m of picks.filter((x) => stored.includes(x))) if (!drawn.has(m) || !(await assertSeesMetricsOrOffered(actor, [m]).then(() => true, () => false))) stale.add(m);
    picks = picks.filter((m) => !stale.has(m));
    if (!picks.every((m) => drawn.has(m))) throw new Refused("Pick a Metric that a card on this dashboard shows.");
    if (picks.length) await assertSeesMetricsOrOffered(actor, picks);
  }
  return { sectionLine: sectionLineOf(s), ...(words ? { sectionWords: words } : {}), ...(picks.length ? { sectionMetrics: picks } : {}), ...(s.sectionFolded === true ? { sectionFolded: true } : {}) };
}

/** The Metrics the cards of a dashboard draw, as this actor gets them: those of a Tag are the ones they see. */
async function metricsDrawnOn(actor: Actor, dashboardId: number): Promise<number[]> {
  const { data, error } = await db().from("widgets").select("*").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The dashboard could not be read.");
  const widgets = await resolveTagWidgets(actor, (await openRows("widgets", actor.workspaceId, data)) as Widget[]);
  return widgets.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings));
}

/** In a demo visit, checks that a widget's settings are small, that the dashboard's widgets stay under their total and that the visit
 * has room in its window, before the write that holds them (no half-done change). Nothing elsewhere. */
async function assertVisitorRoom(actor: Actor, dashboardId: number | null, newSettings: unknown, exceptWidget?: number) {
  const bytes = visitorSize(actor, newSettings, DEMO_STORE_MAX.widgetSettingsBytes, "That widget is too large for the demo.");
  if (!bytes) return;
  if (dashboardId !== null) {
    const data = demoData(await db().from("widgets").select("id, settings").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId));
    const others = (data ?? []).filter((w) => w.id !== exceptWidget).reduce((n, w) => n + JSON.stringify(w.settings ?? null).length, 0);
    if (others + bytes > DEMO_STORE_MAX.dashboardWidgetsBytes) throw new DemoSizeRefused("This dashboard is full for the demo.");
  }
  await chargeVisitorBytes(actor, bytes);
}

/** In a demo visit, the widgets a template makes, with their settings and titles through the text rules and the size gates,
 * before the dashboard that holds them is made (so a refusal leaves nothing half done). Unchanged elsewhere. */
export async function visitorTemplateWidgets<T extends { settings: WidgetSettings; title: string | null }>(actor: Actor, widgets: T[]): Promise<T[]> {
  if (!inDemoVisit(actor)) return widgets;
  let total = 0;
  const out = widgets.map((w) => {
    const s = visitorSettings(actor, w.settings);
    total += visitorSize(actor, s, DEMO_STORE_MAX.widgetSettingsBytes, "That widget is too large for the demo.");
    return { ...w, settings: s, title: w.title ? String(visitorOptionalText(actor, w.title, "name")) : w.title };
  });
  if (total > DEMO_STORE_MAX.dashboardWidgetsBytes) throw new DemoSizeRefused("This dashboard is full for the demo.");
  await chargeVisitorBytes(actor, total);
  return out;
}

/** The actor's role on a dashboard of their workspace, or null. */
export async function dashboardRole(actor: Actor, dashboardId: number) {
  return (await visibleDashboards(actor.workspaceId, actor.personId)).find((d) => d.id === dashboardId)?.role ?? null;
}

/** Refuses anyone but the dashboard's owner and its Editors. */
export async function assertCanEditDashboard(actor: Actor, dashboardId: number) {
  const role = await dashboardRole(actor, dashboardId);
  if (role !== "owner" && role !== "editor") throw new Forbidden();
}

/** The widget, if the actor may change it: on a dashboard they edit, or a saved widget of their own. */
export async function editableWidget(actor: Actor, id: number): Promise<Widget> {
  const w = (await openOne("widgets", actor.workspaceId, (await db().from("widgets").select("*").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle()).data)) as Widget | null;
  if (!w) throw new Forbidden();
  if (w.dashboard_id === null) {
    if (w.owner_id !== actor.personId) throw new Forbidden();
  } else await assertCanEditDashboard(actor, w.dashboard_id);
  return w;
}

/** A team template made into a widget: every slot filled, every Metric one the actor sees. */
async function fromTeamTemplate(actor: Actor, id: number, fills: number[][] | undefined) {
  const { data } = await db().from("team_templates").select("*").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  const t = data as TeamTemplate | null;
  if (!t || t.kind !== "widget" || !fills || !fillsComplete(t.slots, fills)) throw new Forbidden();
  const w = fromTemplate(t as WidgetTemplate, fills);
  if (w.template === "section") throw new Refused("A Section cannot be made from a Widget Template.");
  // A team template keeps the checked copy of its widget's View Design, also after the design left the Workspace.
  w.settings = visitorSettings(actor, settings(w.settings));
  // A Metric offered to this Workspace may fill a Slot too; placeWidget runs assertOfferedFit on the result (spec 0100 ticket 3).
  await assertSeesMetricsOrOffered(actor, widgetMetricIds(w.metric_ids, w.settings));
  // A template that asks an Analysis question needs the plan, as dropping that view does (spec 0116).
  await assertQuestions(actor, questionsOfWidget(w.template, w.settings));
  if (w.template !== "analysis") w.settings = await keptTemplateSettings(actor, w.template, w.metric_ids, w.settings);
  return { ...w, w: t.w, h: t.h };
}

/** What a dropped thing becomes as a widget: checked that the actor may open it and sees every Metric it draws. A
 * Free Layout, also a copy of one, is made only where it can be drawn. */
export async function specFrom(actor: Actor, source: DropSource, dashboardId: number | null = null) {
  const spec = await droppedSpec(actor, source, dashboardId);
  if (spec.template === "canvas") refuseFreeLayout();
  // Every way a widget is made or saved to the Pool (a Metric, a copy, a template, a spec, the API, MCP) ends here, after the sight checks.
  await assertNoRatingOnWidget(actor.workspaceId, widgetMetricIds(spec.metric_ids ?? [], spec.settings), [], spec.template, readsAllRatings(spec.template, spec.settings));
  return spec;
}

/** A change to another view names one a dashboard has. */
function assertDashboardView(template: string | undefined): void {
  if (template && !isDashboardView(template)) throw new Forbidden();
}

/** Whether a Metric has final values for at least two periods, as this person may read them: decides only which View a dropped
 * Metric starts with. A period waiting for Approval or sent back does not count (it would tell that a history exists), and an
 * Offered Metric of another Workspace is judged by what its Offer carries. Any failure answers false: the plain Number. */
async function hasTrend(actor: Actor, metricId: number): Promise<boolean> {
  try {
    if ((await notOwn(actor.workspaceId, [metricId])).length) return ((await readOfferedMetrics(actor, [metricId], "member"))[metricId]?.series.length ?? 0) >= 2;
    // A few rows, not two: a corrected period has several rows, which still count as one value.
    const { data, error } = await db().from("observations").select("period_start").eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).order("period_start", { ascending: false }).limit(50);
    if (error) return false;
    const held = await heldPeriods(actor.workspaceId, metricId);
    return new Set((data ?? []).map((r) => String(r.period_start)).filter((p) => !held.has(p))).size >= 2;
  } catch {
    return false;
  }
}

async function droppedSpec(actor: Actor, source: DropSource, dashboardId: number | null) {
  if (source?.type === "metric") {
    // An Offered Metric may be dropped too (spec 0088 ticket 5): the twin checks an Offer for an id that is not the Workspace's own.
    await assertSeesMetricsOrOffered(actor, [Number(source.id)]);
    // A Rating has no default View: it goes on as a Goal tile (spec 0122). The guard after this still decides the plan; an Offered Metric is never a Rating.
    // A Metric with fewer than two values has no trend to draw: it goes on as the plain Number, not Number + sparkline.
    const isRating = (await ratingIdsAmong(actor.workspaceId, [Number(source.id)])).length > 0;
    const t = TEMPLATES[isRating ? "goal" : (await hasTrend(actor, Number(source.id))) ? DEFAULT_TEMPLATE : "big-number"];
    return { template: t.id, metric_ids: [Number(source.id)], settings: t.settings, title: null as string | null, w: t.size.w, h: t.size.h };
  }
  if (source?.type === "widget") {
    const w = (await openOne("widgets", actor.workspaceId, (await db().from("widgets").select("*").eq("id", Number(source.id)).eq("workspace_id", actor.workspaceId).maybeSingle()).data)) as Widget | null;
    if (!w) throw new Forbidden();
    if (w.dashboard_id === null ? w.owner_id !== actor.personId : !(await dashboardRole(actor, w.dashboard_id))) throw new Forbidden();
    // A copy may only draw Metrics the actor sees, even from a dashboard shared with them.
    const s = settings(w.settings);
    // A Section's copy keeps the picks that its new dashboard shows the copier too; any other is dropped, never named.
    if (w.template === "section") {
      const picks = sectionPicks(s);
      const drawn = new Set(dashboardId !== null && picks.length ? await metricsDrawnOn(actor, dashboardId) : []);
      const seen: number[] = [];
      for (const m of picks.filter((x) => drawn.has(x))) if (await assertSeesMetricsOrOffered(actor, [m]).then(() => true, () => false)) seen.push(m);
      return { template: w.template, metric_ids: [], settings: await sectionSettings(actor, dashboardId, { ...s, sectionMetrics: seen }), title: w.title, ...TEMPLATES.section.size };
    }
    await assertSeesMetricsOrOffered(actor, widgetMetricIds(w.metric_ids ?? [], s));
    await assertQuestions(actor, questionsOfWidget(w.template, s));
    // A copy of a pinned analysis is a new save: the plan and sight are checked like a pin, and it keeps a result of the copier's own run, never the saver's.
    if (w.template === "analysis") {
      const recipe = readRecipe(s.analysis);
      if (!recipe) throw new Forbidden();
      await (await import("./analyses-save")).assertPinAllowed(actor, recipe);
      s.analysis = { ...recipe, ...(await keptWith(actor, recipe, recipeMetricIds(recipe))) };
    }
    // A copy of a Forecast or Correlation widget keeps a result of the copier's own run, never the saver's.
    else Object.assign(s, { analysis: (await keptTemplateSettings(actor, w.template, w.metric_ids ?? [], s)).analysis });
    // A widget that shows a Tag stays one in the copy, for a Tag the copier sees too.
    if (await checkTagSource(actor, w.template, s)) return { template: w.template, metric_ids: [], settings: s, title: w.title, w: w.w, h: w.h };
    return { template: w.template, metric_ids: w.metric_ids, settings: s, title: w.title, w: w.w, h: w.h };
  }
  if (source?.type === "template") return fromTeamTemplate(actor, Number(source.id), source.fills);
  if (source?.type !== "spec" || !isDashboardView(source.template)) throw new Forbidden();
  if (source.template === "note") {
    // Whatever Metrics were sent with it are dropped: a note draws none.
    return { template: source.template, metric_ids: [] as number[], settings: noteSettings(actor, source.settings), title: noteHeading(actor, source.title), ...TEMPLATES.note.size };
  }
  if (source.template === "section") {
    // A Section draws no Metric, so any sent as its own are dropped; those picked for its line are in its settings.
    return { template: source.template, metric_ids: [] as number[], settings: await sectionSettings(actor, dashboardId, source.settings), title: noteHeading(actor, source.title), ...TEMPLATES.section.size };
  }
  let metricIds = ids(source.metricIds);
  let s = visitorSettings(actor, fromBrowser(source.settings ?? TEMPLATES[source.template].settings));
  // "All Metrics tagged X" (spec 0038) replaces the list: nothing is stored of the Metrics the person sees now.
  if (await checkTagSource(actor, source.template, s)) metricIds = [];
  // "All Ratings I may see" (Goals overview, spec 0124) is kept as a setting and no list, like a Tag.
  if (await settleRatingSettings(actor, source.template, s, metricIds)) metricIds = [];
  // A widget of a Workspace's View Design draws the design as the Workspace keeps it, never one the browser made up.
  if (source.template === "design") s.design = await allowedDesign(actor, s.design);
  else delete s.design;
  if (source.template === "design" && !s.design) throw new Forbidden();
  // A pinned analysis names its Metrics in its recipe, kept in the list too so every reader of the list sees them; any other view keeps none.
  if (source.template === "analysis") {
    const recipe = readRecipe(s.analysis);
    if (!recipe) throw new Forbidden();
    metricIds = recipeMetricIds(recipe);
    // Who may save a paid question (spec 0116): refused in words before anything is made, every Metric of every Slot looked at first.
    const { assertPinAllowed } = await import("./analyses-save"); // lazy: avoids a load cycle through Feature Access
    await assertPinAllowed(actor, recipe);
    s.analysis = { ...recipe, ...(await keptWith(actor, recipe, metricIds)) };
    s = analysisOnly(s);
  } else delete s.analysis;
  await assertSeesMetricsOrOffered(actor, widgetMetricIds(metricIds, s));
  await assertQuestions(actor, questionsOfWidget(source.template, s));
  if (source.template !== "analysis") s = await keptTemplateSettings(actor, source.template, metricIds, s);
  const t = templateOf({ template: source.template, settings: s });
  // A new Goals overview is called by its own name unless a person typed one: it has no single Metric whose name could stand for it.
  const typed = title(visitorOptionalText(actor, source.title, "name")) ?? (holdsManyRatings(source.template) ? TEMPLATES[source.template].label : null);
  return { template: source.template, metric_ids: metricIds, settings: s, title: await analysisTitle(actor, source.template, metricIds, s, typed), w: t.size.w, h: t.size.h };
}

// A Widget that works out an Analysis on every read (a forecast, a correlation, what moves with it, a matrix, whether by its template,
// its own View Design or "Show forecast") is made only where the plan includes the question. Called after the sight check, so the plan
// sentence never shows that a Metric exists.
async function assertQuestions(actor: Actor, questions: readonly string[]): Promise<void> {
  if (!questions.length) return;
  const { assertQuestionsAllowed } = await import("./analyses-gate"); // lazy: avoids a load cycle through Feature Access
  await assertQuestionsAllowed(actor, questions);
}

// A changed widget and the plan: a question it did not ask before (a new view, "Show forecast" switched on, another design) is checked,
// so is every one of a new view; then the dated result of a Forecast or Correlation widget is set on the update.
async function applyQuestions(actor: Actor, cur: { template: string; settings: WidgetSettings | null; metric_ids: number[] | null }, template: string, changedTo: string | undefined,
  update: Record<string, unknown>, metricIdsNow: number[] | undefined, changed: boolean): Promise<void> {
  const next = (update.settings as WidgetSettings | undefined) ?? cur.settings;
  const asked = changedTo && changedTo !== cur.template ? [] : questionsOfWidget(cur.template, cur.settings);
  await assertQuestions(actor, questionsOfWidget(template, next).filter((q) => !asked.includes(q)));
  if (template === "analysis" || !changed) return;
  const kept = await keptTemplateSettings(actor, template, metricIdsNow ?? cur.metric_ids ?? [], next ?? {}, cur.settings?.analysis);
  if (update.settings || kept.analysis !== cur.settings?.analysis) update.settings = kept;
}

/** A Forecast or Correlation widget being saved keeps a dated result, as a pin does (readable after the plan lapses, sent only as a pin's
 * kept result is). Anything else under `settings.analysis` is dropped: a browser or a file never writes it. Call it after the sight check. */
export async function keptTemplateSettings(actor: Actor, template: string, metricIds: number[], from: WidgetSettings, had?: unknown): Promise<WidgetSettings> {
  const out = { ...from };
  delete out.analysis;
  const recipe = templateRecipe(template, metricIds);
  if (!recipe) return out;
  if (isRecipeOf(readRecipe(had), template, metricIds) && readKept(had)) return { ...out, analysis: had as WidgetSettings["analysis"] };
  // Without the question in the plan nothing is worked out.
  if (missingQuestion([recipe.entry], await analysesPlanOf(actor.workspaceId))) return out;
  const { kept } = await keptWith(actor, recipe, metricIds);
  return kept ? { ...out, analysis: { ...recipe, kept } as WidgetSettings["analysis"] } : out;
}

// The result kept with a pin of a question over own Metrics (analyses-save.ts): `{ kept }` or nothing; never over an Offered Metric.
async function keptWith(actor: Actor, recipe: NonNullable<ReturnType<typeof readRecipe>>, metricIds: number[]): Promise<{ kept?: KeptResult }> {
  const { keptResult } = await import("./analyses-save");
  const kept = await keptResult(actor, recipe, (await notOwn(actor.workspaceId, metricIds)).length > 0);
  return kept ? { kept } : {};
}

// A pinned analysis that is another question or over other Metrics is a new save: it needs the plan and sight like a pin. One that is the
// same keeps what it kept (a title or size change on a widget whose plan has lapsed is no new run), as does a browser's copy of it.
async function pinnedForUpdate(actor: Actor, current: unknown, sent: unknown, given: number[] | undefined) {
  const next = readRecipe(sent);
  if (!next) throw new Refused("That analysis can't be pinned.");
  const metricIds = given ?? recipeMetricIds(next);
  const had = readRecipe(current);
  if (had && JSON.stringify(had) === JSON.stringify(next)) return { analysis: (current ?? next) as WidgetSettings["analysis"], metricIds };
  await (await import("./analyses-save")).assertPinAllowed(actor, next, metricIds);
  return { analysis: { ...next, ...(await keptWith(actor, next, recipeMetricIds(next))) } as WidgetSettings["analysis"], metricIds };
}

/** Creates a dashboard owned by the actor; Guests create nothing. */
export async function createDashboard(actor: Actor, name: string): Promise<number> {
  assertCan(actor, "create");
  const { data, error } = await db().from("dashboards").insert({ name: visitorText(actor, String(name ?? ""), "name").trim().slice(0, 120) || "Untitled", owner_id: actor.personId, workspace_id: actor.workspaceId }).select("id").single();
  if (error || !data) throw new Error("The dashboard could not be created.");
  track(actor, "dashboard_created");
  return data.id;
}

/** The longest introduction a dashboard keeps. */
export const MAX_INTRO = 4000;

/** Changes a dashboard's name and introduction (spec 0013): its owner and Editors only, each change a Version. */
export async function saveDashboardText(actor: Actor, dashboardId: number, text: { name?: unknown; intro?: unknown }) {
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  await assertCanEditDashboard(actor, dashboardId);
  const update: Record<string, string> = {};
  if (text?.name !== undefined) {
    const name = visitorText(actor, String(text.name ?? ""), "name").trim().slice(0, 120);
    if (!name) throw new Error("Give the dashboard a name.");
    update.name = name;
  }
  // The introduction is sealed with the Workspace Key, bound to its dashboard (spec 0028).
  if (text?.intro !== undefined) update.intro = (await sealRow("dashboards", actor.workspaceId, { id: dashboardId, intro: visitorOptionalText(actor, String(text.intro ?? ""), "description").slice(0, MAX_INTRO) })).intro as string;
  if (!Object.keys(update).length) return;
  await ensureBaseline("dashboard", dashboardId, actor.personId);
  const { error } = await db().from("dashboards").update(update).eq("id", dashboardId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The dashboard could not be saved.");
  await recordVersion("dashboard", dashboardId, actor.personId);
}

/** Drops something onto a dashboard: always an independent copy (GLOSSARY: Widget). Without a position it lands in
 * the first free place in reading order. Returns the new widget's id. */
export async function placeWidget(actor: Actor, dashboardId: number, source: DropSource, pos?: { x: number; y: number }, opts: { confirmReveal?: boolean; expectedCount?: number } = {}): Promise<number> {
  // Who may put a Metric here is unchanged: the owner and Editors of the dashboard, for Metrics they see themselves (specFrom).
  await assertCanEditDashboard(actor, dashboardId);
  const spec = await specFrom(actor, source, dashboardId);
  if (spec.template === "funnel") { const problem = funnelListProblem(spec.metric_ids); if (problem) throw new Refused(problem); }
  // Whoever the dashboard is shown to (its owner too) sees the Metric from now on: the person who adds it must say they know (#2949).
  await assertRevealConfirmed(actor, { type: "dashboard", id: dashboardId }, widgetMetricIds(spec.metric_ids ?? [], spec.settings), opts.confirmReveal, opts.expectedCount);
  await assertOfferedFit(actor, widgetMetricIds(spec.metric_ids ?? [], spec.settings), dashboardId);
  await assertVisitorRoom(actor, dashboardId, spec.settings);
  // A dashboard that is shared shows only Metrics its recipients see (spec 0051, ticket 11).
  await visitorSharedStaysSeen(actor, "dashboard", dashboardId, widgetMetricIds(spec.metric_ids ?? [], spec.settings));
  // A Dashboard a Guest holds takes no calculated Metric over offered numbers that are for members only (spec 0104 ticket 5, gate a).
  await assertSharedMayShow(actor.workspaceId, { type: "dashboard", id: dashboardId }, widgetMetricIds(spec.metric_ids ?? [], spec.settings));
  await ensureBaseline("dashboard", dashboardId, actor.personId);
  let x = 0;
  let y = 0;
  if (pos) {
    x = Math.max(0, Math.min(11, Math.round(Number(pos.x) || 0)));
    y = Math.max(0, Math.min(10_000, Math.round(Number(pos.y) || 0)));
    // A Section always starts at the left edge: it spans the page.
    if (spec.template === "section") x = 0;
  } else {
    const { data: existing } = await db().from("widgets").select("x,y,w,h,template").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId);
    // A new Section goes below everything: in a gap further up it would take the cards under it into itself.
    ({ x, y } = spec.template === "section" ? { x: 0, y: Math.max(0, ...(existing ?? []).map((w) => w.y + w.h)) } : freePlaceIn(existing ?? [], spec.w, spec.h));
  }
  const placed = await insertSealed("widgets", actor.workspaceId, [{ ...spec, owner_id: actor.personId, dashboard_id: dashboardId, saved: false, x, y }]);
  await recordVersion("dashboard", dashboardId, actor.personId);
  track(actor, "widget_added", { view: spec.template });
  return placed[0].id as number;
}

/** Saves where the widgets of a dashboard sit and how large they are; only widgets of that dashboard move. */
export async function saveLayout(actor: Actor, dashboardId: number, items: { i: string; x: number; y: number; w: number; h: number }[]) {
  await assertCanEditDashboard(actor, dashboardId);
  await ensureBaseline("dashboard", dashboardId, actor.personId);
  const n = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  // A Section spans the page and is one row high, whatever a browser sent.
  const { data: bars, error } = await db().from("widgets").select("id").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId).eq("template", "section");
  if (error) throw new Error("The dashboard could not be read.");
  const sections = new Set((bars ?? []).map((b) => Number(b.id)));
  await Promise.all((Array.isArray(items) ? items.slice(0, 200) : []).map((it) =>
    db().from("widgets").update({ y: n(it.y, 0, 10_000), ...(sections.has(Number(it.i)) ? { x: 0, ...SECTION_SIZE } : { x: n(it.x, 0, 11), w: n(it.w, 1, 12), h: n(it.h, 1, 100) }) })
      .eq("id", Number(it.i)).eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId)));
  await recordVersion("dashboard", dashboardId, actor.personId);
}

/** The sight check of an edit; with `keepUnseen`, what the widget already drew need not be seen to stay on it. */
async function assertSeesNewMetrics(actor: Actor, cur: { metric_ids: number[] | null; settings: WidgetSettings }, ids: number[], keepUnseen: boolean | undefined) {
  const stays = new Set(keepUnseen ? widgetMetricIds(cur.metric_ids ?? [], cur.settings) : []);
  await assertSeesMetricsOrOffered(actor, ids.filter((m) => !stays.has(m)));
}

/** Consent when an edit draws a Metric the widget did not show before (#2949); split out of updateWidget to keep it readable. */
/** A Funnel's list is checked when the list changes or a widget becomes a Funnel (spec 0117). */
function assertFunnelList(template: string, now: number[] | undefined, was: number[] | null, newTemplate: string | undefined) {
  if (template !== "funnel" || !(now || newTemplate)) return;
  const problem = funnelListProblem(now ?? was);
  if (problem) throw new Refused(problem);
}

async function assertNewMetricsConfirmed(actor: Actor, cur: { dashboard_id: number | null; metric_ids: number[] | null; settings: WidgetSettings }, metricIdsNow: number[] | undefined, newSettings: WidgetSettings | undefined, confirmReveal: boolean | undefined, expectedCount?: number) {
  if (!(metricIdsNow || newSettings) || cur.dashboard_id === null) return;
  const had = new Set(widgetMetricIds(cur.metric_ids ?? [], cur.settings));
  await assertRevealConfirmed(actor, { type: "dashboard", id: cur.dashboard_id }, widgetMetricIds(metricIdsNow ?? cur.metric_ids ?? [], newSettings).filter((m) => !had.has(m)), confirmReveal, expectedCount);
}

/** Cleans the Rating settings a browser sent (the "all" source, the Scale of a Then and now) and says whether the stored list of Metrics must be empty. */
async function settleRatingSettings(actor: Actor, template: string, settings: WidgetSettings | undefined, metricIds: readonly number[] | undefined, current: readonly number[] | undefined = undefined): Promise<boolean> {
  if (!settings) return false;
  const all = cleanRatingSource(template, settings) || cleanWhatChanged(template, settings);
  await keepThenNowScale(actor, settings, all, metricIds ?? current ?? []);
  return all;
}

/** Changes a widget's template, settings, title or Metrics (including Free Layouts and composed stories). */
export async function updateWidget(actor: Actor, id: number, patch: { template?: TemplateId; settings?: WidgetSettings; title?: string | null; metricIds?: number[];
  /** A Section's picks were sent anew: each is checked, none is dropped as a stored one. */ strictPicks?: boolean }, opts: { confirmReveal?: boolean; expectedCount?: number;
  /** Set only by the core (`setWidgetMetrics`), never from a browser: Metrics already on the widget need no sight of the actor's to stay. */ keepUnseen?: boolean } = {}) {
  const cur = await editableWidget(actor, id);
  assertDashboardView(patch.template);
  // Where a Free Layout cannot be drawn it is kept as it is: not changed, and not turned into another view.
  if (cur.template === "canvas" || patch.template === "canvas") refuseFreeLayout();
  const own = ownUpdate(cur.template, patch.template);
  if (own) return own(actor, cur, patch);
  let metricIds = patch.metricIds ? ids(patch.metricIds) : undefined;
  const newSettings = patch.settings !== undefined ? visitorSettings(actor, fromBrowser(patch.settings, cur.settings?.canvasSeed)) : undefined;
  // A View Design of the Workspace, or the one the widget has; any other view keeps none (spec 0024).
  const template = patch.template ?? cur.template;
  // A pinned analysis stays one, and no other view becomes one: pin the result again instead (spec 0100 ticket 7b).
  if ((cur.template === "analysis") !== (template === "analysis")) throw new Refused("A pinned analysis stays one. Pin another result as a new widget instead.");
  if (template === "analysis" && newSettings) {
    newSettings.analysis ??= cur.settings?.analysis;
    const keep = analysisOnly(newSettings);
    for (const k of Object.keys(newSettings)) if (!(k in keep)) delete (newSettings as Record<string, unknown>)[k];
  } else if (newSettings) delete newSettings.analysis;
  if (template === "analysis" && newSettings?.analysis) { const pinned = await pinnedForUpdate(actor, cur.settings?.analysis, newSettings.analysis, metricIds); newSettings.analysis = pinned.analysis; metricIds = pinned.metricIds; }
  if (newSettings && template === "design") newSettings.design = await allowedDesign(actor, newSettings.design, cur.settings?.design);
  else if (newSettings) delete newSettings.design;
  if (patch.template === "design" && !(newSettings?.design ?? cur.settings?.design)) throw new Forbidden();
  // A Tag widget (spec 0038) keeps no list; one that stops being a Tag widget needs the list to show instead.
  let metricIdsNow = metricIds;
  const tagged = newSettings ? await checkTagSource(actor, template, newSettings) : tagSourceId(cur.settings) !== null && !patch.template;
  if (newSettings && !tagged && tagSourceId(cur.settings) && !metricIds?.length) throw new Refused("Pick the Metrics to show instead of the Tag.");
  if (patch.template && !newSettings && tagSourceId(cur.settings) && !takesTagSource({ template, settings: cur.settings })) throw new Refused("A widget that shows a Tag changes only to a view of a list of Metrics. Fix its list first.");
  if (tagged || (patch.template && !newSettings && tagSourceId(cur.settings))) metricIdsNow = [];
  if (await settleRatingSettings(actor, template, newSettings, metricIds, cur.metric_ids)) metricIdsNow = [];
  // A Funnel is an ordered list of 2 to 8 different Metrics (spec 0117): checked on the server whatever the browser sent.
  assertFunnelList(template, metricIdsNow, cur.metric_ids, patch.template);
  if (metricIdsNow || newSettings) await assertSeesNewMetrics(actor, cur, widgetMetricIds(metricIdsNow ?? cur.metric_ids ?? [], newSettings), opts.keepUnseen);
  // A Metric newly drawn here is shown to whoever sees the dashboard: the same consent as when a widget is added (#2949).
  await assertNewMetricsConfirmed(actor, cur, metricIdsNow, newSettings, opts.confirmReveal, opts.expectedCount);
  if (metricIdsNow || newSettings || patch.template) await assertOfferedFit(actor, widgetMetricIds(metricIdsNow ?? cur.metric_ids ?? [], newSettings ?? cur.settings), cur.dashboard_id, cur.id);
  if (metricIdsNow || newSettings) await visitorSharedStaysSeen(actor, "dashboard", cur.dashboard_id, widgetMetricIds(metricIdsNow ?? cur.metric_ids ?? [], newSettings ?? cur.settings));
  if ((metricIdsNow || newSettings) && cur.dashboard_id !== null) await assertSharedMayShow(actor.workspaceId, { type: "dashboard", id: cur.dashboard_id }, widgetMetricIds(metricIdsNow ?? cur.metric_ids ?? [], newSettings ?? cur.settings));
  if (newSettings) await assertVisitorRoom(actor, cur.dashboard_id, newSettings, id);
  // A Rating already on the widget stays; none is added (rating-widget-guard.ts).
  await assertNoRatingAdded(actor.workspaceId, cur, { metricIds: metricIdsNow, settings: newSettings, template: patch.template });
  const update: Record<string, unknown> = {};
  if (patch.title !== undefined) update.title = title(visitorOptionalText(actor, patch.title, "name"));
  // A pinned analysis's title is looked at again whenever its title or its recipe changes (see analysisTitle).
  if (template === "analysis" && (patch.title !== undefined || newSettings)) {
    const text = patch.title !== undefined ? (update.title as string | null) : cur.title;
    update.title = await analysisTitle(actor, template, metricIdsNow ?? cur.metric_ids ?? [], newSettings ?? cur.settings, text ?? null);
  }
  if (metricIdsNow) update.metric_ids = metricIdsNow;
  if (newSettings) update.settings = newSettings;
  if (patch.template) {
    update.template = patch.template;
    // A widget shown by quarter stays so in another view that draws a series (spec 0018).
    const keep = SHOWN_BY.includes(patch.template) && cur.settings?.display ? { display: cur.settings.display } : {};
    const tag = !newSettings && tagSourceId(cur.settings) ? { tagSource: cur.settings.tagSource } : {};
    update.settings = { ...TEMPLATES[patch.template].settings, ...keep, ...tag, ...(newSettings ?? {}) };
    if (patch.template === "design") update.settings = { ...designSettings((newSettings?.design ?? cur.settings.design)!.body), ...(newSettings ?? {}), design: newSettings?.design ?? cur.settings.design };
    // A free layout starts from the widget as it is, placed on the artboard when the editor first opens.
    // A composed story sent without panels starts with one: this Metric's change on the previous year, as period bars.
    if (patch.template === "story" && !newSettings?.panels) update.settings = { ...(update.settings as object), panels: [{ type: "period-bars", metricIds: cur.metric_ids ?? [], measure: "pct-yoy", periods: 6, highlight: "projection", projections: true }] };
  }
  // A question the widget did not ask before (a new view, "Show forecast" switched on, another design) needs the plan; so does every one of a new view.
  await applyQuestions(actor, cur, template, patch.template, update, metricIdsNow, !!(newSettings || patch.template || metricIdsNow));
  await writeWidget(actor, cur, update);
}

/** How a widget that draws no Metric is changed, or one asked to become such a widget; undefined for a view. */
const ownUpdate = (now: TemplateId, next: TemplateId | undefined) => (now === "note" || next === "note" ? updateNote : now === "section" || next === "section" ? updateSection : undefined);

/** Changes a Note Widget's heading, text or look. A note stays a note and a view stays a view: nothing a widget drew
 * is turned into words, or the other way round. */
async function updateNote(actor: Actor, cur: Widget, patch: Parameters<typeof updateWidget>[2]) {
  if (cur.template !== "note" || (patch.template && patch.template !== "note")) throw new Refused("A note widget stays a note widget. Add another widget instead.");
  if (patch.metricIds?.length) throw new Refused("A note widget draws no Metric.");
  const update: Record<string, unknown> = {};
  if (patch.settings !== undefined) {
    update.settings = noteSettings(actor, patch.settings);
    await assertVisitorRoom(actor, cur.dashboard_id, update.settings, cur.id);
  }
  if (patch.title !== undefined) update.title = noteHeading(actor, patch.title);
  if (Object.keys(update).length) await writeWidget(actor, cur, update);
}

/** Changes a Section's heading, its line or whether it starts folded. A Section stays one and no card becomes one. */
async function updateSection(actor: Actor, cur: Widget, patch: Parameters<typeof updateWidget>[2]) {
  if (cur.template !== "section" || (patch.template && patch.template !== "section")) throw new Refused("A Section stays a Section. Add another widget instead.");
  if (patch.metricIds?.length) throw new Refused("A Section draws no Metric itself. Pick the Metrics for its line in its settings.");
  const update: Record<string, unknown> = {};
  if (patch.settings !== undefined) {
    update.settings = await sectionSettings(actor, cur.dashboard_id, patch.settings, patch.strictPicks ? [] : sectionPicks(cur.settings));
    await assertVisitorRoom(actor, cur.dashboard_id, update.settings, cur.id);
  }
  if (patch.title !== undefined) update.title = noteHeading(actor, patch.title);
  if (Object.keys(update).length) await writeWidget(actor, cur, update);
}

/** Writes a widget's changed columns, its words sealed, as a Version of the widget and of its dashboard. */
async function writeWidget(actor: Actor, cur: Widget, update: Record<string, unknown>) {
  await ensureBaseline("widget", cur.id, actor.personId);
  if (cur.dashboard_id) await ensureBaseline("dashboard", cur.dashboard_id, actor.personId);
  const { error } = await db().from("widgets").update(await sealedPatch("widgets", actor.workspaceId, cur.id, update)).eq("id", cur.id).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The widget could not be updated.");
  await recordVersion("widget", cur.id, actor.personId);
  if (cur.dashboard_id) await recordVersion("dashboard", cur.dashboard_id, actor.personId);
}

/** Turns a widget into a team template, filled with these Metrics. */
export async function applyTemplate(actor: Actor, id: number, templateId: number, fills: number[][], opts: { confirmReveal?: boolean } = {}) {
  const cur = await editableWidget(actor, id);
  if (cur.template === "canvas") refuseFreeLayout();
  if (cur.template === "note") throw new Refused("A note widget stays a note widget. Add another widget instead.");
  if (cur.template === "section") throw new Refused("A Section stays a Section. Add another widget instead.");
  const w = await fromTeamTemplate(actor, templateId, fills);
  // The new kind counts: a Rating fills no number template, a Goal tile template takes exactly one Rating, and a Goal tile that stops being one keeps none.
  await assertNoRatingAdded(actor.workspaceId, cur, { metricIds: w.metric_ids ?? [], settings: w.settings, template: w.template });
  await assertVisitorRoom(actor, cur.dashboard_id, w.settings, id);
  await visitorSharedStaysSeen(actor, "dashboard", cur.dashboard_id, widgetMetricIds(w.metric_ids ?? [], w.settings));
  if (cur.dashboard_id !== null) {
    // The template draws Metrics from its fills: whoever newly sees one must be asked first (#2949).
    const had = new Set(widgetMetricIds(cur.metric_ids ?? [], cur.settings));
    await assertRevealConfirmed(actor, { type: "dashboard", id: cur.dashboard_id }, widgetMetricIds(w.metric_ids ?? [], w.settings).filter((m) => !had.has(m)), opts.confirmReveal);
  }
  await ensureBaseline("widget", id, actor.personId);
  if (cur.dashboard_id) await ensureBaseline("dashboard", cur.dashboard_id, actor.personId);
  const { error } = await db().from("widgets").update(await sealedPatch("widgets", actor.workspaceId, id, { template: w.template, metric_ids: w.metric_ids, settings: w.settings, w: w.w, h: w.h, ...(w.title ? { title: w.title } : {}) })).eq("id", id).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The template could not be applied.");
  await recordVersion("widget", id, actor.personId, { message: "Made from a template" });
  if (cur.dashboard_id) await recordVersion("dashboard", cur.dashboard_id, actor.personId);
}

/** Removes a widget from its dashboard, or a saved widget from its owner's Pool. */
export async function removeWidget(actor: Actor, id: number) {
  const cur = await editableWidget(actor, id);
  if (cur.dashboard_id) await ensureBaseline("dashboard", cur.dashboard_id, actor.personId);
  await db().from("widgets").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
  if (cur.dashboard_id) await recordVersion("dashboard", cur.dashboard_id, actor.personId);
}

/** Saves a copy of a widget, or an analysis result, into the actor's Pool; Guests create nothing. */
export async function saveToPool(actor: Actor, source: DropSource, name: string) {
  assertCan(actor, "create");
  const spec = await specFrom(actor, source);
  // A View that keeps assumptions of its own (forecast, what-if) or needs more than an Offer carries is never saved over an Offered Metric (spec 0100 decision 4); a crafted call fails as the picker does. Placing a widget is not touched.
  const refusal = offeredViewRefusal(spec.template);
  if (refusal && (await notOwn(actor.workspaceId, spec.metric_ids ?? [])).length) throw new Refused(refusal);
  await assertVisitorRoom(actor, null, spec.settings);
  // The 12-per-widget cap holds for a saved widget too, not only when it is placed.
  await assertOfferedFit(actor, widgetMetricIds(spec.metric_ids ?? [], spec.settings), null);
  const named = await analysisTitle(actor, spec.template, spec.metric_ids ?? [], spec.settings, title(visitorOptionalText(actor, name, "name")));
  // A note's name is also its heading, so it keeps to a heading's length.
  const [made] = await insertSealed("widgets", actor.workspaceId, [{ ...spec, title: spec.template === "note" || spec.template === "section" ? named?.slice(0, NOTE_HEADING_MAX) ?? null : named, owner_id: actor.personId, dashboard_id: null, saved: true }]);
  return Number((made as { id: number }).id);
}

/** Changes one of the actor's saved analyses: its name, and with `recipe` what it asks. A changed recipe passes the same checks as saving a new one. */
export async function changeSavedAnalysis(actor: Actor, id: number, change: { name: string | null; recipe: PinnedRecipe }): Promise<void> {
  assertCan(actor, "create");
  const spec = await specFrom(actor, { type: "spec", template: "analysis", metricIds: recipeMetricIds(change.recipe), settings: { analysis: change.recipe } });
  await assertVisitorRoom(actor, null, spec.settings);
  await assertOfferedFit(actor, widgetMetricIds(spec.metric_ids ?? [], spec.settings), null);
  const named = await analysisTitle(actor, "analysis", spec.metric_ids ?? [], spec.settings, title(visitorOptionalText(actor, change.name, "name")));
  const patch = await sealedPatch("widgets", actor.workspaceId, id, { metric_ids: spec.metric_ids, settings: spec.settings, title: named });
  const { data, error } = await db().from("widgets").update(patch).eq("id", id).eq("saved", true).eq("template", "analysis").eq("owner_id", actor.personId).eq("workspace_id", actor.workspaceId).select("id");
  if (error) throw new Error("The analysis could not be changed.");
  if (!data?.length) throw new Forbidden();
}

/** Deletes one of the actor's saved widgets. */
export async function deleteSavedWidget(actor: Actor, id: number) {
  await db().from("widgets").delete().eq("id", id).eq("saved", true).eq("owner_id", actor.personId).eq("workspace_id", actor.workspaceId);
}

/** Gives a dashboard a Theme of the workspace, or null to follow the team default. */
export async function setDashboardTheme(actor: Actor, dashboardId: number, themeId: number | null) {
  await assertCanEditDashboard(actor, dashboardId);
  // A Theme changes how everyone sees what the seed made: a visitor puts one on their own dashboards only.
  await refuseSeeded(actor, "dashboards", dashboardId);
  if (themeId !== null && !(await db().from("themes").select("id").eq("id", themeId).eq("workspace_id", actor.workspaceId).maybeSingle()).data) throw new Forbidden();
  await ensureBaseline("dashboard", dashboardId, actor.personId);
  await db().from("dashboards").update({ theme_id: themeId }).eq("id", dashboardId).eq("workspace_id", actor.workspaceId);
  await recordVersion("dashboard", dashboardId, actor.personId);
}

/** Gives a dashboard a Font Set of its own, or null to follow the team default and then its Theme's fonts. */
export async function setDashboardFontSet(actor: Actor, dashboardId: number, key: string | null) {
  await assertCanEditDashboard(actor, dashboardId);
  // Fonts, like a Theme, change how everyone sees what the seed made.
  await refuseSeeded(actor, "dashboards", dashboardId);
  if (key !== null && !fontSet(key)) throw new Refused("There is no such Font Set.");
  await ensureBaseline("dashboard", dashboardId, actor.personId);
  const { error } = await db().from("dashboards").update({ font_set: key }).eq("id", dashboardId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The fonts could not be changed.");
  await recordVersion("dashboard", dashboardId, actor.personId);
}

/** Splits wanted ids into the actor's own Metrics and Offered Metrics (spec 0088 ticket 9): an id that is not an own Metric of the Workspace
 * is treated as offered, and is refused unless the actor reads it as a member (never named, never told whether it exists). */
async function splitOffered(actor: Actor, wanted: number[]): Promise<{ own: number[]; offered: number[] }> {
  const own = new Set((await getMetrics(actor.workspaceId)).map((m) => m.id));
  const mine = wanted.filter((m) => own.has(m));
  const offered = wanted.filter((m) => !own.has(m));
  await assertSeesMetrics(actor, mine);
  await assertOfferedForCanvas(actor, offered);
  return { own: mine, offered };
}

/** Adds Metrics to the actor's Analysis Canvas, a scratch canvas of their own. An Offered Metric goes into the canvas row store of the Workspace (offered-canvas.ts). */
export async function canvasAdd(actor: Actor, metricIds: number[]) {
  const wanted = ids(metricIds);
  const { own, offered } = await splitOffered(actor, wanted);
  const have0 = (await canvasState(actor)).ids.length;
  if (offered.length) await writeOfferedCanvas(actor, offered.map((id, i) => ({ id, position: have0 + own.length + i, explains: false })), "add");
  const { data: existing } = await db().from("analysis_canvas").select("metric_id").eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId);
  const have = new Set((existing ?? []).map((e) => e.metric_id));
  const rows = own.filter((m) => !have.has(m)).map((m, i) => ({ user_id: actor.personId, metric_id: m, position: have.size + i }));
  if (rows.length) await db().from("analysis_canvas").insert(rows);
}

/** Takes a Metric off the actor's Analysis Canvas; if it was the one to explain, the mark moves to the next Metric. */
export async function canvasRemove(actor: Actor, metricId: number) {
  const { ids: before, explains } = await canvasState(actor);
  await db().from("analysis_canvas").delete().eq("user_id", actor.personId).eq("metric_id", metricId).eq("workspace_id", actor.workspaceId);
  await removeOfferedFromCanvas(actor, [metricId]);
  const next = markAfterRemoval(before, explains, metricId);
  if (next !== null && before.includes(metricId) && next !== explainedOf(before, explains)) await markExplained(actor, next);
}

/** Sets the Metrics on the actor's Analysis Canvas, in this order. The one to explain stays as it was if it is still there; `explains` names another (it must be one of them). */
export async function canvasSet(actor: Actor, metricIds: number[], explains?: number | null) {
  const wanted = ids(metricIds);
  const { own, offered } = await splitOffered(actor, wanted);
  const before = await canvasState(actor);
  const keep = explains != null && wanted.includes(explains) ? explains : before.explains !== null && wanted.includes(before.explains) ? before.explains : null;
  await db().from("analysis_canvas").delete().eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId);
  if (own.length) await db().from("analysis_canvas").insert(own.map((m) => ({ user_id: actor.personId, metric_id: m, position: wanted.indexOf(m), explains: m === keep })));
  // The offered rows are replaced as a whole (a person who sets the canvas has no other offered ones).
  if (offered.length) await writeOfferedCanvas(actor, offered.map((m) => ({ id: m, position: wanted.indexOf(m), explains: m === keep })), "set");
  else await clearOfferedCanvas(actor);
}

/** Marks which Metric on the actor's Analysis Canvas is the one to explain. A Metric that is not on it is refused in words; the order of the canvas is not touched. */
export async function canvasExplain(actor: Actor, metricId: number) {
  const { ids: on } = await canvasState(actor);
  if (!Number.isSafeInteger(metricId) || !on.includes(metricId)) throw new Error("That Metric is not on the canvas.");
  await markExplained(actor, metricId);
}

// Clears the mark and sets it on one row; the unique index allows only one.
async function markExplained(actor: Actor, metricId: number) {
  await db().from("analysis_canvas").update({ explains: false }).eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).eq("explains", true);
  await db().from("analysis_canvas").update({ explains: true }).eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).eq("metric_id", metricId);
  await markOfferedExplained(actor, metricId);
}


// How many periods back the history panel is sent Value Notes for: what its list of values shows.
const NOTE_PERIODS = 60;

/** A Metric's history for the history popover: every value, the Actions the actor may read, superseded values. */
export async function metricHistory(actor: Actor, metricId: number) {
  await assertSeesMetrics(actor, [metricId]);
  const ws = actor.workspaceId;
  const [{ data: obs }, actions, { data: superseded }] = await Promise.all([
    db().from("observations").select("*").eq("metric_id", metricId).eq("workspace_id", ws).order("period_start", { ascending: false }).order("created_at", { ascending: false }).limit(400),
    readableActions(ws, actor.personId, { metricId }).then((a) => [...a].sort((x, y) => y.created_at.localeCompare(x.created_at))),
    db().from("observation_history").select("*").eq("metric_id", metricId).eq("workspace_id", ws).order("superseded_at", { ascending: false }).limit(100),
  ]);
  // Values are sealed with the Workspace Key; one that does not open is left out, never shown as ciphertext.
  const opened = (rows: Record<string, unknown>[] | null, table: "observations" | "observation_history") => openRows(table, ws, rows, "display").then((r) => r.filter((x) => typeof x.value === "number").map(({ submitted_by_name: _name, entered_by_name: _enteredName, ...rest }) => rest)); // eslint-disable-line @typescript-eslint/no-unused-vars
  const [openedObs, openedHistory] = await Promise.all([opened(obs, "observations"), opened(superseded, "observation_history")]);
  // A Guest is never shown a value nobody has vouched for (AGENTS.md rule 3, spec 0107): the values of a period waiting for
  // approval or rejected, and their superseded values, stay out of what is sent to them. Members see the whole record.
  const held = actor.role === "guest" ? await heldPeriods(ws, metricId) : null;
  const notHeld = <T extends Record<string, unknown>>(rows: T[]) => (held ? rows.filter((r) => !held.has(String(r.period_start))) : rows);
  // Forecasts (spec 0131), asked for by name: listed with the values, each marked. They are never held or approved.
  const given = (await currentForecasts(ws, [metricId])).reverse().map((f) => ({ id: -f.seq, metric_id: f.metricId, period_start: f.period, value: f.value, submitter_id: f.submitterId, entered_by: f.enteredBy, source: f.source, created_at: f.createdAt, forecast: true }));
  const observations: Record<string, unknown>[] = [...given, ...notHeld(openedObs)];
  const history = notHeld(openedHistory);
  // A Guest does not see who submitted a value or who entered it for them (GLOSSARY: Guest): both ids go together.
  const forGuest = <T extends Record<string, unknown>>(rows: T[]) => (actor.role === "guest" ? rows.map(({ submitter_id: _s, entered_by: _e, ...rest }) => rest as unknown as T) : rows); // eslint-disable-line @typescript-eslint/no-unused-vars
  // The Value Notes of the periods the panel lists (spec 0064), as the note core gives them to this person. A calculated
  // Metric has no rows of its own, so its periods come from its series.
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.id === metricId);
  const periods = metric?.formula
    ? ((await seriesFor(ws, metrics, await visibleMetricIds(ws, actor.personId, metrics), [metricId])).series[metric.slug] ?? []).slice(-NOTE_PERIODS).map((p) => p.period)
    : [...new Set(observations.map((o) => String((o as { period_start?: unknown }).period_start)))].slice(0, NOTE_PERIODS);
  const notes = await currentValueNotes(actor, metricId, periods);
  return { observations: forGuest(observations), actions, superseded: forGuest(history), notes };
}

/** The Metrics on the actor's Analysis Canvas in this workspace, in order. */
export async function canvasMetricIds(actor: Actor): Promise<number[]> {
  return (await canvasState(actor)).ids;
}

/** The actor's Analysis Canvas: its Metrics in order and the one marked to explain (null: none marked, the first counts). */
export async function canvasState(actor: Actor): Promise<{ ids: number[]; explains: number | null }> {
  const { data } = await db().from("analysis_canvas").select("metric_id, position, explains").eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).order("position");
  // Offered Metrics held under a live Offer sit among the own ones by position; a row whose Offer ended is still listed here, and reads as nothing (the Analyze page says it is no longer available).
  const offered = await offeredCanvasRows(actor);
  const rows = [...(data ?? []).map((r) => ({ metric_id: r.metric_id as number, position: (r.position as number) ?? 0, explains: Boolean(r.explains) })), ...offered.map((r) => ({ metric_id: r.metric_id, position: r.position, explains: r.explains }))].sort((x, y) => x.position - y.position);
  return { ids: rows.map((r) => r.metric_id), explains: rows.find((r) => r.explains)?.metric_id ?? null };
}
