// The Workspace Export as the Owner (spec 0040, ticket 8; GLOSSARY: Workspace Export, Workspace Key): everything the
// format carries, read through the core as the person who exports and opened from its sealed columns, written as the
// stream of a file that Ziffr never stores. The format, its checks and its reader and writer are in @ziffr/pack and
// workspace-export-file.ts; this module is what fills them from a Workspace.
// Security: only the Workspace's Owner exports, signed in as themselves, never the demo and never through a key. What goes in is what the Owner may
// see (their Metrics, dashboards and decks, as everywhere in Ziffr: a Workspace Role grants no Metric), plus the people,
// Groups, Themes and Workflows of the Workspace; people are invitations, never accounts. Labels (m1, p1, ...) stand for
// rows, so no database or sign-in id is in the file; secrets, keys, Connector links and Webhooks have no record kind, and
// each record is held to the format's closed schema by the writer. What does not fit the format is left out and said,
// never cut short; the Audit Log records that it started and how it ended, never what it held.
import { choiceOf } from "./metric-choices";
import { holdOf } from "./held-sending";
import { pairLabels } from "./lineage";
import { currentForecasts } from "./forecast-values";
import { hasProvisional, provisionalValues } from "./provisional";
import { readParts } from "./total-parts";
import { isHidden } from "./hidden-filter";
import { can, Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { audit, auditOrRefuse } from "./audit-log";
import { DEMO_WORKSPACE_ID } from "./team";
import { ZIFFR_VERSION } from "./ziffr-version";
import { valueFacts } from "./workspace-export-facts";
import { allRows, getLatestObservations, getMetrics } from "./workspace-data";
import { getGroups, getRawShares, visibleDashboards, visibleDecks, visibleMetricIds } from "./access";
import { openNames, openRows } from "./sealed-columns";
import { tagSight } from "./tag-sight";
import { attainmentMethodOf, workspaceName, workspaceStage } from "./workspace-settings";
import { yearStartOf } from "./fiscal-year";
import { fontSet } from "./font-sets";
import { knownTimeZone, workspaceClock } from "./workspace-clock";
import { openWorkflowRows } from "./workflow-rows";
import { mayReadItem } from "./checklist-rules";
import { withoutKeptResult } from "./deck-content";
import { NOT_IN_DASHBOARD_TEMPLATES, toDashboardTemplate, toDeckTemplate, toWorkflowTemplate } from "./team-templates";
import { cleanSlideShapes, storedCovers, storedSlides } from "./templates";
import { deckFile, settingsOf, slideShapeOf, titleOf, type TextFit } from "./pack-export";
import { themeToFile } from "./theme-file";
import { validateAppLook } from "./app-look";
import { offerRecords } from "./workspace-export-offers";
import { afterRecords, hasNoteHistory, AFTER_LINE_BUDGET, hasHeld } from "./workspace-export-after";
import { calculationSources, exportedCalculationNote } from "./calculated-sources";
import { writeWorkspaceExport } from "./workspace-export-file";
export { WorkspaceExportBusy, WorkspaceExportProblem } from "./workspace-export-file";
import { assertCanEditDashboard } from "./dashboards";
import { ASK_NOTE_DEFAULT, isAskNote } from "./ask-note";
import { METRIC_FILE_FORMAT_5 } from "@ziffr/pack";
import { carriedRange } from "./allowed-range-carry";
import { exportDocumentProblem, exportNumbersProblem, METRIC_SET_MAX, WORKSPACE_EXPORT_AFTER_FORMAT, WORKSPACE_EXPORT_EXPECTED_FORMAT, WORKSPACE_EXPORT_FORMAT, WORKSPACE_EXPORT_HELD_FORMAT, WORKSPACE_EXPORT_KITS_FORMAT, WORKSPACE_EXPORT_LINEAGE_FORMAT, WORKSPACE_EXPORT_LOOKS_FORMAT, WORKSPACE_EXPORT_NOTES_FORMAT, WORKSPACE_EXPORT_OFFERS_FORMAT, WORKSPACE_EXPORT_PROVISIONAL_FORMAT, WORKSPACE_EXPORT_LIMITS, WORKSPACE_EXPORT_ROOMY_FORMAT, WORKSPACE_EXPORT_TOTALS_FORMAT, exportOverOlderLimits, type HeaderRecord, type MetricRecord, type PersonRecord, type ProjectionRecord, type TargetRecord, type TotalRecord, type ValueRecord, type WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { kitRecords } from "./workspace-export-kits";
import { readParents } from "@ziffr/pack/breakdown-parents";
import { checkPackFormula, type FormulaEntry } from "@ziffr/pack/formula-check";
import { TEMPLATE_VIEWS } from "@ziffr/pack/kinds";
import type { DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import type { DeckTemplateFile } from "@ziffr/pack/deck-template-file";
import type { MetricFile } from "@ziffr/pack/metric-file";
import { scaleOf } from "./rating-scale";
import type { WorkflowTemplateFile } from "@ziffr/pack/workflow-template-file";
import type { PeriodChoice, Metric, SlideShape, Slot, WidgetSettings, WorkflowConfig, Widget } from "./types";
import { otherNamesFrom } from "./other-names";
import type { ExportSelection } from "./workspace-export-selection";
export { cleanExportSelection, parseExportSelection, SELECTION_MAX_TEXT, SelectionProblem, type ExportSelection } from "./workspace-export-selection";

/** The most Workspace Exports one Workspace starts in an hour: a stolen session cannot pull everything again and again. */
export const WORKSPACE_EXPORTS_PER_HOUR = 5;

/** The Workspace has started too many Workspace Exports this hour. */
export class WorkspaceExportLimit extends Error {
  constructor() {
    super(`A Workspace Export was started ${WORKSPACE_EXPORTS_PER_HOUR} times in the last hour. Try again later.`);
    this.name = "WorkspaceExportLimit";
  }
}

/** One thing the file does not carry, or carries in part, with what it is and why: said to the Owner, never silent. */
export type LeftOut = { what: string; name: string; why: string };

/** One item the Owner may tick for the file, by name. Only what the Owner sees is listed. `group` is a Metric's first Tag; `uses` the ids of the
 * Metrics (that the Owner sees) a dashboard or deck draws, which come along when it is ticked. For a Metric, `values` is how many periods have a
 * value, `lastPeriod` the period start of the newest and `lastLoadedAt` the ISO time that value was recorded, so a long list can tell Metrics
 * with data from empty ones. */
export type ExportItem = { kind: "metric" | "dashboard" | "deck" | "workflow"; id: number; name: string; group?: string | null; uses?: number[]; values?: number; lastPeriod?: string | null; lastLoadedAt?: string | null };

/** What the Owner is shown before the download: what the file will hold and what stays out of it. `items` is every item the Owner may tick, whatever
 * the selection; `inFile` the ids that are in the file for this selection (a ticked dashboard's Metrics included); `always` the Themes and people,
 * which always go in, by name. */
export type ExportPreview = {
  workspaceName: string;
  counts: Record<"group" | "theme" | "person" | "metric" | "dashboard" | "deck" | "workflow" | "share", number>;
  leftOut: LeftOut[];
  items: ExportItem[];
  inFile: { metrics: number[]; dashboards: number[]; decks: number[]; workflows: number[] };
  always: { themes: string[]; people: string[] };
};

// -----------------------------------------------------------------------------------------------------------------------
// Text that fits.

// The characters the file's text rule refuses (control characters, line and paragraph separators, direction marks and
// invisible characters), as in the format's `looseText`. They are removed; a line break is a space.
const REFUSED = /[\p{Cc}\p{Cs}\u00AD\u200B\u2060\uFEFF\u{E0000}-\u{E007F}\u2028\u2029\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

/** The text rule of a Workspace Export: what a person typed, minus the characters the file refuses, line breaks as spaces.
 * Never shortened: text that is too long is reported through `over` and does not fit. */
function looseFit(over: (what: string) => void): TextFit {
  const plain = (s: unknown, max: number): string | null => {
    const text = String(s ?? "").replace(/[\r\n\t\u2028\u2029]+/g, " ").replace(REFUSED, "").replace(/ {2,}/g, " ").trim();
    if ([...text].length > max) {
      over(`its text has ${[...text].length} characters; the file holds at most ${max}`);
      return null;
    }
    return text;
  };
  // A Slide Element's words were checked by the app's rules when they were saved: they travel as they are.
  const words = (s: unknown, max: number) => plain(s, max) || undefined;
  return { plain, words, saved: words, slide: (s) => s };
}

const fitsLabel = (s: unknown, max: number): string | null => {
  const text = String(s ?? "").replace(/\s+/g, " ").replace(REFUSED, "").trim();
  return text && [...text].length <= max ? text : null;
};

// -----------------------------------------------------------------------------------------------------------------------
// Who may export.

/** Checks the person may export: the Workspace's Owner, a person (not a key), not in the demo, and still its Owner. */
async function assertOwner(actor: Actor): Promise<void> {
  // A made-up person of a Showcase may be an Owner of its Workspace; a Workspace Export is never theirs to take (spec 0101 decision 36).
  await assertNotMadeUp(actor, "download a Workspace Export");
  if ((actor as { key?: unknown }).key || (actor as { viaKey?: unknown }).viaKey || actor.role !== "owner" || !can(actor, "billing") || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden("Only the Workspace's Owner downloads a Workspace Export.");
  // The role in the actor is what the caller believed a moment ago; the membership is what holds now.
  const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (data?.role !== "owner") throw new Forbidden("Only the Workspace's Owner downloads a Workspace Export.");
}

// -----------------------------------------------------------------------------------------------------------------------
// What goes into the file besides the numbers.

/** The plan of a file: its records up to the shares, what stays out, and what is needed to stream the numbers. */
type Plan = {
  records: WorkspaceExportRecord[];
  /** The records of version 4 (what lives inside the Workspace besides its numbers): written after the numbers, as the format orders them, read as they are written and never held all at once. `any` says whether there is a first one. */
  after: { any: boolean; records: AsyncGenerator<WorkspaceExportRecord> };
  leftOut: LeftOut[];
  workspaceName: string;
  yearStart: number;
  /** The Metrics whose numbers follow, by label in the order the file lists them (code units). */
  metrics: { label: string; id: number; period: Metric["period"]; polarity: Metric["polarity"]; derived: boolean; name: string; noTargets?: boolean }[];
  /** Which row each label stands for; never part of the file. */
  labels: ExportLabels;
  /** The items the Owner may tick, by name (only when asked for). */
  items: ExportItem[];
};

/** The rows of a Workspace and the label each has in its records: for the one copy made inside Ziffr, never in a file. */
export type ExportLabels = { person: Map<string, string>; group: Map<number, string>; metric: Map<number, string>; dashboard: Map<number, string>; deck: Map<number, string>; workflow: Map<number, string> };

const KEY = /^[a-z][a-z0-9-]{0,39}$/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const SOURCES = new Set(["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api"]);

/** A widget's settings as the template made them, with the View Design and Comparisons of the widget it was made from. */
function withSource(templated: WidgetSettings, source: WidgetSettings | undefined): WidgetSettings {
  return { ...templated, ...(source?.compare ? { compare: source.compare } : {}), ...(source?.compareTarget === false ? { compareTarget: false } : {}), ...(source?.design ? { design: source.design } : {}) };
}
/** The settings of a widget shape on a slide, which the editor keeps as JSON text. */
function sourceSettings(shape: SlideShape | undefined): WidgetSettings | undefined {
  try {
    return typeof shape?.props.settings === "string" ? (JSON.parse(shape.props.settings || "{}") as WidgetSettings) : undefined;
  } catch {
    return undefined;
  }
}

/** What the sections of the plan share: where records and notes go, the labels handed out so far, and what was read once. */
type Ctx = {
  /** The lineage labels of the parts that have a counterpart in another Workspace (spec 0136). */
  pairs: Awaited<ReturnType<typeof pairLabels>>;
  actor: Actor;
  ws: string;
  records: WorkspaceExportRecord[];
  skip: (what: string, name: string, why: string) => void;
  fit: TextFit;
  over: string[];
  plainOrSkip: (what: string, name: string, text: unknown, max: number) => string | null;
  allMetrics: Metric[];
  yearStart: number;
  groupsAll: Awaited<ReturnType<typeof getGroups>>;
  rawShares: Awaited<ReturnType<typeof getRawShares>>;
  groupLabel: Map<number, string>;
  themeLabel: Map<number, string>;
  personLabel: Map<string, string>;
  metricLabel: Map<number, string>;
  metrics: Plan["metrics"];
  labelOf: { dashboard: Map<number, string>; deck: Map<number, string>; workflow: Map<number, string> };
  filled: (slots: Slot[]) => string[][] | null;
  slotFiles: (slots: Slot[]) => { label: string; multiple?: true }[];
  shownDashboards: number;
  /** Whether everything is read, seen by the actor or not: only for the demo, whose people are made up. */
  everything: boolean;
  /** What the Owner ticked, as sets; a kind that is absent means every one the Owner sees. Never widens what the actor sees: ids are only ever matched against what they see. */
  chosen?: { metrics?: Set<number>; dashboards?: Set<number>; decks?: Set<number>; workflows?: Set<number> };
  /** The Metrics the actor sees (read once). */
  seen: Set<number>;
  /** The Metrics that a ticked dashboard or deck draws (that the actor sees): they come along, whether the browser ticked them or not. */
  needed: Set<number>;
  /** Whether the items are listed by name (for the page; not for the file itself, nor the demo). */
  wantItems: boolean;
  items: ExportItem[];
  /** The ids the Owner left unticked: Shares of them are not "lost", they are simply not wanted. */
  unticked: { metric: Set<number>; dashboard: Set<number>; deck: Set<number> };
  /** The widgets of the dashboards the actor sees, read once. */
  widgetsOf?: Map<number, Pick<Widget, "template" | "metric_ids" | "settings" | "title" | "x" | "y" | "w" | "h">[]>;
};

/** The dashboards the file is made of: those the actor sees, or every one. */
async function dashboardsOf(c: Ctx) {
  if (!c.everything) return visibleDashboards(c.ws, c.actor.personId, undefined, false, true);
  const { data } = await db().from("dashboards").select("*").eq("workspace_id", c.ws).order("id");
  return (await openRows("dashboards", c.ws, data)) as Awaited<ReturnType<typeof visibleDashboards>>;
}

/** The decks the file is made of: those the actor sees, or every one. */
async function decksOf(c: Ctx): Promise<{ id: number; archived_at?: string | null }[]> {
  if (!c.everything) return visibleDecks(c.ws, c.actor.personId, undefined, false, true);
  const { data } = await db().from("decks").select("id, archived_at").eq("workspace_id", c.ws).order("id");
  return (data ?? []).map((d) => ({ id: d.id as number, archived_at: d.archived_at as string | null }));
}

/** The header, Groups, Themes and people. */
/** The record field for a lineage label: there only for a paired part. */
const lineageField = (lineage: string | undefined): { lineage?: string } => (lineage ? { lineage } : {});

async function groupsThemesPeople(c: Ctx): Promise<void> {
  const { ws, records, skip, fit, over, plainOrSkip, groupsAll, groupLabel, themeLabel, personLabel } = c;
  // Groups: Everyone is the Workspace itself, so it is no Group of the file.
  for (const g of groupsAll.filter((x) => !x.everyone)) {
    const name = plainOrSkip("Group", g.name, g.name, 80);
    if (!name) continue;
    const label = `g${groupLabel.size + 1}`;
    groupLabel.set(g.id, label);
    records.push({ kind: "group", id: label, name });
  }
  const groupsOf = new Map<string, string[]>();
  for (const g of groupsAll) for (const u of g.members) if (groupLabel.has(g.id)) (groupsOf.get(u) ?? groupsOf.set(u, []).get(u)!).push(groupLabel.get(g.id)!);

  // Themes: colours, fonts and slide settings; a logo and a background image stay behind.
  const { data: themeRows } = await db().from("themes").select("id, name, tokens, slides").eq("workspace_id", ws).order("id");
  for (const t of themeRows ?? []) {
    over.length = 0;
    const file = themeToFile(t.name, t.tokens, t.slides, false, (s, max) => fit.plain(s, max));
    const problem = exportDocumentProblem("theme", file);
    if (problem) { skip("Theme", String(t.name), `Left out: ${problem}`); continue; }
    if ((t.slides as { logo?: unknown; background_image?: unknown } | null)?.logo || (t.slides as { background_image?: unknown } | null)?.background_image) skip("Theme", file.name, "Its logo and background image stay behind: the file holds no images.");
    const label = `t${themeLabel.size + 1}`;
    themeLabel.set(t.id as number, label);
    records.push({ kind: "theme", id: label, theme: file, ...lineageField(c.pairs.themes.get(t.id as number)) });
  }

  // Saved App Looks, checked again as a screen would check them.
  const { data: lookRows } = await db().from("app_looks").select("id, name, look, applied").eq("workspace_id", ws).order("created_at").order("id");
  let looks = 0;
  for (const l of lookRows ?? []) {
    const name = plainOrSkip("App Look", String(l.name), String(l.name), 60);
    if (!name) continue;
    const checked = validateAppLook(l.look);
    if (!checked.ok) { skip("App Look", name, "Left out: it is not a look this Ziffr accepts."); continue; }
    records.push({ kind: "app_look", id: `al${++looks}`, name, look: checked.look as Record<string, unknown>, ...(l.applied ? { applied: true } : {}) });
  }

  // People, as invitations: members only; never an id, a sign-in or a Contact's details.
  const { data: members } = await db().from("memberships").select("user_id, role").eq("workspace_id", ws).order("user_id");
  const { data: profileRows } = (members ?? []).length ? await db().from("profiles").select("id, name, email").in("id", (members ?? []).map((m) => m.user_id as string)) : { data: [] };
  const profiles = new Map((await openNames(ws, profileRows ?? [])).map((p) => [String(p.id), p] as const));
  const emails = new Set<string>();
  const people = (members ?? []).map((m) => ({ m, p: profiles.get(m.user_id as string) })).sort((a, b) => String(a.p?.name ?? "").localeCompare(String(b.p?.name ?? "")) || String(a.m.user_id).localeCompare(String(b.m.user_id)));
  for (const { m, p } of people) {
    const name = fitsLabel(p?.name, WORKSPACE_EXPORT_LIMITS.name) ?? "";
    const email = String(p?.email ?? "").trim();
    const shownName = String(p?.name ?? "") || "A person";
    if (!name) { skip("Person", shownName, "Left out: no name that fits the file."); continue; }
    if (!email || !EMAIL.test(email) || email.length > WORKSPACE_EXPORT_LIMITS.email) { skip("Person", shownName, "Left out: no email address on file to invite them with."); continue; }
    if (emails.has(email.toLowerCase())) { skip("Person", shownName, "Left out: another person has the same email address."); continue; }
    emails.add(email.toLowerCase());
    const label = `p${personLabel.size + 1}`;
    personLabel.set(m.user_id as string, label);
    const groups = (groupsOf.get(m.user_id as string) ?? []).slice(0, WORKSPACE_EXPORT_LIMITS.groupsOfPerson);
    const person: PersonRecord = { kind: "person", id: label, name, email, role: m.role === "owner" ? "admin" : (m.role as PersonRecord["role"]), ...(groups.length ? { groups } : {}) };
    records.push(person);
  }

}

/** The range of a Metric as a record carries it (spec 0107): its own ends, only where it has a range and takes values; the Metric is one the
 * Owner sees (the caller's filter), so nothing travels about a Metric they may not read. Values are exported as they are, whatever the range. */
function exportedRange(m: Metric): { allowedMin?: number; allowedMax?: number } {
  const r = carriedRange(m);
  return { ...(r.allowed_min != null ? { allowedMin: r.allowed_min } : {}), ...(r.allowed_max != null ? { allowedMax: r.allowed_max } : {}) };
}

/** Of the Metrics the actor sees, those that go in: all, or the ticked ones with what a ticked dashboard or deck draws and what a ticked
 * Derived Metric or Total is made from, so nothing in the file points at a Metric that is not in it. */
async function metricsChosen(c: Ctx, visible: Metric[]): Promise<Metric[]> {
  const ticked = c.chosen?.metrics;
  if (!ticked) return visible;
  const keep = new Set<number>([...ticked, ...c.needed]);
  const bySlug = new Map(visible.map((m) => [m.slug, m] as const));
  const byId = new Map(visible.map((m) => [m.id, m] as const));
  const lists = visible.some((m) => m.total && keep.has(m.id)) ? await readParts(c.ws) : {};
  for (let again = true; again;) {
    again = false;
    for (const m of visible) {
      if (!keep.has(m.id)) continue;
      const inputs = [
        ...(m.formula && !m.uses_offered_inputs ? [...m.formula.matchAll(/\{([a-z0-9-]+)\}/g)].flatMap((x) => bySlug.get(x[1])?.id ?? []) : []),
        ...(m.total ? (lists[m.id] ?? []).map((p) => p.part) : []),
      ];
      for (const id of inputs) if (byId.has(id) && !keep.has(id)) { keep.add(id); again = true; }
    }
  }
  for (const m of visible) if (!keep.has(m.id)) c.unticked.metric.add(m.id);
  return visible.filter((m) => keep.has(m.id));
}

/** The Metrics the actor sees, with their documents, Tags, owners and Submitters. */
async function metricRecords(c: Ctx): Promise<void> {
  const { actor, ws, records, skip, fit, over, allMetrics, personLabel, metricLabel, metrics } = c;
  // Metrics: those the Owner sees. Labels follow the order of their ids.
  const seen = c.seen;
  const hidden = allMetrics.filter((m) => !seen.has(m.id)).length;
  if (hidden) skip("Metrics", `${hidden} Metric${hidden === 1 ? "" : "s"}`, `${hidden === 1 ? "It is" : "They are"} not in the file because ${hidden === 1 ? "it is" : "they are"} shared only with others: ask ${hidden === 1 ? "its owner" : "their owners"} to share ${hidden === 1 ? "it" : "them"} with you before you export. A Workspace Export holds what you may see.`);
  const tags = (await tagSight(actor)).namesByMetric;
  const { data: tokenRows } = await db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).is("stands_in_for", null);
  const submittersOf = new Map<number, string[]>();
  for (const t of tokenRows ?? []) (submittersOf.get(t.metric_id as number) ?? submittersOf.set(t.metric_id as number, []).get(t.metric_id as number)!).push(t.submitter_id as string);
  const candidates = (await metricsChosen(c, allMetrics.filter((m) => seen.has(m.id)))).sort((a, b) => a.id - b.id);
  // A Metric's key is its slug when that is a key of the file; formulas name Metrics by it.
  const keyOf = new Map<number, string>();
  const keyTaken = new Set<string>();
  for (const m of candidates) {
    let key = KEY.test(m.slug) ? m.slug : `metric-${m.id}`.slice(0, 40);
    while (keyTaken.has(key)) key = `${key.slice(0, 34)}-${keyTaken.size}`;
    keyTaken.add(key);
    keyOf.set(m.id, key);
  }
  const bySlug = new Map(candidates.map((m) => [m.slug, m] as const));
  const files = new Map<number, MetricFile>();
  // A Metric calculated from offered numbers is exported as a plain Metric (spec 0104 decision 12): no formula, because its inputs are not in the
  // file and a restore elsewhere has no such Offer, and a note that says where its numbers came from (the source's name, never an id).
  const offeredFrom = await calculationSources(actor, candidates);
  for (const m of candidates) {
    over.length = 0;
    const name = fit.plain(m.name, 120);
    const description = fit.plain(m.description, WORKSPACE_EXPORT_LIMITS.metricDescription);
    const fromOffered = m.uses_offered_inputs === true;
    const limit = WORKSPACE_EXPORT_LIMITS.metricCalculationNote;
    const offeredNote = fromOffered ? exportedCalculationNote(offeredFrom.get(m.id) ?? []) : "";
    let note = fit.plain(fromOffered ? [m.calculation_note, offeredNote].filter(Boolean).join(" ") : m.calculation_note, limit);
    if (note === null && fromOffered) {
      // The Owner's own note does not fit or is not plain text: carry the source sentence alone and say the note was left out. The reason of the
      // first try is dropped from `over` so a later "Left out" for this Metric cannot quote it.
      const why = over.splice(0).find(Boolean) ?? "it does not fit";
      note = fit.plain(offeredNote, limit);
      if (m.calculation_note) skip("Metric", fit.plain(m.name, 120) || m.name || "(unnamed)", `Its Calculation Note was left out: ${why}.`);
    }
    const unit = fit.plain(m.unit, 20);
    if (!name || description === null || note === null || unit === null) { skip("Metric", m.name || "(unnamed)", `Left out: ${over[0] ?? "it has no name"}.`); continue; }
    let formula: string | undefined;
    // A Total's formula only names its parts for the core's own rules: its list goes in a record of its own.
    if (m.formula && !m.total && !fromOffered) formula = m.formula.replace(/\{([a-z0-9-]+)\}/g, (all, slug: string) => (bySlug.has(slug) ? `{${keyOf.get(bySlug.get(slug)!.id)}}` : all));
    // A Rating carries its kind and Scale in format /4; an older Ziffr refuses that file with "this Ziffr reads ..." (spec 0122).
    const scale = m.kind === "rating" ? scaleOf(m.scale) : null;
    if (m.kind === "rating" && !scale) { skip("Metric", name, "Left out: its Scale cannot be read."); continue; }
    // When to ask for a note (spec 0064), the setting only; a computed number asks for none.
    const ask = !formula && !m.total && isAskNote(m.ask_note) && m.ask_note !== ASK_NOTE_DEFAULT ? m.ask_note : null;
    const file: MetricFile = {
      // The newer format only for a Metric that has a Calculation Note, so an older Ziffr reads every other (spec 0060).
      format: ask ? "ziffr.metric/5" : scale ? "ziffr.metric/4" : note ? "ziffr.metric/2" : "ziffr.metric/1", name, ...(ask ? { askForNote: ask } : {}), ...(scale ? { kind: "rating" as const, scale } : {}), ...(description ? { description } : {}), ...(note ? { calculationNote: note } : {}), period: m.period, aggregation: m.aggregation, polarity: m.polarity,
      ...(unit ? { unit } : {}), unitPosition: m.unit_position, valueFormat: m.format, decimals: m.decimals, submissionRule: choiceOf(m as { submission_rule: PeriodChoice; in_period_aggregation?: string | null }),
      ...(m.target_min !== null && m.target_min !== undefined ? { targetMin: Number(m.target_min) } : {}), ...(m.target_max !== null && m.target_max !== undefined ? { targetMax: Number(m.target_max) } : {}),
      ...(m.attainment_method ? { attainmentMethod: m.attainment_method } : {}),
      ...(formula ? { formula } : m.total ? {} : { sources: fromOffered ? [] : (m.sources ?? []).filter((s) => SOURCES.has(s)) as MetricFile["sources"] }),
    };
    const problem = exportDocumentProblem("metric", file);
    if (problem) { skip("Metric", name, `Left out: ${problem}`); continue; }
    files.set(m.id, file);
  }
  // A Total stays only where every Metric it adds up, past ones too, is in the file: a shorter list would add up wrong.
  // Which is missing is not said, as the Total's page does not say it.
  const lists = candidates.some((m) => m.total && files.has(m.id)) ? await readParts(ws) : {};
  for (const m of candidates) {
    if (!m.total || !files.has(m.id) || (!m.inputs_withheld && (lists[m.id] ?? []).every((p) => files.has(p.part)))) continue;
    skip("Metric", m.name, "Left out: it adds up Metrics that are not in the file.");
    files.delete(m.id);
  }
  // A Derived Metric stays only while the Metrics its formula names do (and its formula holds): drop until nothing changes.
  for (let again = true; again;) {
    again = false;
    const entries = new Map<string, FormulaEntry>([...files].map(([id, f]) => [keyOf.get(id)!, { key: keyOf.get(id)!, name: f.name, period: f.period, aggregation: f.aggregation, derived: f.formula !== undefined }] as const));
    for (const [id, f] of files) {
      if (f.formula === undefined) continue;
      const why = checkPackFormula(f.formula, entries, { key: keyOf.get(id)!, period: f.period });
      if (why) { skip("Metric", f.name, `Left out: ${why}`); files.delete(id); again = true; break; }
    }
  }
  // Other Names (spec 0077): a loaded Metric carries none, so they are read here, and kept only for the Metrics in the
  // file, all of which the Owner sees.
  const nameRows = await allRows<{ id: number; other_names: string | null }>((from, to) => db().from("metrics").select("id, other_names").eq("workspace_id", ws).not("other_names", "is", null).order("id").range(from, to));
  const otherNames = new Map((await openRows("metrics", ws, nameRows.filter((r) => files.has(r.id)))).map((r) => [r.id, otherNamesFrom(r.other_names)]));
  const expectedRows = await allRows<{ id: number; expected_days: number }>((from, to) => db().from("metrics").select("id, expected_days").eq("workspace_id", ws).not("expected_days", "is", null).order("id").range(from, to));
  const expectedDays = new Map(expectedRows.map((r) => [r.id, r.expected_days]));
  let contactSubmitters = 0;
  for (const m of candidates) {
    const file = files.get(m.id);
    if (!file) continue;
    const label = `m${metricLabel.size + 1}`;
    metricLabel.set(m.id, label);
    metrics.push({ label, id: m.id, period: m.period, polarity: m.polarity, derived: m.formula !== null && !m.uses_offered_inputs, name: file.name, ...(m.total?.targets === "parts" ? { noTargets: true } : {}) });
    const seenTag = new Set<string>();
    const names = (tags.get(m.id) ?? []).filter((t) => {
      const key = t.toLowerCase();
      const ok = [...t].length <= WORKSPACE_EXPORT_LIMITS.tag && fitsLabel(t, WORKSPACE_EXPORT_LIMITS.tag) === t && !seenTag.has(key);
      seenTag.add(key);
      if (!ok) skip("Tag", t, `Left out of “${file.name}”: a Tag of the file has at most ${WORKSPACE_EXPORT_LIMITS.tag} characters, no control or direction characters, and is listed once.`);
      return ok;
    });
    // Only a safety size is left (the file's line); a Metric with more Tags than that is a Workspace this file cannot hold, and says so.
    if (names.length > WORKSPACE_EXPORT_LIMITS.tags) skip("Tags", file.name, `Only ${WORKSPACE_EXPORT_LIMITS.tags.toLocaleString("en")} of its ${names.length.toLocaleString("en")} Tags are in the file: that is the most a file holds.`);
    const subs = [...new Set(submittersOf.get(m.id) ?? [])];
    const submitters = subs.filter((p) => personLabel.has(p)).map((p) => personLabel.get(p)!).slice(0, WORKSPACE_EXPORT_LIMITS.submitters);
    contactSubmitters += subs.filter((p) => !personLabel.has(p)).length;
    const owner = personLabel.get(m.owner_id);
    const others = otherNames.get(m.id) ?? [];
    const rec: MetricRecord = { kind: "metric", id: label, ...lineageField(c.pairs.metrics.get(m.id)), key: keyOf.get(m.id)!, metric: file, ...(others.length ? { otherNames: others } : {}), ...(names.length ? { tags: names.slice(0, WORKSPACE_EXPORT_LIMITS.tags) } : {}), ...(owner ? { owner } : {}), ...(submitters.length ? { submitters } : {}), ...exportedRange(m), ...(isHidden(m) ? { hidden: true } : {}), ...(m.hierarchy_cell ? { hierarchyCell: true } : {}) };
    if (expectedDays.has(m.id) && file.formula === undefined) rec.expectedDays = expectedDays.get(m.id);
    records.push(rec);
  }
  // After every Metric, so a list names only Metrics already read.
  for (const m of candidates) {
    if (!m.total || !files.has(m.id)) continue;
    const parts = (lists[m.id] ?? []).map((p) => ({ metric: metricLabel.get(p.part)!, first: p.first, ...(p.last ? { last: p.last } : {}) }));
    records.push({ kind: "total", metric: metricLabel.get(m.id)!, targets: m.total.targets, open: m.total.open, parts } satisfies TotalRecord);
  }
  if (contactSubmitters) skip("Submitters", `${contactSubmitters} Contact${contactSubmitters === 1 ? "" : "s"} or people without an email address`, "Not in the file as Submitters: a Contact travels as a contact record with a name and an email address, and a person without an address cannot be invited.");

}

/** The record field for a stored Font Set: there only for a listed key, because a Ziffr that does not know the field
 * refuses a file that has it. */
const fontsField = (stored: unknown) => { const key = fontSet(stored)?.key; return key ? { fontSet: key } : {}; };

/** The stored Metric Sets of these dashboards, as Metric ids in their order. */
async function metricSets(c: Ctx, dashboardIds: number[]): Promise<Map<number, number[]>> {
  const sets = new Map<number, number[]>();
  for (let at = 0; at < dashboardIds.length; at += 100) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db().from("dashboard_metrics").select("dashboard_id, metric_id").eq("workspace_id", c.ws).in("dashboard_id", dashboardIds.slice(at, at + 100)).order("dashboard_id").order("position").order("metric_id").range(from, from + 999);
      if (error) throw new Error("The Metric Sets could not be read.");
      for (const r of data ?? []) (sets.get(r.dashboard_id as number) ?? sets.set(r.dashboard_id as number, []).get(r.dashboard_id as number)!).push(r.metric_id as number);
      if ((data ?? []).length < 1000) break;
    }
  }
  return sets;
}

/** The record field for a dashboard's Metric Set. Security: as in the app, it is for the dashboard's owner and Editors
 * alone, and only Metrics that are in the file (those the person sees, never an Offered one) are named; the others are
 * left out without a word, so nothing tells that they are there. */
async function metricSetField(c: Ctx, dashboardId: number, name: string, ids: number[] | undefined): Promise<{ metricSet?: string[] }> {
  if (!ids) return {};
  if (!c.everything) {
    try {
      await assertCanEditDashboard(c.actor, dashboardId);
    } catch (e) {
      if (e instanceof Forbidden) return {};
      throw e;
    }
  }
  const labels = ids.flatMap((id) => c.metricLabel.get(id) ?? []);
  if (labels.length > METRIC_SET_MAX) c.skip("Dashboard", name, `Its Metric Set is in the file with its first ${METRIC_SET_MAX} Metrics, the most a file holds.`);
  return labels.length ? { metricSet: labels.slice(0, METRIC_SET_MAX) } : {};
}

/** The widgets of these dashboards by dashboard, read once and kept in the context. */
async function dashboardWidgets(c: Ctx, dashboards: { id: number }[]) {
  if (c.widgetsOf) return c.widgetsOf;
  const { data: widgetRows }: { data: Record<string, unknown>[] | null } = dashboards.length ? await db().from("widgets").select("id, dashboard_id, template, metric_ids, settings, title, x, y, w, h").eq("workspace_id", c.ws).in("dashboard_id", dashboards.map((d) => d.id)) : { data: [] };
  const widgetsOf: NonNullable<Ctx["widgetsOf"]> = new Map();
  for (const w of await openRows("widgets", c.ws, widgetRows)) {
    // A pinned analysis is not carried (not a template view); the saved result of one is cut here as well, as it is its saver's own (spec 0116).
    const rest: Record<string, unknown> = { ...withoutKeptResult(w) };
    delete rest.id;
    (widgetsOf.get(w.dashboard_id as number) ?? widgetsOf.set(w.dashboard_id as number, []).get(w.dashboard_id as number)!).push(rest as unknown as Widget);
  }
  c.widgetsOf = widgetsOf;
  return widgetsOf;
}

/** Dashboards, as templates whose Slots are filled with Metrics of the file. */
async function dashboardRecords(c: Ctx): Promise<void> {
  const { ws, records, skip, fit, plainOrSkip, allMetrics, labelOf, filled, slotFiles } = c;
  // Dashboards, decks and Workflows, as templates whose Slots are filled with the Metrics of the file.

  const everyDashboard = await dashboardsOf(c);
  c.shownDashboards = everyDashboard.length;
  // Only the ticked ones, when the Owner chose: an id that is not among those they see matches nothing.
  const dashboards = c.chosen?.dashboards ? everyDashboard.filter((d) => c.chosen!.dashboards!.has(d.id)) : everyDashboard;
  const { data: kindRows } = dashboards.length ? await db().from("dashboards").select("id, kind, font_set").eq("workspace_id", ws).in("id", dashboards.map((d) => d.id)) : { data: [] };
  const kindOf = new Map((kindRows ?? []).map((r) => [r.id as number, r.kind as string]));
  const fontsOf = new Map((kindRows ?? []).map((r) => [r.id as number, r.font_set as string | null]));
  const widgetsOf = await dashboardWidgets(c, dashboards);
  const setOf = await metricSets(c, dashboards.map((d) => d.id));
  for (const d of [...dashboards].sort((a, b) => a.id - b.id)) {
    const name = plainOrSkip("Dashboard", d.name, d.name, 80);
    if (!name) continue;
    if (kindOf.get(d.id) === "story") { skip("Dashboard", name, "Left out: a story is not carried by the file."); continue; }
    const widgets = widgetsOf.get(d.id) ?? [];
    const t = toDashboardTemplate(widgets, allMetrics);
    // The template keeps a widget's words and views but not its View Design or Comparisons, which a file of a whole
    // Workspace must: the source widgets are in the same order as the template's (free layouts left out of both).
    const sources = [...widgets].sort((a, b) => a.y - b.y || a.x - b.x).filter((w) => !NOT_IN_DASHBOARD_TEMPLATES.includes(w.template));
    const doc: DashboardTemplateFile = {
      format: "ziffr.dashboard-template/1", name, slots: slotFiles(t.slots) as DashboardTemplateFile["slots"],
      widgets: t.body.widgets.flatMap((w, i) => (TEMPLATE_VIEWS as readonly string[]).includes(w.view) ? [{
        view: w.view as DashboardTemplateFile["widgets"][number]["view"], slots: w.metricSlots, ...titleOf(w.title, fit), x: w.x, y: w.y, w: w.w, h: w.h, ...settingsOf(withSource(w.settings, sources[i]?.settings), new Map(), fit),
      }] : []),
    };
    const fills = filled(t.slots);
    const why = !doc.widgets.length ? "nothing on it can be carried" : !fills ? "it draws a Metric that is not in the file" : exportDocumentProblem("dashboard", doc);
    if (why) { skip("Dashboard", name, `Left out: ${why}`); continue; }
    const carried = doc.widgets.length;
    const lost = widgets.length - carried;
    if (lost > 0) skip("Dashboard", name, `${lost} widget${lost === 1 ? "" : "s"} stay behind: note widgets, free layouts and views the file does not know.`);
    if (t.notices.length) skip("Dashboard", name, t.notices.join(" "));
    if (d.intro && String(d.intro).trim()) skip("Dashboard", name, "Its introduction stays behind: the file holds no dashboard introductions.");
    const label = `d${labelOf.dashboard.size + 1}`;
    labelOf.dashboard.set(d.id, label);
    records.push({ kind: "dashboard", id: label, ...lineageField(c.pairs.dashboards.get(d.id)), dashboard: doc, slots: fills!, ...fontsField(fontsOf.get(d.id)), ...(await metricSetField(c, d.id, name, setOf.get(d.id))), ...(d.archived_at ? { archived: true } : {}) });
  }

}

/** Decks, as templates whose Slots are filled with Metrics of the file. */
async function deckRecords(c: Ctx): Promise<void> {
  const { ws, records, skip, fit, plainOrSkip, allMetrics, themeLabel, labelOf, filled, slotFiles, shownDashboards } = c;
  const everyDeck = await decksOf(c);
  const decks = c.chosen?.decks ? everyDeck.filter((d) => c.chosen!.decks!.has(d.id)) : everyDeck;
  for (const [what, table, shown] of [["Dashboards", "dashboards", shownDashboards], ["Decks", "decks", everyDeck.length]] as const) {
    const { count } = await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", ws);
    const unseen = (count ?? 0) - shown;
    if (unseen > 0) skip(what, `${unseen} of them`, `Not in the file because ${unseen === 1 ? "it is" : "they are"} shared only with others: ask their owners to share ${unseen === 1 ? "it" : "them"} with you before you export.`);
  }
  const { data: deckRows } = decks.length ? await db().from("decks").select("id, name, theme_id, made, font_set").eq("workspace_id", ws).in("id", decks.map((d) => d.id)) : { data: [] };
  for (const row of [...(deckRows ?? [])].sort((a, b) => (a.id as number) - (b.id as number))) {
    const name = plainOrSkip("Deck", String(row.name), row.name, 80);
    if (!name) continue;
    // The file carries slides drawn in the editor. A deck Ziffr makes has none, which is the reason to give.
    if (row.made === true) { skip("Deck", name, "Left out: Ziffr makes its slides, and a Workspace Export does not carry such a deck."); continue; }
    // One deck's document at a time: a document may be megabytes.
    const d = { ...row, document: (await db().from("decks").select("document").eq("id", row.id as number).eq("workspace_id", ws).maybeSingle()).data?.document };
    try {
      const raw = storedSlides(d.document);
      if (!raw.length) throw new Error("it has no slides");
      const total = raw.reduce((n, s) => n + s.length, 0);
      const cleaned = raw.map(cleanSlideShapes);
      // The Owner's own file carries the words as they are typed; the notices below say where they hold numbers.
      const t = toDeckTemplate(cleaned.map((c) => c.shapes), allMetrics, {}, [], storedCovers(d.document), { keep: true });
      const doc = deckFile({
        name, slots: slotFiles(t.slots) as DeckTemplateFile["slots"],
        slides: t.body.slides.map((s, i) => ({ ...(s.cover ? { cover: true } : {}), shapes: s.shapes.flatMap((sh: SlideShape, j) => slideShapeOf(sh.widget ? { ...sh, widget: { ...sh.widget, settings: withSource(sh.widget.settings, sourceSettings(cleaned[i]?.shapes[j])) } } : sh, new Map(), fit)) })),
      });
      const kept = doc.slides.reduce((n, s) => n + s.shapes.length, 0);
      const fills = filled(t.slots);
      const why = !fills ? "it draws a Metric that is not in the file" : exportDocumentProblem("deck", doc);
      if (why) throw new Error(why);
      if (kept < total) skip("Deck", name, `${total - kept} shape${total - kept === 1 ? "" : "s"} stay behind: images, arrows, lines, notes, drawings and Snapshot Parts are not in the file.`);
      if (t.notices.length) skip("Deck", name, t.notices.join(" "));
      const theme = d.theme_id ? themeLabel.get(d.theme_id as number) : undefined;
      const label = `k${labelOf.deck.size + 1}`;
      labelOf.deck.set(d.id as number, label);
      records.push({ kind: "deck", id: label, ...lineageField(c.pairs.decks.get(d.id as number)), deck: doc, slots: fills!, ...(theme ? { theme } : {}), ...fontsField(d.font_set), ...(decks.find((x) => x.id === d.id)?.archived_at ? { archived: true } : {}) });
    } catch (e) {
      skip("Deck", name, `Left out: ${(e as Error).message}`);
    }
  }

}

/** Workflows, as templates with the Metrics that use them. */
async function workflowRecords(c: Ctx): Promise<void> {
  const { actor, ws, records, skip, plainOrSkip, metricLabel, labelOf } = c;
  const { data: flowRows } = await db().from("workflows").select("id, name, owner_id, config").eq("workspace_id", ws).order("id");
  const { data: usage } = await db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).not("workflow_id", "is", null);
  for (const w of await openWorkflowRows(ws, flowRows)) {
    if (c.wantItems) c.items.push({ kind: "workflow", id: w.id as number, name: String(w.name) });
    if (c.chosen?.workflows && !c.chosen.workflows.has(w.id as number)) continue;
    const name = plainOrSkip("Workflow", String(w.name), w.name, 80);
    if (!name) continue;
    // The file holds only what the Owner who exports may see: items whose words they may not read stay behind, counted and never named.
    const full = w.config as WorkflowConfig;
    const mine = { id: actor.personId, role: actor.role, groupIds: c.groupsAll.filter((g) => g.members.includes(actor.personId)).map((g) => g.id) };
    const config = { ...full, steps: full.steps.filter((s) => s.type !== "checklist" || mayReadItem(s, mine, String(w.owner_id))) };
    const hidden = full.steps.length - config.steps.length;
    const body = toWorkflowTemplate(config);
    const asked = (usage ?? []).filter((u) => u.workflow_id === w.id).map((u) => metricLabel.get(u.id as number)).filter((l): l is string => Boolean(l)).slice(0, WORKSPACE_EXPORT_LIMITS.workflowMetrics);
    const doc: WorkflowTemplateFile = { format: "ziffr.workflow-template/1", name, dueWorkingDays: body.dueWorkingDays, steps: body.steps as WorkflowTemplateFile["steps"] };
    const why = !asked.length ? "no Metric of the file uses it" : exportDocumentProblem("workflow", doc);
    if (why) { skip("Workflow", name, `Left out: ${why}`); continue; }
    const lost = [config.steps.some((s) => s.type === "tell") && "its Tell steps", config.steps.some((s) => s.type === "call_webhook") && "which Webhooks its Webhook steps call", config.steps.some((s) => s.type === "approve") && "who approves", config.steps.some((s) => s.type === "checklist" && s.readGroup !== undefined) && "the Group a checklist item is kept to (its words come along)", config.steps.some((s) => s.type === "checklist") && "who its checklist items go to", config.steps.some((s) => s.type === "send_snapshot") && "the dashboard and the people its Send Snapshot step sends to", hidden > 0 && `${hidden} checklist item${hidden === 1 ? "" : "s"} you may not read`, config.lockSummary && "its lock summary"].filter(Boolean);
    if (lost.length) skip("Workflow", name, `Stays behind: ${lost.join(", ")}. The file holds how many Approvers there are, never who.`);
    const label = `w${labelOf.workflow.size + 1}`;
    labelOf.workflow.set(w.id as number, label);
    records.push({ kind: "workflow", id: label, ...lineageField(c.pairs.workflows.get(w.id as number)), workflow: doc, metrics: asked, ...(config.asking && !c.everything ? { asking: config.asking } : {}) });
  }

}

/** Shares of what is in the file with who is in the file. */
async function shareRecords(c: Ctx): Promise<void> {
  const { records, skip, rawShares, groupLabel, personLabel, metricLabel, labelOf } = c;
  // Shares: of what is in the file, with who is in the file.
  const seenShare = new Set<string>();
  let lostShares = 0;
  let downgraded = 0;
  for (const s of rawShares) {
    const of = s.object_type === "metric" ? metricLabel.get(s.object_id) : s.object_type === "dashboard" ? labelOf.dashboard.get(s.object_id) : s.object_type === "deck" ? labelOf.deck.get(s.object_id) : undefined;
    const withWho = s.user_id ? personLabel.get(s.user_id) : s.group_id !== null && s.group_id !== undefined ? groupLabel.get(s.group_id) : undefined;
    if (!of && (s.object_type === "metric" || s.object_type === "dashboard" || s.object_type === "deck") && c.unticked[s.object_type].has(s.object_id)) continue;
    if (!of || !withWho || !(s.object_type === "metric" || s.object_type === "dashboard" || s.object_type === "deck")) { lostShares++; continue; }
    const key = `${s.object_type}:${of}>${s.user_id ? "person" : "group"}:${withWho}`;
    if (seenShare.has(key)) continue;
    seenShare.add(key);
    if (s.role !== "viewer") downgraded++;
    records.push({ kind: "share", of: { kind: s.object_type, id: of }, with: { kind: s.user_id ? "person" : "group", id: withWho } });
  }
  if (lostShares) skip("Shares", `${lostShares} Share${lostShares === 1 ? "" : "s"}`, "Not in the file: they are of something that is not in it, or with someone or a Group that is not in it.");
  if (downgraded) skip("Shares", `${downgraded} Share${downgraded === 1 ? "" : "s"}`, "In the file as plain Shares: the file holds who sees a thing, not who may change it.");

}

/** The records of Set ups from Packs stay behind, and the Owner is told: the file holds no Positions (spec 0058). */
async function setUpRecordsStay(c: Ctx) {
  const { count } = await db().from("pack_setups").select("id", { count: "exact", head: true }).eq("workspace_id", c.ws);
  if (count) c.skip("Set ups from Starter Kits", `${count} record${count === 1 ? "" : "s"}`, "Not in the file: the record of a Set up, with its lines and who fills each Position. What it made is in the file.");
}

/** The Metrics a dashboard or deck draws, of those the actor sees. */
const drawn = (slots: Slot[], seen: Set<number>) => [...new Set(slots.flatMap((s) => s.exampleIds ?? []).filter((id) => seen.has(id)))];

/** Lists the dashboards and decks the actor sees by name with the Metrics each draws, notes what a ticked one pulls in, and lists the Metrics by name.
 * Security: only what the actor sees is listed or counted; ids of other Metrics never leave this function. */
async function usesAndItems(c: Ctx): Promise<void> {
  const { actor, ws, allMetrics, seen } = c;
  const dashboards = await dashboardsOf(c);
  const widgetsOf = await dashboardWidgets(c, dashboards);
  const take = (kind: "dashboard" | "deck", id: number, name: string, uses: number[]) => {
    if (c.wantItems) c.items.push({ kind, id, name, uses });
    if (c.chosen?.[kind === "dashboard" ? "dashboards" : "decks"]?.has(id)) for (const m of uses) c.needed.add(m);
    else if (c.chosen?.[kind === "dashboard" ? "dashboards" : "decks"]) c.unticked[kind].add(id);
  };
  for (const d of [...dashboards].sort((a, b) => a.id - b.id)) take("dashboard", d.id, String(d.name), drawn(toDashboardTemplate(widgetsOf.get(d.id) ?? [], allMetrics).slots, seen));
  const decks = await decksOf(c);
  const { data: deckRows } = decks.length ? await db().from("decks").select("id, name").eq("workspace_id", ws).in("id", decks.map((d) => d.id)) : { data: [] };
  for (const row of [...(deckRows ?? [])].sort((a, b) => (a.id as number) - (b.id as number))) {
    // One deck's document at a time: a document may be megabytes. A deck whose slides cannot be read draws nothing here; the file says why it is left out.
    let uses: number[] = [];
    if (c.wantItems || c.chosen?.decks?.has(row.id as number)) {
      try {
        const document = (await db().from("decks").select("document").eq("id", row.id as number).eq("workspace_id", ws).maybeSingle()).data?.document;
        const raw = storedSlides(document);
        uses = drawn(toDeckTemplate(raw.map(cleanSlideShapes).map((s) => s.shapes), allMetrics, {}, [], storedCovers(document), { keep: true }).slots, seen);
      } catch { /* reported with the deck itself */ }
    }
    take("deck", row.id as number, String(row.name), uses);
  }
  if (c.wantItems) {
    const group = (await tagSight(actor)).namesByMetric;
    const mine = allMetrics.filter((x) => seen.has(x.id)).sort((a, b) => a.id - b.id);
    // One read for the whole Workspace, asked for the Metrics the actor sees only: the facts of any other Metric are never read.
    const latest = mine.length ? await getLatestObservations(ws, { metricIds: mine.map((m) => m.id) }) : [];
    const byMetric = new Map<number, typeof latest>();
    for (const o of latest) (byMetric.get(o.metric_id) ?? byMetric.set(o.metric_id, []).get(o.metric_id)!).push(o);
    for (const m of mine) c.items.push({ kind: "metric", id: m.id, name: m.name, group: (group.get(m.id) ?? [])[0] ?? null, ...valueFacts(byMetric.get(m.id) ?? []) });
  }
}

/** Reads everything but the numbers into records, as the actor, and says what does not fit. */
async function plan(actor: Actor, everything = false, selection?: ExportSelection, wantItems = false): Promise<Plan> {
  const ws = actor.workspaceId;
  const leftOut: LeftOut[] = [];
  const skip = (what: string, name: string, why: string) => void leftOut.push({ what, name, why });
  const records: WorkspaceExportRecord[] = [];
  const over: string[] = [];
  const fit = looseFit((what) => over.push(what));
  /** A text that fits or null, noting why on the item when it does not. */
  const plainOrSkip = (what: string, name: string, text: unknown, max: number): string | null => {
    over.length = 0;
    const t = fit.plain(text, max);
    if (t === null) skip(what, name || "(unnamed)", `Left out: ${over[0]}.`);
    return t;
  };
  const [wsName, yearStart, attainment, clock, groupsAll, rawShares, allMetrics, teamRow, stage] = await Promise.all([workspaceName(actor), yearStartOf(ws), attainmentMethodOf(ws), workspaceClock(actor), getGroups(ws), getRawShares(ws), getMetrics(ws), db().from("workspaces").select("font_set").eq("id", ws).maybeSingle(), workspaceStage(actor)]);
  const headerName = fitsLabel(wsName, 80) ?? "Workspace";
  records.push({ kind: "header", format: WORKSPACE_EXPORT_FORMAT, ziffr: ZIFFR_VERSION, exportedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), workspace: { name: headerName, ...(/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(clock.timeZone) && knownTimeZone(clock.timeZone) ? { timeZone: clock.timeZone } : {}), yearStart, attainmentMethod: attainment, ...fontsField(teamRow.data?.font_set), ...(stage ? { stage } : {}), ...((await holdOf(ws)).on ? { holdSending: true } : {}) } });
  if (headerName !== wsName) skip("Workspace", wsName, "Its name is saved in the file as \u201cWorkspace\u201d, as it has line breaks or is too long for the file.");
  const metricLabel = new Map<number, string>();
  const metrics: Plan["metrics"] = [];
  const pairs = await pairLabels(ws);
  const c: Ctx = {
    pairs, actor, ws, records, skip, fit, over, plainOrSkip, allMetrics, yearStart, groupsAll, rawShares, metricLabel, metrics,
    groupLabel: new Map(), themeLabel: new Map(), personLabel: new Map(),
    labelOf: { dashboard: new Map(), deck: new Map(), workflow: new Map() },
    filled: (slots) => {
      const out: string[][] = [];
      for (const s of slots) {
        const labels = (s.exampleIds ?? []).map((id) => metricLabel.get(id));
        if (!labels.length || labels.some((l) => l === undefined)) return null;
        out.push(labels as string[]);
      }
      return out;
    },
    slotFiles: (slots) => slots.map((s, i) => {
      const first = (s.exampleIds ?? []).map((id) => metrics.find((x) => x.id === id)?.name).find(Boolean);
      const label = first ? fitsLabel(s.multiple && (s.exampleIds ?? []).length > 1 ? `${first} and more` : first, 60) : null;
      return { label: label ?? `Metric ${i + 1}`, ...(s.multiple ? { multiple: true as const } : {}) };
    }),
    shownDashboards: 0, everything,
    seen: new Set(), needed: new Set(), wantItems, items: [], unticked: { metric: new Set(), dashboard: new Set(), deck: new Set() },
    ...(selection ? { chosen: { ...(selection.metrics ? { metrics: new Set(selection.metrics) } : {}), ...(selection.dashboards ? { dashboards: new Set(selection.dashboards) } : {}), ...(selection.decks ? { decks: new Set(selection.decks) } : {}), ...(selection.workflows ? { workflows: new Set(selection.workflows) } : {}) } } : {}),
  };
  c.seen = everything ? new Set(allMetrics.map((m) => m.id)) : await visibleMetricIds(ws, actor.personId, allMetrics);
  await groupsThemesPeople(c);
  if (wantItems || selection) await usesAndItems(c);
  await metricRecords(c);
  await dashboardRecords(c);
  await deckRecords(c);
  await workflowRecords(c);
  await shareRecords(c);
  // Never for the demo, which installs no priced kit.
  if (!everything) records.push(...(await kitRecords(ws, { metrics: metricLabel, ...c.labelOf })));
  records.push(...(await offerRecords(actor, ws, c.everything, metrics, metricLabel)));
  await setUpRecordsStay(c);
  // Version 4 (spec 0111): never read for the demo, whose people are made up and whose copy is made from the records above.
  const slugLabel = new Map(allMetrics.flatMap((m) => (metricLabel.has(m.id) ? [[m.slug, metricLabel.get(m.id)!] as const] : [])));
  const afterGen: AsyncGenerator<WorkspaceExportRecord> = everything ? emptyRecords() : afterRecords({ actor, metricLabel, personLabel: c.personLabel, dashboardLabel: c.labelOf.dashboard, slugLabel, skip });
  // Only the first record is read now, to know whether the file is a version 4; the rest is read while it is written (the caps of the kinds are kept there).
  const firstAfter = await afterGen.next();
  const after = { any: !firstAfter.done, records: firstAfter.done ? afterGen : prepend(firstAfter.value, afterGen) };
  // More of a kind than the format holds is refused now, before a byte goes out, not found by the writer half way.
  const kinds = new Map<string, number>();
  for (const r of records) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
  for (const [kind, max] of Object.entries(WORKSPACE_EXPORT_LIMITS.perKind)) if ((kinds.get(kind) ?? 0) > max) throw new Error(`This Workspace has more ${kind} records than a Workspace Export holds (${max.toLocaleString("en")}).`);
  // A file that holds a Total is the newer format, which an older Ziffr refuses by name (spec 0058).
  if (records.some((r) => r.kind === "total")) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_TOTALS_FORMAT;
  // One that holds an Offer is newer still (spec 0088).
  if (records.some((r) => r.kind === "offer")) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_OFFERS_FORMAT;
  // One that holds anything of version 4, or a Workflow's asking schedule, is the newest: an older Ziffr refuses it by name.
  if (after.any || records.some((r) => r.kind === "workflow" && r.asking)) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_AFTER_FORMAT;
  // A file with more Tags, Slots, widgets or Metrics in a Slot, or a longer Total, than version 4 held is the newest: an older Ziffr refuses it by name.
  if (records.some((r) => exportOverOlderLimits(r) !== null)) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_ROOMY_FORMAT;
  // Last: one that says which parts belong together is read only by a Ziffr that knows lineage labels (spec 0136).
  if (records.some((r) => "lineage" in r)) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_LINEAGE_FORMAT;
  // And saved App Looks only by a Ziffr that keeps a list of them.
  if (records.some((r) => r.kind === "app_look")) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_LOOKS_FORMAT;
  // And priced kits only by a Ziffr that keeps their lock: an older one would leave it open.
  if (records.some((r) => r.kind === "kit")) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_KITS_FORMAT;
  // And when a Metric asks for a note, or a note's earlier words, only by a Ziffr that keeps both (spec 0064).
  if (records.some((r) => r.kind === "metric" && r.metric.format === METRIC_FILE_FORMAT_5) || (!everything && (await hasNoteHistory(ws, [...metricLabel.keys()])))) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_NOTES_FORMAT;
  // And values left out, decisions' outcomes and what Snapshot figures rest on: an older Ziffr would let those count (asked up front, the records are streamed).
  if (!everything && (await hasHeld(ws, [...metricLabel.keys()]))) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_HELD_FORMAT;
  // And Provisional values only by a Ziffr that keeps them apart from values (spec 0149).
  if (!everything && (await hasProvisional(ws, [...metricLabel.keys()]))) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_PROVISIONAL_FORMAT;
  // And the days a Feed has only by a Ziffr that keeps them.
  if (records.some((r) => r.kind === "metric" && r.expectedDays !== undefined)) (records[0] as HeaderRecord).format = WORKSPACE_EXPORT_EXPECTED_FORMAT;
  const labels: ExportLabels = { person: c.personLabel, group: c.groupLabel, metric: metricLabel, ...c.labelOf };
  return { records, after, leftOut, workspaceName: headerName, yearStart, metrics, labels, items: c.items };
}

