// Dashboards built by programs (spec 0014, with stories folded into dashboards by spec 0013; GLOSSARY: Dashboard,
// Finding, Widget Template, Dashboard Template, Access Key). A key with dashboards:read reads what its creator sees; one with dashboards:write builds as its
// creator, through the very functions the web app uses, so it may change only what the creator may change, and only
// while the creator's role may create. A key never shares, deletes, publishes a View Link, edits a Free Layout or saves a template: who sees what stays a decision people make. Every change
// it makes is a Version that names the key, so the owner can see it and restore what came before.
import { shownProvisional } from "./provisional";
import { lateForSections } from "./section-late";
import { isSection, sectionLine, sectionLineOf, sectionPicks, sectionText, widgetForReader, type SectionLineKind, withoutCutSectionWords } from "./section-rules";
import { resolveTagWidgets } from "./tag-widgets";
import { isDisplayPeriod, type DisplayPeriod } from "./display-periods";
import { assertCan, assertScope, Forbidden, type Actor, type KeyActor, creatorOf } from "./actor";
import { getCanvasData, visibleDashboards, visibleToPrograms } from "./access";
import { audit, auditedAsActor } from "./audit-log";
import { createDashboardFromTemplate, listDashboardTemplates } from "./dashboard-templates";
import { setAutoSnapshots } from "./auto-snapshots";
import { createDashboard, dashboardRole, MAX_INTRO, placeWidget, removeWidget, saveDashboardText, saveLayout, setDashboardFontSet, setDashboardTheme, updateWidget } from "./dashboards";
import { db } from "./db";
import { fontSet } from "./font-sets";
import { openOne, openRows } from "./sealed-columns";
import { sendStep } from "./send-snapshot";
import { withVersionNote } from "./versions";
import { widgetMetricIds } from "./widget-metrics";
import { TEMPLATES } from "./widget-templates";
import { getMetrics } from "./workspace-data";
import { openWorkflowRows } from "./workflow-rows";
import { workspaceToday } from "./workspace-clock";
import type { CanvasData, Metric, TemplateId, Widget, WidgetSettings, WidgetTemplate, Workflow } from "./types";

/** How a dashboard looks and takes its Snapshots: its Theme (by name, the way it is matched across installations) and Font Set, null for the team default, and how often a Snapshot is taken by itself (null: never). */
export type DashboardLook = { theme: string | null; font_set: string | null; snapshot_every: string | null; snapshot_wait_days: number };

/** Dashboards one key may create in any 24 hours. */
export const DASHBOARDS_PER_DAY = 50;
/** Widget and Finding changes one key may make in any 24 hours. */
export const CHANGES_PER_DAY = 500;

/** A request that names something it cannot use, such as a Metric the creator does not see or a view a key may not
 * place. The API answers 422 with the message, which never says whether a hidden Metric exists. */
export class Unusable extends Error {
  constructor(message: string) { super(message); this.name = "Unusable"; }
}

/** Built-in views a key may place: not a Free Layout (a drawing), not a Note Widget (a key reads one, and people write
 * them), not a composed Finding (its panels need the editor); Findings are added with addFindingWithKey instead. */
export const KEY_VIEWS = (Object.keys(TEMPLATES) as TemplateId[]).filter((id) => !["layout", "note", "slide"].includes(TEMPLATES[id].kind) && id !== "story" && id !== "design" && id !== "analysis"); // a pinned analysis is made from a result in the app, never by a key (a key reads no Offered Metric)

/** The few settings a key may set; anything else a widget can hold stays with the editor. */
export type KeySettings = { window?: number; showTarget?: boolean; showForecast?: boolean; numberLook?: "trend" | "calm"; rows?: number; display?: DisplayPeriod | null };

/** A Finding's words, as plain text; Placeholders such as {metric} or {change yoy} are filled in when it is drawn. An
 * empty text falls back to words drawn from the data. */
export type FindingWords = { kicker?: string; headline?: string; subline?: string; footnote?: string; source?: string };

const WORD_LIMITS: Record<keyof FindingWords, number> = { kicker: 200, headline: 200, subline: 200, footnote: 500, source: 200 };

/** A dashboard as a program sees it in a list. */
export type ApiDashboardSummary = { id: number; name: string; role: "owner" | "editor" | "viewer"; path: string };

/** One widget as a program sees it: what it shows, never its settings (which can hold a Free Layout's drawing and
 * are not needed to decide what to change) and never values (read those per Metric). */
export type ApiWidget = { id: number; view: TemplateId; title: string | null; metrics: string[]; x: number; y: number; w: number; h: number; words?: FindingWords; note?: ApiNote; section?: ApiSection; display?: DisplayPeriod; numberLook?: "calm" };

/** What a Note Widget says, for a program: its plain text and whether it is highlighted. Its heading is the title. */
export type ApiNote = { text: string; highlighted: boolean };