/**
 * The whole demo read as the records of a Workspace Export, with which row each label stands for: what a Practice
 * Workspace is filled from (spec 0063). SECURITY: only ever the demo, whose people and numbers are made up, so it reads
 * everything (also what its Owner is not shared), asks for no sign-in and writes nothing (not even the Audit Log, which the demo's guard would refuse); any other
 * Workspace is refused. Who may copy it is decided by the caller.
 */
export async function demoAsRecords(owner: Actor): Promise<{ records: AsyncGenerator<WorkspaceExportRecord>; labels: ExportLabels; totals: Set<string> }> {
  if (owner.workspaceId !== DEMO_WORKSPACE_ID) throw new Forbidden();
  const p = await plan(owner, true);
  const totals = new Set(p.records.flatMap((r) => (r.kind === "total" ? [r.metric] : [])));
  return { records: recordsOf(owner, p, { values: 0, leftOut: 0 }), labels: p.labels, totals };
}

/** What the file will hold, apart from the numbers, and what stays out of it: for the page before the download. Owner only. */
export async function previewWorkspaceExport(actor: Actor, selection?: ExportSelection): Promise<ExportPreview> {
  await assertOwner(actor);
  const p = await plan(actor, false, selection, true);
  const counts = { group: 0, theme: 0, person: 0, metric: 0, dashboard: 0, deck: 0, workflow: 0, share: 0 };
  for (const r of p.records) if (r.kind in counts) counts[r.kind as keyof typeof counts]++;
  const always = { themes: p.records.flatMap((r) => (r.kind === "theme" ? [r.theme.name] : [])), people: p.records.flatMap((r) => (r.kind === "person" ? [r.name] : [])) };
  const inFile = { metrics: [...p.labels.metric.keys()], dashboards: [...p.labels.dashboard.keys()], decks: [...p.labels.deck.keys()], workflows: [...p.labels.workflow.keys()] };
  return { workspaceName: p.workspaceName, counts, leftOut: p.leftOut, items: p.items, inFile, always };
}