/** A Section (GLOSSARY: Section), for a program: what the line beside its heading is set to say, the words or the Metrics (slugs) it is set to, whether it starts folded, and the line itself as this
 * key's creator reads it now ("" when there is nothing to say). Its heading is the title; every widget after it, up to the next Section, belongs to it. */
export type ApiSection = { line: SectionLineKind; words?: string; metrics: string[]; folded: boolean; says: string };

/** What a key sets of a Section; the Metrics are slugs of Metrics that a widget on the dashboard draws. */
export type KeySection = { line?: SectionLineKind; words?: string; metrics?: string[]; folded?: boolean };

/** The note of a widget as a program sees it, or nothing for any other widget. */
export const noteOf = (w: Pick<Widget, "template" | "settings">): { note?: ApiNote } =>
  (w.template === "note" ? { note: { text: String(w.settings?.note ?? ""), highlighted: w.settings?.noteHighlight === true } } : {});

/** A dashboard with its introduction and its widgets, in reading order. */
export type ApiDashboard = ApiDashboardSummary & DashboardLook & { intro: string; widgets: ApiWidget[]; provisional?: { metric: string; asOf: string }[];
  /** Only after making one from a Dashboard Template: widgets left out because the plan lacks their Analysis question. */ left_out?: string[] };

/** A template as a program sees it: a built-in view, a team Widget Template or a Dashboard Template, with its Slots
 * and the Metrics suggested for each (only those the creator sees). */
export type ApiTemplate = { id: string | number; kind: "view" | "widget" | "dashboard"; name: string; description: string; slots: { label: string; multiple: boolean; suggested: string[] }[] };


const pathOf = (d: { id: number }) => `/dashboards/${d.id}`;

/** Whether a widget is a Finding, which carries words a key may write. */
const isFinding = (w: Pick<Widget, "template">) => TEMPLATES[w.template]?.kind === "story";

/** Runs a change as the key's creator, with every Version it records naming the key. */
export async function asKey<T>(actor: KeyActor, fn: (creator: Actor) => Promise<T>): Promise<T> {
  assertScope(actor, "dashboards:write");
  // Changes check only the role on one dashboard, and a Guest can be an Editor there: a key builds only while its
  // creator's role may create, as the scope promises.
  assertCan(creatorOf(actor), "create");
  const { data } = await db().from("access_keys").select("name").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  const name = (data?.name as string | undefined) ?? null;
  return withVersionNote(name ? `Changed through the API (key “${name}”)` : "Changed through the API", () => fn(creatorOf(actor)));
}

/** Whether what is written on this dashboard reaches people outside Ziffr. */
async function shownOutside(ws: string, dashboardId: number): Promise<boolean> {
  // A day of margin: a link is counted as live a little longer rather than too short.
  const today = await workspaceToday(ws, new Date(Date.now() - 86400000));
  const [links, board, mail] = await Promise.all([
    db().from("view_links").select("id", { count: "exact", head: true }).eq("object_type", "dashboard").eq("object_id", dashboardId).is("revoked_at", null).gte("expires_at", today),
    db().from("dashboards").select("snapshot_every").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle(),
    db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("snapshot_dashboard_id", dashboardId),
  ]);
  if (links.error || board.error || mail.error) throw new Error("The dashboard could not be checked.");
  return Boolean(links.count || board.data?.snapshot_every || mail.count) || sentByWorkflow(ws, dashboardId);
}

/** Whether a Workflow's Send Snapshot step names this dashboard, sent yet or not; unreadable Workflows count as yes. */
async function sentByWorkflow(ws: string, dashboardId: number): Promise<boolean> {
  try {
    const { data, error } = await db().from("workflows").select("id, config").eq("workspace_id", ws);
    if (error) return true;
    const flows = (await openWorkflowRows(ws, data)) as unknown as Pick<Workflow, "config">[];
    return flows.some((f) => sendStep(f.config)?.dashboardId === dashboardId);
  } catch {
    return true;
  }
}

/** Whether the call is an assistant's: said to be one, or a key that is not a program's (an unreadable row counts). */
async function isAssistants(actor: KeyActor, assistant: boolean | undefined): Promise<boolean> {
  const { data } = await db().from("access_keys").select("kind").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  return Boolean(assistant) || data?.kind !== "program";
}

/** What a call says about who makes it. */
export type KeyCall = { assistant?: boolean };

/** The one guard for words: an assistant does not write them onto a dashboard that is shown outside (a View Link,
 * automatic Snapshots, a mailed Snapshot, a Workflow that sends its Snapshot). Call it wherever a key's call would put words on a dashboard. */
export async function assertMayWriteWords(actor: KeyActor, dashboardId: number, words: boolean, call: KeyCall): Promise<void> {
  if (!words || !(await isAssistants(actor, call.assistant)) || !(await shownOutside(actor.workspaceId, dashboardId))) return;
  throw new Unusable("This dashboard is shown outside Ziffr (a View Link or Snapshots), so an assistant does not write words on it. Write them in Ziffr.");
}

/** The Metrics the creator sees, by slug and by id. */
export async function seenMetrics(actor: Pick<Actor, "workspaceId" | "personId">) {
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
  const visible = metrics.filter((m) => seen.has(m.id));
  return { bySlug: new Map(visible.map((m) => [m.slug, m])), byId: new Map(visible.map((m) => [m.id, m])) };
}

/** Ids for slugs the creator sees; any other slug is unusable, with the same words whether it exists or not. */
export function idsFor(bySlug: Map<string, Metric>, slugs: unknown): number[] {
  const list = Array.isArray(slugs) ? slugs.slice(0, 50).map(String) : [];
  return list.map((s) => {
    const m = bySlug.get(s);
    if (!m) throw new Unusable(`No Metric “${s.slice(0, 100)}” that the key's creator sees.`);
    return m.id;
  });
}

/** The dashboard with the creator's role on it, or Forbidden (404) when they do not see it. */
export async function visible(actor: Pick<Actor, "workspaceId" | "personId">, id: number) {
  if (!Number.isInteger(id)) throw new Forbidden();
  const d = (await visibleDashboards(actor.workspaceId, actor.personId)).find((x) => x.id === id);
  if (!d) throw new Forbidden();
  return d;
}

/** A widget of this dashboard, or Forbidden. */
export async function widgetOn(actor: Pick<Actor, "workspaceId">, dashboardId: number, widgetId: number): Promise<Widget> {
  if (!Number.isInteger(widgetId)) throw new Forbidden();
  const { data } = await db().from("widgets").select("*").eq("id", widgetId).eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data) throw new Forbidden();
  return (await openOne("widgets", actor.workspaceId, data)) as Widget;
}

const summary = (d: { id: number; name: string; role: string }): ApiDashboardSummary => ({
  id: d.id, name: d.name, role: d.role === "owner" || d.role === "editor" ? d.role : "viewer", path: pathOf(d),
});

function wordsOf(s: WidgetSettings): FindingWords {
  return { kicker: s.kicker ?? "", headline: s.headline ?? "", subline: s.subline ?? "", footnote: s.footnote ?? "", source: s.source ?? "" };
}

/** Only the allowed settings, in their ranges; anything else was refused by the API's schema already. */
function keySettings(s: KeySettings | undefined): WidgetSettings {
  const out: WidgetSettings = {};
  if (!s) return out;
  if (Number.isInteger(s.window)) out.window = Math.max(1, Math.min(120, s.window!));
  if (typeof s.showTarget === "boolean") out.showTarget = s.showTarget;
  if (typeof s.showForecast === "boolean") out.showForecast = s.showForecast;
  // The Number widget's look: "trend" is stored as no setting, so it also clears a "calm" the widget had.
  if (s.numberLook === "calm") out.numberLook = "calm";
  else if (s.numberLook === "trend") out.numberLook = undefined;
  if (Number.isInteger(s.rows)) out.rows = Math.max(1, Math.min(50, s.rows!));
  // Show by (spec 0018): a Display Period, or null for the Metric's own period (an absent key leaves it as it is).
  if (isDisplayPeriod(s.display)) out.display = s.display;
  else if (s.display === null) out.display = undefined;
  return out;
}

/** Finding words cut to their limits; an empty text removes the word, so the data's own words show. */
function cleanWords(words: FindingWords): WidgetSettings {
  const out: Record<string, string | undefined> = {};
  for (const k of Object.keys(WORD_LIMITS) as (keyof FindingWords)[]) {
    if (words[k] === undefined) continue;
    const t = String(words[k] ?? "").trim().slice(0, WORD_LIMITS[k]);
    out[k] = t || undefined;
  }
  return out as WidgetSettings;
}

/** The dashboards the key's creator sees, by id, a page at a time (scope dashboards:read). */
export async function listDashboardsWithKey(actor: KeyActor, opts: { after?: number | null; limit?: number } = {}) {
  assertScope(actor, "dashboards:read");
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 50) || 50, 1), 100);
  const all = (await visibleDashboards(actor.workspaceId, actor.personId))
    .filter((d) => !d.archived_at && (opts.after == null || d.id > opts.after))
    .sort((a, b) => a.id - b.id);
  const items = all.slice(0, limit).map(summary);
  return { items, next: all.length > limit ? items[items.length - 1].id : null };
}

/** One dashboard with its introduction and its widgets in reading order (scope dashboards:read). A widget's Metrics are named by
 * slug, and only those the creator sees; a dashboard shared with them makes its Metrics visible to them anyway. */
export async function getDashboardWithKey(actor: KeyActor, id: number): Promise<ApiDashboard> {
  assertScope(actor, "dashboards:read");
  return asSeen(actor, Number(id));
}