// -----------------------------------------------------------------------------------------------------------------------
// The numbers, in batches.

const BATCH = 1000;

/** The records of the numbers of one Metric: its Target Series, Projections and values. */
async function* numbersOf(actor: Actor, m: Plan["metrics"][number], yearStart: number, names: (ids: string[]) => Promise<Map<string, string>>, tally: { values: number; leftOut: number }): AsyncGenerator<TargetRecord | ProjectionRecord | ValueRecord> {
  const ws = actor.workspaceId;
  // Series: the Target Series first, then Projections, each by period. A Target Series point is one number: the upper
  // end of the range for a Metric where lower is better, the lower end otherwise (compare.ts, targetFor).
  const series = await allRows<Record<string, unknown>>((from, to) => db().from("series_values").select("id, kind, period_start, value, value_sealed").eq("workspace_id", ws).eq("metric_id", m.id).order("kind").order("period_start").order("id").range(from, to));
  for (const r of (await openRows("series_values", ws, series.map((s) => ({ ...s, metric_id: m.id })), "complete")) as unknown as { kind: string; period_start: string; value: unknown }[]) {
    // A Total that takes its Metrics' targets has none of its own to carry.
    if (m.noTargets && r.kind === "target") continue;
    if (typeof r.value !== "number") { tally.leftOut++; continue; }
    const record: TargetRecord | ProjectionRecord = r.kind === "target"
      ? { kind: "target", metric: m.label, period: r.period_start, ...(m.polarity === "lower" ? { max: r.value } : { min: r.value }) }
      : { kind: "projection", metric: m.label, period: r.period_start, value: r.value };
    if (exportNumbersProblem(record, m.period, yearStart)) tally.leftOut++;
    else yield record;
  }
  if (m.derived) return;
  // Forecasts (spec 0131), asked for by name: written as values marked `forecast`, which an import puts back into their own place.
  const given = await currentForecasts(ws, [m.id], {}, { held: true, keepLocked: true });
  const givenBy = await names([...new Set(given.flatMap((f) => [f.submitterId, f.enteredBy, f.approvedBy]).filter((x): x is string => typeof x === "string"))]);
  for (const f of given) {
    if (typeof f.value !== "number" || !Number.isFinite(f.value)) { tally.leftOut++; continue; }
    const submittedBy = f.submitterId ? givenBy.get(f.submitterId) : undefined;
    const at = new Date(f.createdAt);
    const record: ValueRecord = { kind: "value", metric: m.label, period: f.period, value: f.value, forecast: true, ...(Number.isNaN(at.getTime()) ? {} : { recordedAt: at.toISOString() }), ...(f.source === "spreadsheet" ? { source: "web_form" as const } : SOURCES.has(f.source) ? { source: f.source as ValueRecord["source"] } : {}), ...(submittedBy ? { submittedBy } : {}), ...(f.note ? { note: f.note } : {}), ...(f.held ? { waitsForApproval: true } : {}), ...(f.approvedBy ? { approvedBy: givenBy.get(f.approvedBy) ?? "A former member" } : {}) };
    const parts = (f.breakdown ?? []).map((b) => ({ label: b.label, value: b.value, ...(b.parent ? { parent: b.parent } : {}) }));
    const full: ValueRecord = parts.length && parts.length <= WORKSPACE_EXPORT_LIMITS.breakdown ? { ...record, breakdown: parts } : record;
    if (!exportNumbersProblem(full, m.period, yearStart)) { tally.values++; yield full; }
    else tally.leftOut++;
  }
  // Provisional values (spec 0149): only those still shown, marked, which an import keeps apart from values.
  const early = await provisionalValues(ws, [m.id]);
  const earlyBy = await names([...new Set(early.flatMap((p) => (p.submitterId ? [p.submitterId] : [])))]);
  for (const p of early) {
    const submittedBy = p.submitterId ? earlyBy.get(p.submitterId) : undefined;
    const record: ValueRecord = { kind: "value", metric: m.label, period: p.period, value: p.value, provisional: true, asOf: p.asOf, ...(submittedBy ? { submittedBy } : {}) };
    if (!exportNumbersProblem(record, m.period, yearStart)) { tally.values++; yield record; }
    else tally.leftOut++;
  }
  // Values, in the order they were recorded; a Breakdown with each, its labels opened.
  for (let after = 0; ; ) {
    const { data } = await db().from("observations").select("id, period_start, value, value_sealed, submitter_id, entered_by, submitted_by_name, entered_by_name, source, imported, created_at").eq("workspace_id", ws).eq("metric_id", m.id).eq("made_up", false).gt("id", after).order("id").limit(BATCH);
    if (!data?.length) return;
    after = data[data.length - 1].id as number;
    const rows = await openRows("observations", ws, data, "complete");
    const ids = rows.map((r) => r.id as number);
    const parts = new Map<number, { id: number; parent: number | null; label: string; value: number }[]>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: b } = await db().from("breakdown_rows").select("id, observation_id, parent_id, label, value, value_sealed, position").eq("workspace_id", ws).in("observation_id", ids.slice(i, i + 200)).order("observation_id").order("position").order("id");
      for (const r of await openRows("breakdown_rows", ws, b)) if (typeof r.value === "number" && typeof r.label === "string") (parts.get(r.observation_id as number) ?? parts.set(r.observation_id as number, []).get(r.observation_id as number)!).push({ id: r.id as number, parent: (r.parent_id as number | null) ?? null, label: r.label, value: r.value });
    }
    const who = await names([...new Set(rows.flatMap((r) => [r.submitter_id, r.entered_by]).filter((x): x is string => typeof x === "string"))]);
    for (const r of rows) {
      if (typeof r.value !== "number" || !Number.isFinite(r.value)) { tally.leftOut++; continue; }
      // An imported value has no person, only the sealed name it came with (spec 0040): exported as that name again.
      const keptName = (v: unknown) => (typeof v === "string" ? fitsLabel(v, WORKSPACE_EXPORT_LIMITS.name) ?? undefined : undefined);
      const submittedBy = (r.submitter_id ? who.get(String(r.submitter_id)) : undefined) || keptName(r.submitted_by_name);
      // Who entered a Filled-in Value for the submitter, as a name like the submitter (spec 0046).
      const enteredBy = (r.entered_by ? who.get(String(r.entered_by)) : undefined) || keptName(r.entered_by_name);
      // The export format knows no file: such a value travels as one typed by hand.
      const stored = r.source === "spreadsheet" ? "web_form" : String(r.source);
      const source = r.imported ? "import" : SOURCES.has(stored) ? (stored as ValueRecord["source"]) : undefined;
      const at = new Date(String(r.created_at));
      const kept = exportedBreakdown(parts.get(r.id as number) ?? []);
      const breakdown = kept.rows;
      if (kept.left) tally.leftOut++;
      const base: ValueRecord = { kind: "value", metric: m.label, period: String(r.period_start), value: r.value, ...(Number.isNaN(at.getTime()) ? {} : { recordedAt: at.toISOString() }), ...(source ? { source } : {}), ...(submittedBy ? { submittedBy } : {}), ...(enteredBy ? { enteredBy } : {}) };
      // A Breakdown that does not fit (too many rows, a repeated label) is left off the value, never the value itself.
      const withBreakdown: ValueRecord = breakdown.length && breakdown.length <= WORKSPACE_EXPORT_LIMITS.breakdown ? { ...base, breakdown } : base;
      if (!exportNumbersProblem(withBreakdown, m.period, yearStart)) { tally.values++; yield withBreakdown; }
      else if (withBreakdown !== base && !exportNumbersProblem(base, m.period, yearStart)) { tally.values++; tally.leftOut++; yield base; }
      else tally.leftOut++;
    }
    if (data.length < BATCH) return;
  }
}