/** How each Section of a dashboard reads for this person through a program. Visibility: the line is written from `byId` alone, the Metrics the creator sees through programs, so a hidden one is
 * neither counted nor named, and words typed about a whole Section stay behind
 * where the program may not read every Metric of its Widgets. One read for all of them, and none where no Section has a line to work out. */
async function sectionsAsSeen(actor: Pick<Actor, "workspaceId" | "personId">, rows: Widget[], byId: Map<number, Metric>): Promise<(w: Widget) => ApiSection> {
  // A Tag widget is counted as this person gets it, as on their screen.
  const resolved = rows.some(isSection) ? await resolveTagWidgets(actor as Actor, rows) : rows;
  const seen = resolved.map((w) => widgetForReader(w, (id) => byId.has(id)));
  const widgets = withoutCutSectionWords(resolved.map((w, i) => (isSection(w) ? seen[i]! : w)), seen.filter((w) => w !== null));
  // After the cut: a Section that lost its words works its line out.
  const counted = widgets.some((w) => isSection(w) && ["problems", "metrics"].includes(sectionLineOf(w.settings)));
  const drawn = [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings)))].filter((id) => byId.has(id));
  let data: CanvasData | null = null;
  if (counted) {
    const all = await getCanvasData(actor.workspaceId, actor.personId, { cells: drawn, seriesOf: (visible) => visible.filter((m) => drawn.includes(m.id)).map((m) => m.id) });
    const metrics = all.metrics.filter((m) => byId.has(m.id));
    data = { ...all, metrics, late: await lateForSections(actor.workspaceId, widgets, metrics) };
  }
  return (w) => {
    const own = widgets.find((x) => x.id === w.id)!;
    const s = own.settings ?? {};
    const line = sectionLineOf(s);
    return {
      line, ...(s.sectionWords ? { words: s.sectionWords } : {}), folded: s.sectionFolded === true,
      metrics: sectionPicks(s).flatMap((id) => byId.get(id)?.slug ?? []),
      says: line === "words" ? s.sectionWords ?? "" : data ? sectionText(sectionLine(own, widgets, data)) : "",
    };
  };
}

/** A Section's settings from what a key sent, over those it has: Metrics by slug, only ones the creator sees. The core checks the rest (dashboards.ts). */
function keySection(cur: WidgetSettings, sent: KeySection | undefined, bySlug: Map<string, Metric>): WidgetSettings {
  const { line, words, metrics, folded } = sent ?? {};
  return {
    ...cur,
    ...(line !== undefined ? { sectionLine: line } : {}),
    ...(words !== undefined ? { sectionWords: String(words) } : {}),
    ...(metrics !== undefined ? { sectionMetrics: idsFor(bySlug, metrics) } : {}),
    ...(folded !== undefined ? { sectionFolded: folded === true } : {}),
  };
}

/** A dashboard as getDashboardWithKey shows it, without the scope check: what a key just changed is answered back
 * even when it may not read dashboards otherwise. */
async function asSeen(actor: Pick<Actor, "workspaceId" | "personId">, id: number): Promise<ApiDashboard> {
  const d = await visible(actor, Number(id));
  const [{ data }, { byId }] = await Promise.all([
    db().from("widgets").select("*").eq("dashboard_id", d.id).eq("workspace_id", actor.workspaceId).order("y").order("x").order("id"),
    seenMetrics(actor),
  ]);
  const rows = (await openRows("widgets", actor.workspaceId, data)) as Widget[];
  // The Metrics here that show a Provisional value (spec 0149): only of those the creator sees, the mark and no number.
  const drawn = [...new Set(rows.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings)))].filter((m) => byId.has(m));
  const [section, early] = await Promise.all([sectionsAsSeen(actor, rows, byId), shownProvisional(actor.workspaceId, drawn, false, (id) => byId.has(id))]);
  const provisional = drawn.flatMap((m) => early[m] ? [{ metric: byId.get(m)!.slug, asOf: early[m].asOf }] : []);
  const widgets = rows.map((w): ApiWidget => {
    // A widget over a Metric the program may not read keeps its place; the words typed about that Metric stay behind.
    const closed = !widgetForReader(w, (m) => byId.has(m));
    return {
      ...(isSection(w) ? { section: section(w) } : {}),
      id: w.id, view: w.template, title: closed ? null : w.title, x: w.x, y: w.y, w: w.w, h: w.h,
      metrics: [...new Set(widgetMetricIds(w.metric_ids ?? [], w.settings))].map((m) => byId.get(m)?.slug).filter((s): s is string => Boolean(s)),
      ...(isFinding(w) && !closed ? { words: wordsOf(w.settings ?? {}) } : {}),
      ...(closed ? {} : noteOf(w)),
      // The one setting that changes which numbers a widget shows, so a program can tell quarters from months.
      ...(isDisplayPeriod(w.settings?.display) ? { display: w.settings.display } : {}),
      ...(w.settings?.numberLook === "calm" ? { numberLook: "calm" as const } : {}),
    };
  });
  return { ...summary(d), intro: d.intro ?? "", ...(await lookOf(actor.workspaceId, d.id)), widgets, ...(provisional.length ? { provisional } : {}) };
}

/** The look of a dashboard the caller has already checked the actor sees. */
async function lookOf(ws: string, id: number): Promise<DashboardLook> {
  const { data } = await db().from("dashboards").select("theme_id, font_set, snapshot_every, snapshot_wait_days").eq("id", id).eq("workspace_id", ws).single();
  const theme = data?.theme_id ? (await db().from("themes").select("name").eq("id", data.theme_id).eq("workspace_id", ws).maybeSingle()).data : null;
  return { theme: theme ? String(theme.name) : null, font_set: data?.font_set ?? null, snapshot_every: data?.snapshot_every ?? null, snapshot_wait_days: Number(data?.snapshot_wait_days ?? 0) };
}

/** The id of the one Theme of the Workspace with this name, whatever its letters' case. */
async function themeNamed(ws: string, name: string): Promise<number> {
  const { data } = await db().from("themes").select("id, name").eq("workspace_id", ws);
  const found = (data ?? []).filter((t) => String(t.name).toLowerCase() === name.trim().toLowerCase());
  if (found.length !== 1) throw new Unusable(found.length ? "Several Themes have that name; rename one first." : "There is no such Theme.");
  return Number(found[0].id);
}

/** Creates an empty dashboard owned by the key's creator, with an introduction if given (scope dashboards:write).
 * The Audit Log names the key. */
export async function createDashboardWithKey(actor: KeyActor, input: { name: string; intro?: string }): Promise<ApiDashboard> {
  const id = await asKey(actor, async (creator) => {
    const made = await createDashboard(creator, input.name);
    if (input.intro) await saveDashboardText(creator, made, { intro: String(input.intro).slice(0, MAX_INTRO) });
    await audit(creator, { kind: "dashboard.created", object: { type: "dashboard", id: made, name: String(input.name ?? "").slice(0, 120) }, accessKeyId: Number(actor.key.id), details: { via: "api" } });
    return made;
  });
  return asSeen(actor, id);
}

/** Makes a dashboard owned by the key's creator from a Dashboard Template, with Metrics by slug per Slot (scope
 * dashboards:write). */
export async function createDashboardFromTemplateWithKey(actor: KeyActor, input: { template: string | number; name?: string; fills: string[][] }): Promise<ApiDashboard> {
  const leftOut: string[] = [];
  const id = await asKey(actor, async (creator) => {
    const { bySlug } = await seenMetrics(creator);
    const fills = (Array.isArray(input.fills) ? input.fills.slice(0, 50) : []).map((f) => idsFor(bySlug, f));
    const templates = await listDashboardTemplates(creator);
    const t = templates.find((x) => String(x.id) === String(input.template));
    if (!t) throw new Unusable("No such Dashboard Template; see GET /templates?kind=dashboard.");
    if (t.slots.length !== fills.length || t.slots.some((s, i) => !fills[i].length || (!s.multiple && fills[i].length !== 1))) {
      throw new Unusable(`Fill each of the template's ${t.slots.length} Slots in order: ${t.slots.map((s) => `${s.label} (${s.multiple ? "one or more" : "one"})`).join(", ")}.`);
    }
    const made = await createDashboardFromTemplate(creator, { template: t.id, name: input.name ?? "", fills }, leftOut);
    await audit(creator, { kind: "dashboard.created", object: { type: "dashboard", id: made, name: String(input.name || t.name).slice(0, 120) }, accessKeyId: Number(actor.key.id), details: { via: "api", kind: "dashboard", template: t.name } });
    return made;
  });
  return { ...(await asSeen(actor, id)), ...(leftOut.length ? { left_out: leftOut } : {}) };
}

/** What a key adds to a dashboard: a built-in view with Metrics, or a team Widget Template with its Slots filled. */
export type KeyWidgetInput = { view?: TemplateId; template?: number; metrics?: string[]; fills?: string[][]; title?: string | null; settings?: KeySettings; section?: KeySection; confirmReveal?: boolean };

/** Adds a widget to a dashboard the creator may change, in the first free place (scope dashboards:write). Answers
 * the widget as programs see it. */