/** A value's Breakdown rows as the file has them: each label that fits, a part naming its parent's label (spec 0041, ticket 12). A Breakdown with parents in which a name does not fit, or that the file's own reader would refuse (a repeated name a flat Breakdown allowed, a label that did not open), is left off whole, and `left` says so, so the export counts it as left out: a part must never be written as a row at the top, and nothing is dropped without being counted. */
export function exportedBreakdown(rows: { id: number; parent: number | null; label: string; value: number }[]): { rows: { label: string; value: number; parent?: string }[]; left: boolean } {
  const named = rows.map((b) => ({ ...b, fits: fitsLabel(b.label, WORKSPACE_EXPORT_LIMITS.label) }));
  if (!named.some((b) => b.parent !== null)) return { rows: named.flatMap((b) => (b.fits ? [{ label: b.fits, value: b.value }] : [])), left: false };
  // A row at the top has no parent (null), which no id matches.
  const label = new Map(named.map((b) => [b.id, b.fits]));
  const out = named.map((b) => ({ label: b.fits, value: b.value, parent: label.get(b.parent as number) }));
  const whole = out.every((b, i) => b.label && (named[i].parent === null || b.parent));
  if (!whole) return { rows: [], left: true };
  const listed = out.map((b) => ({ label: b.label as string, value: b.value, ...(b.parent ? { parent: b.parent } : {}) }));
  return readParents(listed).ok ? { rows: listed, left: false } : { rows: [], left: true };
}