export async function addWidgetWithKey(actor: KeyActor, dashboardId: number, input: KeyWidgetInput, call: KeyCall = {}): Promise<ApiWidget> {
  const widgetId = await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const { bySlug } = await seenMetrics(creator);
    // A Widget Template may carry a title, words or a View Design of its own, so placing one counts as writing.
    await assertMayWriteWords(actor, d.id, input.template !== undefined || Boolean(input.title) || Boolean(input.section?.words), call);
    if (input.template !== undefined) {
      const { data } = await db().from("team_templates").select("id, kind, slots").eq("id", Number(input.template)).eq("workspace_id", creator.workspaceId).maybeSingle();
      const t = data as Pick<WidgetTemplate, "id" | "kind" | "slots"> | null;
      if (!t || t.kind !== "widget") throw new Unusable("No such Widget Template; see GET /templates?kind=widget.");
      const fills = (input.fills ?? []).map((f) => idsFor(bySlug, f));
      if (t.slots.length !== fills.length || t.slots.some((s, i) => !fills[i].length || (!s.multiple && fills[i].length !== 1))) throw new Unusable(`Fill each of the template's ${t.slots.length} Slots in order.`);
      return placeWidget(creator, d.id, { type: "template", id: t.id, fills }, undefined, { confirmReveal: input.confirmReveal === true });
    }
    const view = input.view ?? "number";
    if (!KEY_VIEWS.includes(view)) throw new Unusable(`A key may place these views: ${KEY_VIEWS.join(", ")}.`);
    if (view === "section") {
      if (input.metrics?.length || input.settings) throw new Unusable("A Section draws no Metric itself: set its line in “section”.");
      return placeWidget(creator, d.id, { type: "spec", template: view, metricIds: [], settings: keySection({}, input.section, bySlug), title: input.title ?? undefined });
    }
    if (input.section) throw new Unusable("“section” is only for the view “section”.");
    const metricIds = idsFor(bySlug, input.metrics);
    if (!metricIds.length) throw new Unusable("Name at least one Metric.");
    return placeWidget(creator, d.id, { type: "spec", template: view, metricIds, settings: { ...TEMPLATES[view].settings, ...keySettings(input.settings) }, ...(input.title ? { title: input.title } : {}) }, undefined, { confirmReveal: input.confirmReveal === true });
  });
  return (await asSeen(actor, Number(dashboardId))).widgets.find((w) => w.id === widgetId)!;
}

/** Changes a widget's view, Metrics, title or allowed settings (scope dashboards:write). A Free Layout and a composed
 * Finding are refused: the first is a drawing, the second's words are changed with updateFindingWithKey. */
export async function updateWidgetWithKey(actor: KeyActor, dashboardId: number, widgetId: number, input: Omit<KeyWidgetInput, "template" | "fills"> & { x?: number; y?: number; w?: number; h?: number }, call: KeyCall = {}): Promise<ApiWidget> {
  await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const cur = await widgetOn(creator, d.id, Number(widgetId));
    const moves = [input.x, input.y, input.w, input.h].some((v) => v !== undefined);
    const move = () => saveLayout(creator, d.id, [{ i: String(cur.id), x: input.x ?? cur.x, y: input.y ?? cur.y, w: input.w ?? cur.w, h: input.h ?? cur.h }]);
    // Where a widget sits can be changed for every widget, as dragging it does.
    if (moves && [input.view, input.metrics, input.settings, input.title, input.section].every((v) => v === undefined)) return move();
    if (!KEY_VIEWS.includes(cur.template)) throw new Unusable(isFinding(cur) ? "Change a Finding's words with PATCH /dashboards/{id}/findings/{findingId}." : "This widget can only be changed in Ziffr.");
    if (input.view !== undefined && !KEY_VIEWS.includes(input.view)) throw new Unusable(`A key may use these views: ${KEY_VIEWS.join(", ")}.`);
    await assertMayWriteWords(actor, d.id, Boolean(input.title) || Boolean(input.section?.words), call);
    const { bySlug } = await seenMetrics(creator);
    if (cur.template === "section" || input.view === "section") {
      if (cur.template !== "section" || (input.view && input.view !== "section")) throw new Unusable("A Section stays a Section. Add another widget instead.");
      if (input.metrics?.length || input.settings) throw new Unusable("A Section draws no Metric itself: set its line in “section”.");
      await updateWidget(creator, cur.id, { ...(input.section ? { settings: keySection(cur.settings ?? {}, input.section, bySlug), strictPicks: input.section.metrics !== undefined } : {}), ...(input.title !== undefined ? { title: input.title } : {}) });
      if (moves) await move();
      return;
    }
    if (input.section) throw new Unusable("“section” is only for the view “section”.");
    const metricIds = input.metrics !== undefined ? idsFor(bySlug, input.metrics) : undefined;
    if (metricIds && !metricIds.length) throw new Unusable("Name at least one Metric.");
    const settings = input.settings ? { ...(input.view ? TEMPLATES[input.view].settings : cur.settings), ...keySettings(input.settings) } : undefined;
    // updateWidget checks the creator may change the widget and sees its Metrics, and records the Versions.
    await updateWidget(creator, cur.id, {
      ...(input.view && input.view !== cur.template ? { template: input.view } : {}),
      ...(settings ? { settings } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(metricIds ? { metricIds } : {}),
    }, { confirmReveal: input.confirmReveal === true });
    if (moves) await move();
  });
  return (await asSeen(actor, Number(dashboardId))).widgets.find((w) => w.id === Number(widgetId))!;
}

/** Removes a widget or a Finding from a dashboard the creator may change (scope dashboards:write). The dashboard's
 * Version keeps it, so it can be restored. */
export async function removeWidgetWithKey(actor: KeyActor, dashboardId: number, widgetId: number): Promise<void> {
  await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const cur = await widgetOn(creator, d.id, Number(widgetId));
    // A Free Layout is a drawing only Ziffr changes, removing it included; a Finding may go.
    if (!KEY_VIEWS.includes(cur.template) && !isFinding(cur)) throw new Unusable("This widget can only be changed in Ziffr.");
    await removeWidget(creator, cur.id);
  });
}

/** What a key may change of a dashboard itself; `theme` is a Theme's name, null follows the team default. */
export type DashboardChange = { name?: string; intro?: string; theme?: string | null; font_set?: string | null; snapshot_every?: string | null; snapshot_wait_days?: number };

/** Changes a dashboard's name, introduction, Theme, Font Set or automatic Snapshots (scope dashboards:write), each through
 * the function the screen uses, so only an editor (for Snapshots, the owner) can. */
export async function updateDashboardWithKey(actor: KeyActor, dashboardId: number, input: DashboardChange, call: KeyCall = {}): Promise<ApiDashboard> {
  await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    // Looked up and checked before the first change.
    await assertMayWriteWords(actor, d.id, input.name !== undefined || input.intro !== undefined, call);
    if (typeof input.font_set === "string" && !fontSet(input.font_set)) throw new Unusable("There is no such Font Set.");
    const theme = input.theme === undefined || input.theme === null ? input.theme : await themeNamed(creator.workspaceId, input.theme);
    const snapshots = input.snapshot_every !== undefined || input.snapshot_wait_days !== undefined;
    const now = snapshots ? await lookOf(creator.workspaceId, d.id) : null;
    // They see the dashboard, so their role on it is named rather than answered as not found.
    const role = snapshots || theme !== undefined || input.font_set !== undefined ? await dashboardRole(creator, d.id) : null;
    if (snapshots && role !== "owner") throw new Forbidden("Only the dashboard's owner sets its automatic Snapshots.");
    if ((theme !== undefined || input.font_set !== undefined) && role !== "owner" && role !== "editor") throw new Forbidden("Only the dashboard's owner and Editors change its look.");
    // An assistant may stop automatic Snapshots, never start them or change how often: that is what shows the dashboard outside.
    if (now && input.snapshot_every && input.snapshot_every !== now.snapshot_every && (await isAssistants(actor, call.assistant)))
      throw new Unusable("An assistant does not turn on automatic Snapshots or change how often they are taken. Do that in Ziffr.");
    // First, as the strictest (owner only).
    if (now) await auditedAsActor(actor, () => setAutoSnapshots(creator, d.id, { every: input.snapshot_every === undefined ? now.snapshot_every : input.snapshot_every, waitDays: input.snapshot_wait_days ?? now.snapshot_wait_days }));
    if (input.name !== undefined || input.intro !== undefined) await saveDashboardText(creator, d.id, { name: input.name, intro: input.intro === undefined ? undefined : String(input.intro).slice(0, MAX_INTRO) });
    if (theme !== undefined) await setDashboardTheme(creator, d.id, theme);
    if (input.font_set !== undefined) await setDashboardFontSet(creator, d.id, input.font_set);
  });
  return asSeen(actor, Number(dashboardId));
}

/** Adds a Finding about one Metric below everything on a dashboard, full width, with its words (scope
 * dashboards:write). Words a program writes are a draft: the dashboard's owner finishes them in Ziffr. */
export async function addFindingWithKey(actor: KeyActor, dashboardId: number, input: FindingWords & { metric: string }, call: KeyCall = {}): Promise<ApiWidget> {
  const widgetId = await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const { bySlug } = await seenMetrics(creator);
    const [metricId] = idsFor(bySlug, [input.metric]);
    await assertMayWriteWords(actor, d.id, Object.values(cleanWords(input)).some(Boolean), call);
    // Last in reading order, so a dashboard read top to bottom tells it in the order it was written.
    const { data: placed } = await db().from("widgets").select("y, h").eq("dashboard_id", d.id).eq("workspace_id", creator.workspaceId);
    const y = Math.max(0, ...(placed ?? []).map((w) => Number(w.y) + Number(w.h)));
    // placeWidget checks the creator may change the dashboard and sees the Metric, and keeps a Version.
    const id = await placeWidget(creator, d.id, { type: "spec", template: "story", metricIds: [metricId], settings: { ...TEMPLATES.story.settings, ...cleanWords(input) } }, { x: 0, y });
    await db().from("widgets").update({ w: 12 }).eq("id", id).eq("workspace_id", creator.workspaceId);
    return id;
  });
  return (await asSeen(actor, Number(dashboardId))).widgets.find((w) => w.id === widgetId)!;
}