/** Every record of the file after its header, in the order the format needs, as an async stream. */
async function* recordsOf(actor: Actor, p: Plan, tally: { values: number; leftOut: number }): AsyncGenerator<WorkspaceExportRecord> {
  yield* p.records;
  // The names of the people who submitted values, read once each and opened; "" where one has none that fits.
  const known = new Map<string, string>();
  const names = async (ids: string[]) => {
    const need = ids.filter((id) => !known.has(id));
    for (let i = 0; i < need.length; i += 200) {
      const { data } = await db().from("profiles").select("id, name").in("id", need.slice(i, i + 200));
      for (const r of await openNames(actor.workspaceId, data ?? [])) known.set(String(r.id), fitsLabel(r.name, WORKSPACE_EXPORT_LIMITS.name) ?? "");
    }
    return new Map(ids.flatMap((id) => (known.get(id) ? [[id, known.get(id)!] as const] : [])));
  };
  // Labels are compared by JavaScript code units, the order the format wants for its Target Series and Projections.
  for (const m of [...p.metrics].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))) yield* numbersOf(actor, m, p.yearStart, names, tally);
  // What lives inside the Workspace comes last, so a Lock is read after the values it locks.
  // The records of version 4 are held to the caps of the format here, where they are written: more of a kind than it holds,
  // or one line longer than a line may be, is left out with a notice, never a refused file.
  const counts = new Map<string, number>();
  for (const r of p.records) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  const cut = new Map<string, number>();
  let long = 0;
  for await (const r of p.after.records) {
    const max = (WORKSPACE_EXPORT_LIMITS.perKind as Record<string, number>)[r.kind];
    if (Buffer.byteLength(JSON.stringify(r), "utf8") > AFTER_LINE_BUDGET) { long++; continue; }
    const n = (counts.get(r.kind) ?? 0) + 1;
    if (max !== undefined && n > max) { cut.set(r.kind, (cut.get(r.kind) ?? 0) + 1); continue; }
    counts.set(r.kind, n);
    yield r;
  }
  for (const [kind, n] of cut) p.leftOut.push({ what: "Workspace", name: `${n.toLocaleString("en")} ${kind} record${n === 1 ? "" : "s"}`, why: `Left out: a Workspace Export holds at most ${((WORKSPACE_EXPORT_LIMITS.perKind as Record<string, number>)[kind]).toLocaleString("en")} of them.` });
  if (long) p.leftOut.push({ what: "Workspace", name: `${long.toLocaleString("en")} record${long === 1 ? "" : "s"}`, why: "Left out: a line of the file is limited in size and these were longer." });
}