/** Changes a Finding's words (scope dashboards:write). Only a Finding: other widgets have no words. */
export async function updateFindingWithKey(actor: KeyActor, dashboardId: number, findingId: number, input: FindingWords, call: KeyCall = {}): Promise<ApiWidget> {
  await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const cur = await widgetOn(creator, d.id, Number(findingId));
    if (!isFinding(cur)) throw new Unusable("Only a Finding has words; change a widget's title with PATCH /dashboards/{id}/widgets/{widgetId}.");
    const words = cleanWords(input);
    await assertMayWriteWords(actor, d.id, Object.values(words).some(Boolean), call);
    if (Object.keys(words).length) await updateWidget(creator, cur.id, { settings: { ...cur.settings, ...words } });
  });
  return (await asSeen(actor, Number(dashboardId))).widgets.find((w) => w.id === Number(findingId))!;
}

/** The templates a key can build with: the built-in views, the team's Widget Templates and the Dashboard Templates
 * (scope dashboards:read). Suggested Metrics are only those the creator sees. */
export async function listTemplatesWithKey(actor: KeyActor, kind?: ApiTemplate["kind"]): Promise<ApiTemplate[]> {
  assertScope(actor, "dashboards:read");
  const { byId } = await seenMetrics(actor);
  const slugs = (ids?: number[]) => (ids ?? []).map((id) => byId.get(id)?.slug).filter((s): s is string => Boolean(s));
  const out: ApiTemplate[] = [];
  if (!kind || kind === "view") {
    for (const id of KEY_VIEWS) out.push({ id, kind: "view", name: TEMPLATES[id].label, description: TEMPLATES[id].blurb, slots: [] });
  }
  // A Guest's key gets no team template: a Guest creates nothing (rule 3).
  if ((!kind || kind === "widget") && actor.role !== "guest") {
    const { data } = await db().from("team_templates").select("id, name, description, slots").eq("workspace_id", actor.workspaceId).eq("kind", "widget").order("name");
    for (const t of (data ?? []) as Pick<WidgetTemplate, "id" | "name" | "description" | "slots">[]) {
      out.push({ id: t.id, kind: "widget", name: t.name, description: t.description, slots: t.slots.map((s) => ({ label: s.label, multiple: s.multiple, suggested: slugs(s.exampleIds) })) });
    }
  }
  if (!kind || kind === "dashboard") {
    for (const t of await listDashboardTemplates(actor)) {
      out.push({ id: t.id, kind: "dashboard", name: t.name, description: t.description, slots: t.slots.map((s) => ({ label: s.label, multiple: s.multiple, suggested: slugs(s.exampleIds) })) });
    }
  }
  return out;
}

/** Whether the key may create another dashboard ("create"), or make another change ("change"), now; if not,
 * the seconds until it may. Counted in Postgres from the Access Log's successful calls of the last 24 hours. Counting
 * and recording are not one transaction, so a burst can pass a few over; the minute's limit keeps that small. */
export async function admitBuild(actor: KeyActor, what: "create" | "change"): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  let q = db().from("access_log").select("at", { count: "exact" }).eq("key_id", Number(actor.key.id)).gt("at", since).gte("status", 200).lt("status", 300);
  q = what === "create"
    ? q.eq("method", "POST").in("route", ["/api/v1/dashboards", "/api/v1/dashboards/from-template", "/api/v1/decks", "/api/v1/saved-analyses", "/api/v1/analysis-recipes"])
    // Widgets, Findings, Theme pictures and Template files written, renamed or deleted, a dashboard's name or introduction (PATCH /dashboards/{id}), Snapshots taken, and decks, saved analyses and Recipes.
    : q.in("method", ["POST", "PATCH", "DELETE"]).or("route.eq./api/v1/templates/files,route.eq./api/v1/workflow-templates/files,route.like./api/v1/dashboards/%/widgets%,route.like./api/v1/dashboards/%/widget-settings,route.like./api/v1/dashboards/%/findings%,and(method.eq.PATCH,route.like./api/v1/dashboards/%),route.like./api/v1/decks/%,route.like./api/v1/saved-analyses/%,route.like./api/v1/analysis-recipes/%,route.like./api/v1/templates/files/%,route.like./api/v1/workflow-templates/files/%,and(method.eq.POST,route.like./api/v1/themes/%),and(method.eq.POST,route.like./api/v1/dashboards/%/snapshots)");
  const { data, count } = await q.order("at", { ascending: true }).limit(1);
  const max = what === "create" ? DASHBOARDS_PER_DAY : CHANGES_PER_DAY;
  if ((count ?? 0) < max) return { ok: true };
  const oldest = data?.[0] ? new Date(data[0].at).getTime() : Date.now();
  return { ok: false, retryAfter: Math.max(1, Math.ceil((oldest + 86_400_000 - Date.now()) / 1000)) };
}