async function* emptyRecords(): AsyncGenerator<never> {}
async function* prepend<T>(first: T, rest: AsyncGenerator<T>): AsyncGenerator<T> { yield first; yield* rest; }

// -----------------------------------------------------------------------------------------------------------------------
// The download.

/** A Workspace Export being downloaded: the file's name, and its bytes as a stream. */
export type WorkspaceExportDownload = { filename: string; stream: AsyncGenerator<Uint8Array>; leftOut: LeftOut[] };

/**
 * Starts a Workspace Export for the Workspace's Owner: checks who asks, records that it began,
 * and hands back the stream of the file (gzipped), built while it is read and never stored. The caller sends the stream
 * as it is and, if it throws, ends the response with an error rather than a short file. When the stream ends, or is cut,
 * the Audit Log records how many bytes and values it held and whether it was complete. `now` is for tests.
 */
export async function exportWorkspace(actor: Actor, options: { now?: Date; gzip?: boolean; signal?: AbortSignal; selection?: ExportSelection } = {}): Promise<WorkspaceExportDownload> {
  await assertOwner(actor);
  const now = options.now ?? new Date();
  // The hour is counted from exports that got a place, so a refusal for being busy does not use up the Owner's allowance; one at a time per Workspace keeps a burst from slipping past.
  const { count } = await db().from("audit_events").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("kind", "export.workspace").gte("at", new Date(now.getTime() - 3_600_000).toISOString());
  if ((count ?? 0) >= WORKSPACE_EXPORTS_PER_HOUR) throw new WorkspaceExportLimit();
  const p = await plan(actor, false, options.selection);
  const gzip = options.gzip !== false;
  const tally = { values: 0, leftOut: 0 };
  let bytes = 0;
  let complete = false;
  let started = false;
  // Recorded as soon as the export has a place, before anything is built: an attempt that is cut off, times out or is
  // refused as too big still counts toward the hour; only the refusal for being busy (no place taken) does not.
  const onStart = async () => {
    started = true;
    await auditOrRefuse(actor, { kind: "export.workspace", object: { type: "workspace", id: actor.workspaceId }, details: { format: WORKSPACE_EXPORT_FORMAT, gzip } });
  };
  async function* counted() {
    try {
      for await (const chunk of writeWorkspaceExport(recordsOf(actor, p, tally), { gzip, sealed: true, signal: options.signal, owner: actor.workspaceId, onStart })) {
        bytes += chunk.byteLength;
        yield chunk;
      }
      complete = true;
    } finally {
      // However it ended: finished, failed or cut off by the person closing the download (nothing when it never started).
      if (started) await audit(actor, { kind: "export.workspace_finished", object: { type: "workspace", id: actor.workspaceId }, details: { complete, bytes, values: tally.values, numbers_left_out: tally.leftOut, left_out: p.leftOut.length } }).catch(() => {});
    }
  }
  return { filename: `ziffr-workspace-${new Date().toISOString().slice(0, 10)}.jsonl${gzip ? ".gz" : ""}`, stream: counted(), leftOut: p.leftOut };
}
