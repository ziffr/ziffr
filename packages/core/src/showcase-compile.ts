// Compiling a Showcase File (GLOSSARY: Showcase, Showcase File) into the records of a Workspace Export, so the one import
// builds it (spec 0098: one build path). Pure: no database, no clock (the caller says what today is), nothing random (the
// numbers come from the seeded generator). The same file on the same day gives the same records.
import { generate, seriesLimits, isCalculatedOverOffered, isOfferedRef, metricOwner, widgetMetricNames, valueFacts, resolveShares, UNITS, type ExpandedShowcase, type ResolvedShare, type ShowcaseMetric, type ShowcaseTheme, type ShowcaseWorkspace } from "@ziffr/showcase";
import type { DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import type { DeckTemplateFile } from "@ziffr/pack/deck-template-file";
import type { MetricFile } from "@ziffr/pack/metric-file";
import { WORKSPACE_EXPORT_TOTALS_FORMAT, type DashboardRecord, type DeckRecord, type GroupRecord, type HeaderRecord, type MetricRecord, type PersonRecord, type ProjectionRecord, type TargetRecord, type TotalRecord, type ValueRecord, type WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { fontSet } from "./font-sets";
import { bundledPacks } from "./included-packs";
import { periodStart, shiftPeriod } from "./periods";
import { STANDARD_THEMES } from "./standard-themes";
import type { AskingDays, ThemeSlides, ThemeTokens } from "./types";

type Span = Parameters<typeof shiftPeriod>[1];
type YearStart = Parameters<typeof periodStart>[2];

/** One Metric as built: what to compare it with afterwards (`file` is what the import is given). */
export type CompiledMetric = { id: string; name: string; unit: string; format: string; period: string; polarity: string; aggregation: string; formula: string | null; values: { period: string; value: number }[];
  /** The channel a value was given in the file (a spreadsheet or no channel is left out), by period. */
  sources: { period: string; source: string }[];
  /** One number per period, as the Target Series stores it (the upper end where lower is better, else the lower end). */
  targets: { period: string; value: number }[];
  projections: { period: string; value: number }[];
  tags: string[];
  otherNames: string[];
  /** Notes on values, written through the note store once the values are in. */
  notes: { period: string; words: string }[];
  /** The ids of the people who fill it in (no Prompt is started). */
  submitters: string[];
  /** The ids of the Metrics a Total adds up, or null for a Metric that is no Total. */
  totalOf: string[] | null;
};
/** One dashboard as built: its name and, for each widget, the ids of its Metrics. A dashboard with `placed` is built by the
 * Runner through the core's placing operation once the Offers exist (spec 0100 ticket 11): its widgets name own ids or offered
 * references (`<workspace>/<metric-id>`), and `placed` holds the place of each, in the same order. */
export type CompiledDashboard = { name: string; widgets: { view: string; metrics: string[] }[]; placed?: { x: number; y: number; w: number; h: number }[];
  /** The person of the file who owns it; null is the Workspace's Owner. */
  owner?: string | null;
  /** True when the import holds one stand-in widget only, which the Runner takes off (no widget of the file is of own Metrics). */
  placeholder?: true };
/** One deck as built: its name, its owner (the file's person id, or none for the Workspace's Owner) and, for each slide, its widgets with the ids of their Metrics. */
export type CompiledDeck = { name: string; owner: string | null; slides: { widgets: { view: string; metrics: string[] }[] }[] };
/** A made-up person as built. */
export type CompiledPerson = { id: string; name: string; email: string; role: "owner" | "admin" | "member" | "guest" };
/** A Theme as built: what is stored, and the logo's data URL. */
export type CompiledTheme = { name: string; tokens: ThemeTokens; slides: ThemeSlides; fontSet: string | null };

/** One step of a Workflow as built: people are the file's ids. */
export type CompiledStep =
  | { type: "remind"; daysBefore: number }
  | { type: "escalate"; to: "stand-in" | "owner"; daysAfter: number }
  | { type: "check"; changePct: number; outsideTarget: boolean }
  | { type: "approve"; approvers: string[]; values: "unusual" | "every" }
  | { type: "publish"; lock: boolean };
/** A Workflow as built; `asking` is intent only (a Showcase never starts it). */
export type CompiledWorkflow = { id: string; name: string; dueWorkingDays: number; steps: CompiledStep[]; asking: { hour: number | null; days: AskingDays } | null };
/** A Stand-in as built: `away` is the submitter's absence, if the file gave one. */
export type CompiledStandIn = { metric: string; submitter: string; standIn: string; away: { starts: string; ends: string } | null };
/** An Alert as built: `by` is null for the Workspace's own Owner. */
export type CompiledAlert = { metric: string; by: string | null; condition: { kind: string; value?: string; share?: string }; delivery: string };
/** History as built, with real dates: a Prompt, an Approval or a thread that happened before, as a record (nothing was sent). */
export type CompiledHistory = {
  prompts: { metric: string; person: string; period: string; askedAt: string; answeredAt: string | null; source: string | null; reminders: { at: string; state: "sent" | "skipped" }[] }[];
  approvals: { metric: string; period: string; approver: string; outcome: "approved" | "sent-back" | "waiting"; askedAt: string; decidedAt: string | null; comment: string | null }[];
  threads: { metric: string; period: string; kind: "question" | "todo"; by: string; to: string; text: string; madeAt: string; dueOn: string | null; replies: { by: string; text: string; at: string }[]; done: boolean }[];
};

/** A Metric calculated from numbers other Workspaces offer (spec 0104 decision 13): left out of the import, made by the Runner through the
 * core's creation operation once the Offers exist. `formula` is the file's, with `{id}` for the Workspace's own Metrics and
 * `{<workspace>/<id>}` for offered ones; `owner` is the file's person id, or null for the Workspace's Owner. */
export type CompiledCalculated = { id: string; name: string; formula: string; period: string | null; unit: string | null; format: string | null; polarity: string | null; owner: string | null };

/** One Workspace of a file, compiled. */
export type CompiledWorkspace = {
  slug: string;
  /** The Metrics calculated from offered numbers, in the file's order (not among `metrics`: the import never makes them). */
  calculated: CompiledCalculated[];
  header: HeaderRecord;
  records: WorkspaceExportRecord[];
  metrics: CompiledMetric[];
  people: CompiledPerson[];
  groups: { name: string; members: string[] }[];
  dashboards: CompiledDashboard[];
  /** The decks, in the file's order; their records are `deck-<index>`. */
  decks: CompiledDeck[];
  /** The ids of the Packs of Ziffr's own the file installs, in order. */
  packs: string[];
  /** The simulated Feeds: a name and the ids of the Metrics each is the Submitter of. */
  feeds: { name: string; metrics: string[] }[];
  /** Who sees what, by the file's own labels (`dashboard-<index>` for a dashboard); the Runner makes them through the core's Share operations. */
  shares: ResolvedShare[];
  theme: CompiledTheme;
  /** The labels of the Metrics that are Totals. */
  totals: string[];
  profile: { industry: string | null; country: string | null; currency: string | null; numberStyle: string | null };
  yearStart: number;
  timeZone: string;
  /** The newest period of every Metric is the period of this day. */
  today: string;
  workflows: CompiledWorkflow[];
  /** The Workflow of each Metric, by the Metric's id and the Workflow's. */
  metricWorkflows: { metric: string; workflow: string }[];
  standIns: CompiledStandIn[];
  alerts: CompiledAlert[];
  history: CompiledHistory;
  /** What the Runner's digest reads instead of the held moments: history with no cap and every value's own recording moment, so
   * that a later day alone never rebuilds a Showcase. Never written. */
  stable: { history: CompiledHistory; recorded: string[] };
};

/** What compiling needs from outside the file: today, and the folder's files (the logos). */
export type CompileContext = { now: Date; readFile: (path: string) => Uint8Array | undefined };

const SYMBOL: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", JPY: "¥", CHF: "CHF", INR: "₹" };

/** What a declared Metric's unit word means as the unit text and the way a value is written. */
function unitOf(unit: string | undefined, currency: string): { unit: string; format: "number" | "currency" | "percent" } {
  switch (unit ?? "number") {
    case "currency": return { unit: SYMBOL[currency] ?? currency, format: "currency" };
    case "percent": return { unit: "%", format: "percent" };
    case "multiple": return { unit: "x", format: "number" };
    case "number": return { unit: "", format: "number" };
    default: return { unit: unit!, format: "number" };
  }
}

/** A Metric of the file as a Metric file: from the Metric Catalog when it names a key, else as declared. */
function metricFile(m: ShowcaseMetric, currency: string, at: string): MetricFile {
  if (m.key) {
    const packs = [...bundledPacks().values()].filter((b) => !m.pack || b.id === m.pack);
    for (const b of packs) {
      const entry = b.pack.contents.metrics?.find((e) => e.key === m.key);
      // A Catalog Metric is generated, never Derived: its Pack's formula is left out, so its numbers are made up like the rest.
      if (entry) {
        const rest: Record<string, unknown> = { ...entry.metric };
        delete rest.formula;
        delete rest.sources;
        return { ...rest, name: m.name ?? entry.metric.name } as typeof entry.metric;
      }
    }
    throw new Error(`${at}: no Pack of Ziffr has the Catalog key “${m.key}”.`);
  }
  const u = unitOf(m.unit, currency);
  return {
    format: "ziffr.metric/2", name: m.name!, period: m.period ?? "month", aggregation: m.aggregation ?? "last", polarity: m.polarity ?? "higher",
    unit: u.unit, valueFormat: u.format, ...(m.formula ? { formula: m.formula } : {}),
  } as MetricFile;
}

/** A Metric of a file as its interview's proposal speaks of it: the name it is built with, the file's word for its unit and
 * what is good (GLOSSARY: Showcase File, `proposal`). */
export function metricShape(m: ShowcaseMetric): { name: string; unit: string; polarity: string } {
  const f = metricFile(m, "XXX", "proposal");
  const made = f.unit ?? "number";
  const unit = m.key
    ? f.valueFormat === "currency" || f.valueFormat === "percent" ? f.valueFormat : made === "x" ? "multiple" : (UNITS as readonly string[]).includes(made) ? made : "number"
    : m.unit ?? "number";
  return { name: f.name, unit, polarity: f.polarity ?? "higher" };
}

/** The dashboard of the file as a record: a Pack's Dashboard Template with the slots this Workspace can fill (a widget
 * whose slots it cannot fill is left out), or the declared widgets. */
function dashboardRecord(index: number, d: { name: string; template?: string; widgets?: { metric: string; view?: string }[] }, catalog: Map<string, string>, ids: string[]): { record: DashboardRecord; shown: CompiledDashboard } {
  const own = (): { dashboard: DashboardTemplateFile; slots: string[][] } => {
    const picked: { metric: string; view?: string }[] = d.widgets ?? ids.slice(0, 6).map((metric) => ({ metric }));
    const used = [...new Set(picked.map((w) => w.metric))];
    return {
      dashboard: {
        format: "ziffr.dashboard-template/1", name: d.name, slots: used.map((m) => ({ label: m })),
        widgets: picked.map((w, k) => ({ view: (w.view ?? "number") as never, slots: [used.indexOf(w.metric)], x: (k % 2) * 6, y: Math.floor(k / 2) * 5, w: 6, h: 5 })),
      },
      slots: used.map((m) => [m]),
    };
  };
  let made: { dashboard: DashboardTemplateFile; slots: string[][] } | null = null;
  if (d.template) {
    for (const b of bundledPacks().values()) {
      const t = b.pack.contents.dashboards?.find((e) => e.key === d.template)?.template;
      if (!t) continue;
      const fill = t.slots.map((s) => (s.suggests ? catalog.get(s.suggests) : undefined));
      const panelSlots = (w: DashboardTemplateFile["widgets"][number]) => [...w.slots, ...((w.settings?.panels ?? []).flatMap((p) => (p.slot === undefined ? [] : [p.slot])))];
      const widgets = t.widgets.filter((w) => panelSlots(w).every((s) => fill[s] !== undefined));
      const kept = [...new Set(widgets.flatMap(panelSlots))].sort((a, b) => a - b);
      const to = new Map(kept.map((s, i) => [s, i]));
      if (widgets.length) {
        made = {
          dashboard: {
            ...t, name: d.name, slots: kept.map((s) => t.slots[s]!),
            widgets: widgets.map((w) => ({ ...w, slots: w.slots.map((s) => to.get(s)!), ...(w.settings?.panels ? { settings: { ...w.settings, panels: w.settings.panels.map((p) => (p.slot === undefined ? p : { ...p, slot: to.get(p.slot)! })) } } : {}) })),
          },
          slots: kept.map((s) => [fill[s]!]),
        };
      }
      break;
    }
  }
  made ??= own();
  return {
    record: { kind: "dashboard", id: `dashboard-${index}`, dashboard: made.dashboard, slots: made.slots },
    shown: { name: d.name, widgets: made.dashboard.widgets.map((w) => ({ view: w.view, metrics: w.slots.map((s) => made!.slots[s]![0]!) })) },
  };
}

/** The widgets of a deck as the Runner builds them: one Metric of the Workspace each. A deck drawing offered Metrics, or several
 * Metrics in a widget, is valid in the file but waits for spec 0100 ticket 4 (decks drawing Offered Metrics); the build says so and
 * stops rather than half-building. */
function ownWidgets(at: string, widgets: { metric?: string | undefined; metrics?: string[] | undefined; view?: string | undefined }[] | undefined): { metric: string; view?: string }[] | undefined {
  return widgets?.map((w, j) => {
    if (w.metric === undefined || w.metrics !== undefined || isOfferedRef(w.metric)) throw new Error(`${at}.widgets[${j}]: a deck widget of offered Metrics, or of several Metrics, is not built yet (spec 0100 ticket 4); the file is valid, but the Runner cannot build it yet.`);
    return { metric: w.metric, ...(w.view ? { view: w.view } : {}) };
  });
}

type Declared = { metric?: string | undefined; metrics?: string[] | undefined; view?: string | undefined };
/** Whether a dashboard widget needs the layout of spec 0100: it names an offered Metric or a list of Metrics. */
const placedWidget = (w: Declared): boolean => w.metrics !== undefined || (w.metric !== undefined && isOfferedRef(w.metric));

/** The places of widgets on the 12-column grid: one Metric takes half a row, several take a whole row. */
function placesOf(widgets: Declared[]): NonNullable<CompiledDashboard["placed"]> {
  let x = 0, y = 0, rowHeight = 0;
  return widgets.map((w) => {
    const wide = widgetMetricNames(w).length > 1, width = wide ? 12 : 6, height = wide ? 6 : 5;
    if (x + width > 12) { y += rowHeight; x = 0; rowHeight = 0; }
    const place = { x, y, w: width, h: height };
    x += width;
    rowHeight = Math.max(rowHeight, height);
    return place;
  });
}

/** A dashboard that holds an offered widget, or a widget of several Metrics, as the import can make it: the widgets of own Metrics
 * only (several to a widget are slots of the template), in the places the file lays out. A widget with an offered Metric is placed
 * by the Runner through the core once the Offers exist (the Offers are made after the import), in the place `placed` gives. A dashboard
 * with no widget of own Metrics starts with one placeholder (the import cannot make an empty dashboard) that the Runner takes off. */
function placedDashboard(at: string, index: number, d: { name: string; widgets: Declared[] }, ids: string[]): { record: DashboardRecord; shown: CompiledDashboard } {
  const places = placesOf(d.widgets);
  const own = d.widgets.map((w, k) => ({ w, k })).filter(({ w }) => !widgetMetricNames(w).some(isOfferedRef));
  let used = [...new Set(own.flatMap(({ w }) => widgetMetricNames(w)))];
  let widgets: DashboardTemplateFile["widgets"] = own.map(({ w, k }) => ({ view: (w.view ?? "number") as never, slots: widgetMetricNames(w).map((m) => used.indexOf(m)), ...places[k]! }));
  const placeholder = !widgets.length;
  if (placeholder) {
    if (!ids.length) throw new Error(`${at}: a dashboard of offered Metrics needs a Metric of its own Workspace to start from (the import cannot make an empty dashboard).`);
    used = [ids[0]!];
    widgets = [{ view: "number" as never, slots: [0], x: 0, y: 0, w: 6, h: 5 }];
  }
  const dashboard: DashboardTemplateFile = { format: "ziffr.dashboard-template/1", name: d.name, slots: used.map((label) => ({ label })), widgets };
  return {
    record: { kind: "dashboard", id: `dashboard-${index}`, dashboard, slots: used.map((m) => [m]) },
    shown: { name: d.name, widgets: d.widgets.map((w) => ({ view: w.view ?? "number", metrics: widgetMetricNames(w) })), placed: places, ...(placeholder ? { placeholder: true } : {}) },
  };
}

/** The deck of the file as a record: slides of at most four widgets, laid out in a grid. The Metrics are the declared
 * widgets', or, for a Pack's Deck Template, the ones its Slots suggest that this Workspace has. The Pack's own slides are
 * made by the deck maker from today's values and are not copied: a Showcase shows the deck's Metrics, not its words. */
function deckRecord(index: number, d: { name: string; template?: string; widgets?: { metric: string; view?: string }[] }, catalog: Map<string, string>, ids: string[]): { record: DeckRecord; shown: CompiledDeck } {
  let picked: { metric: string; view?: string }[] = d.widgets ?? [];
  if (!picked.length && d.template) {
    for (const b of bundledPacks().values()) {
      const t = b.pack.contents.decks?.find((e) => e.key === d.template)?.template;
      if (!t) continue;
      picked = [...new Set(t.slots.flatMap((s) => (s.suggests && catalog.get(s.suggests) ? [catalog.get(s.suggests)!] : [])))].map((metric) => ({ metric }));
      break;
    }
  }
  if (!picked.length) picked = ids.slice(0, 8).map((metric) => ({ metric }));
  picked = picked.slice(0, 16);
  const used = [...new Set(picked.map((w) => w.metric))];
  const cell = [[0, 0], [640, 0], [0, 360], [640, 360]] as const;
  const slides: DeckTemplateFile["slides"] = [];
  for (let at = 0; at < picked.length; at += 4) {
    slides.push({ shapes: picked.slice(at, at + 4).map((w, k) => ({ shape: "widget" as const, view: (w.view ?? "number") as never, slots: [used.indexOf(w.metric)], x: cell[k]![0] + 10, y: cell[k]![1] + 10, w: 620, h: 340 })) });
  }
  const deck: DeckTemplateFile = { format: "ziffr.deck-template/1", name: d.name, slots: used.map((m) => ({ label: m })), slides };
  return {
    record: { kind: "deck", id: `deck-${index}`, deck, slots: used.map((m) => [m]) },
    shown: { name: d.name, owner: (d as { owner?: string }).owner ?? null, slides: slides.map((sl, i) => ({ widgets: picked.slice(i * 4, i * 4 + 4).map((w) => ({ view: w.view ?? "number", metrics: [w.metric] })) })) },
  };
}

/** The Theme of a Workspace: the file's own by name, or a standard one, with its colours, fonts and logo. */
function themeOf(ws: ShowcaseWorkspace, themes: ShowcaseTheme[], ctx: CompileContext): CompiledTheme {
  const own = themes.find((t) => t.name === ws.theme);
  const base = STANDARD_THEMES.find((t) => t.key === (own?.base ?? ws.theme ?? "ziffr-light")) ?? STANDARD_THEMES[0]!;
  const set = own?.fontSet ? fontSet(own.fontSet) : undefined;
  const fonts = set ? { fontHeading: set.heading, fontBody: set.body, fontFigures: set.figures } : own?.fonts ? { fontHeading: own.fonts.heading, fontBody: own.fonts.body, fontFigures: own.fonts.figures } : {};
  const colours = Object.fromEntries(Object.entries(own?.colors ?? {}).map(([k, v]) => [k, v.toUpperCase()]));
  let logo: string | null = null;
  if (own?.logo) {
    const bytes = ctx.readFile(own.logo);
    if (!bytes) throw new Error(`The logo file “${own.logo}” is not in the folder.`);
    logo = `data:image/${own.logo.endsWith(".png") ? "png" : "jpeg"};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  return {
    name: (own?.name ?? base.name).slice(0, 60),
    tokens: { ...base.tokens, ...colours, ...fonts } as ThemeTokens,
    slides: { ...base.slides, logo, logo_ratio: base.slides.logo_ratio },
    fontSet: own?.fontSet ?? null,
  };
}

/** Compiles one Workspace of the expanded file. `ids` are the ids its records carry; a name used twice is refused. */
export function compileWorkspace(file: ExpandedShowcase, whole: ShowcaseWorkspace, ctx: CompileContext): CompiledWorkspace {
  // A Metric calculated from offered numbers is not part of the import: the Offers it rests on do not exist yet. `check` refuses every
  // other mention of one, so nothing below names it.
  const ws: ShowcaseWorkspace = whole.metrics.some(isCalculatedOverOffered) ? { ...whole, metrics: whole.metrics.filter((m) => !isCalculatedOverOffered(m)) } : whole;
  const calculated: CompiledCalculated[] = whole.metrics.filter(isCalculatedOverOffered).map((m) => {
    const u = m.unit === undefined ? null : unitOf(m.unit, whole.currency ?? "USD");
    return { id: m.id, name: m.name ?? m.id, formula: m.formula!, period: m.period ?? null, unit: u?.unit ?? null, format: u?.format ?? null, polarity: m.polarity ?? null, owner: metricOwner(whole, m) ?? null };
  });
  const at = `workspaces[${ws.slug}]`;
  const currency = ws.currency ?? "USD";
  const yearStart = (ws.yearStart ?? 1) as YearStart;
  const records: WorkspaceExportRecord[] = [];
  const header: HeaderRecord = { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.0.0", exportedAt: ctx.now.toISOString(), workspace: { name: ws.name, timeZone: ws.timeZone ?? "UTC", ...(ws.yearStart ? { yearStart: ws.yearStart } : {}) } };
  const theme = themeOf(ws, file.themes ?? [], ctx);
  if (theme.fontSet) header.workspace.fontSet = theme.fontSet;

  const people: CompiledPerson[] = (ws.people ?? []).map((p) => ({ id: p.id, name: p.name, email: p.email.toLowerCase(), role: p.role }));
  const groups = (ws.groups ?? []).map((g) => ({ name: g.name, members: g.members }));
  for (const g of groups) records.push({ kind: "group", id: g.name, name: g.name } satisfies GroupRecord);
  for (const p of people) {
    // A file's Owner is made an Admin for the import, which never makes an Owner: the runner sets the real Role.
    const role = p.role === "owner" ? "admin" : p.role;
    records.push({ kind: "person", id: p.id, name: p.name, email: p.email, role, groups: groups.filter((g) => g.members.includes(p.id)).map((g) => g.name) } satisfies PersonRecord);
  }

  const today = periodStart(ctx.now, "day", yearStart);
  const dayMs = 86_400_000;
  const dayPlus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * dayMs).toISOString().replace(/T.*$/, "");
  // A person of the file is named by their name in a value's record (an imported value keeps only a name); anyone else by the words given.
  const nameOf = (id: string | undefined) => (id === undefined ? undefined : people.find((p) => p.id === id)?.name ?? id);
  const pending: { id: string; parts: string[]; first: string }[] = [];
  const recorded: string[] = [];
  const numbersOf: { id: string; targets: TargetRecord[]; projections: ProjectionRecord[]; values: ValueRecord[] }[] = [];
  const metrics: CompiledMetric[] = [];
  const timeline = new Map<string, { periods: string[]; ends: string[] }>();
  const names = new Set<string>();
  const catalog = new Map<string, string>();
  ws.metrics.forEach((m, i) => {
    const file1 = metricFile(m, currency, `${at}.metrics[${i}]`);
    if (names.has(file1.name.toLowerCase())) throw new Error(`${at}.metrics[${i}]: two Metrics are called “${file1.name}”; give each its own name.`);
    names.add(file1.name.toLowerCase());
    if (m.key) catalog.set(m.key, m.id);
    const derived = Boolean(m.formula) && !m.key;
    const n = m.values?.length ?? m.periods ?? 24;
    const newest = periodStart(ctx.now, file1.period as Span, yearStart);
    const isTotal = Boolean(m.totalOf);
    const numbers = derived || isTotal ? [] : m.values ?? generate({ shape: m.shape ?? "steady-growth", level: m.level, from: m.from, to: m.to, ...seriesLimits({ ...m, allowedMin: m.allowedMin ?? file1.allowedMin, allowedMax: m.allowedMax ?? file1.allowedMax }, file1.valueFormat === "percent"), periods: n, seed: `${ws.slug}/${m.id}/${m.seed ?? 0}` });
    const span = file1.period as Span;
    const pos = (k: number) => shiftPeriod(newest, span, -(n - 1 - k));
    const periods = numbers.map((_, k) => pos(k));
    // The day a period ends: the day before the next one starts.
    const ends = periods.map((p) => dayPlus(shiftPeriod(p, span, 1), -1));
    const facts = valueFacts({ seed: `${ws.slug}/${m.id}/${m.seed ?? 0}`, ends, metric: m, people: ws.people ?? [] });
    const values = numbers.map((value, k) => ({ period: periods[k]!, value: facts[k]!.value ?? value }));
    const stamp = (day: string) => { const t = `${day}T09:00:00.000Z`; return t > ctx.now.toISOString() ? ctx.now.toISOString() : t; };
    const polarityLower = file1.polarity === "lower";
    const targets = (m.targets ?? []).map((t) => ({ period: pos(t.at), value: t.value })).sort((a, b) => (a.period < b.period ? -1 : 1));
    const projections = (m.projections ?? []).map((t) => ({ period: pos(t.at), value: t.value })).sort((a, b) => (a.period < b.period ? -1 : 1));
    const noted = facts.flatMap((f, k) => (f.note ? [{ period: periods[k]!, words: f.note }] : []));
    const sources = facts.flatMap((f, k) => (f.source ? [{ period: periods[k]!, source: f.source }] : []));
    timeline.set(m.id, { periods, ends });
    metrics.push({ id: m.id, name: file1.name, unit: file1.unit ?? "", format: file1.valueFormat ?? "number", period: file1.period, polarity: file1.polarity, aggregation: file1.aggregation, formula: derived ? m.formula! : null, values, sources, targets, projections, tags: m.tags ?? [], otherNames: m.otherNames ?? [], notes: noted, submitters: m.submitters ?? [], totalOf: m.totalOf ?? null });
    numbersOf.push({
      id: m.id,
      targets: targets.map((t) => ({ kind: "target", metric: m.id, period: t.period, ...(polarityLower ? { max: t.value } : { min: t.value }) })),
      projections: projections.map((t) => ({ kind: "projection", metric: m.id, period: t.period, value: t.value })),
      values: values.map((v, k) => {
        const f = facts[k]!;
        const by = nameOf(f.submittedBy);
        const entered = nameOf(f.enteredBy);
        recorded.push(f.recordedAt);
        return { kind: "value", metric: m.id, period: v.period, value: v.value, recordedAt: stamp(f.recordedAt), ...(f.source ? { source: f.source } : {}), ...(by ? { submittedBy: by } : {}), ...(entered ? { enteredBy: entered } : {}) } satisfies ValueRecord;
      }),
    });
    if (m.totalOf) pending.push({ id: m.id, parts: m.totalOf, first: pos(0) });
    // The Metric Owner: the file's, else its first Owner or Admin; none means the Workspace's Owner (the Runner's person) keeps it.
    const owner = metricOwner(ws, m);
    records.push({ kind: "metric", id: m.id, key: m.id, metric: file1, ...(m.otherNames?.length ? { otherNames: m.otherNames } : {}), ...(m.tags?.length ? { tags: m.tags } : {}), ...(owner ? { owner } : {}), ...(m.submitters?.length ? { submitters: m.submitters } : {}), ...(m.allowedMin !== undefined ? { allowedMin: m.allowedMin } : {}), ...(m.allowedMax !== undefined ? { allowedMax: m.allowedMax } : {}) } satisfies MetricRecord);
  });
  // A Total's record follows the Metrics (a Total takes its own targets), and its file is of the later format.
  for (const t of pending) records.push({ kind: "total", metric: t.id, targets: "own", open: false, parts: t.parts.map((metric) => ({ metric, first: t.first })) } satisfies TotalRecord);
  if (pending.length) header.format = WORKSPACE_EXPORT_TOTALS_FORMAT as typeof header.format;
  const ids = ws.metrics.map((m) => m.id);
  const dashboards: CompiledDashboard[] = [];
  (ws.dashboards ?? []).forEach((d, i) => {
    const made = d.widgets?.some(placedWidget)
      ? placedDashboard(`${at}.dashboards[${i}]`, i, { name: d.name, widgets: d.widgets }, ids)
      : dashboardRecord(i, { ...d, widgets: d.widgets?.map((w) => ({ metric: w.metric!, ...(w.view ? { view: w.view } : {}) })) }, catalog, ids);
    records.push(made.record);
    dashboards.push({ ...made.shown, owner: d.owner ?? null });
  });
  const decks: CompiledDeck[] = [];
  (ws.decks ?? []).forEach((d, i) => {
    const made = deckRecord(i, { ...d, widgets: ownWidgets(`${at}.decks[${i}]`, d.widgets) }, catalog, ids);
    records.push(made.record);
    decks.push(made.shown);
  });
  // Targets and Projections are listed by Metric label, then period, in rising order; each Metric's values follow its own.
  for (const n of [...numbersOf].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) records.push(...n.targets, ...n.projections, ...n.values);
  // Workflows, Stand-ins, Alerts and history (widening B): what they mean, with dates worked out. Nothing here sends anything.
  const firstAdmin = people.find((p) => p.role === "owner" || p.role === "admin")?.id;
  const workflows: CompiledWorkflow[] = (ws.workflows ?? []).map((w) => {
    const approvers = w.approvers ?? (firstAdmin ? [firstAdmin] : []);
    // A Workflow always ends with a Publish step (the core adds an unlocked one when the steps name none), so declared steps are read the same way.
    const withPublish = (list: CompiledStep[]): CompiledStep[] => (list.some((s) => s.type === "publish") ? list : [...list, { type: "publish", lock: false }]);
    const steps: CompiledStep[] = w.steps
      ? withPublish(w.steps.map((s): CompiledStep => (s.type === "check" ? { type: "check", changePct: s.changePct, outsideTarget: s.outsideTarget ?? false } : s.type === "approve" ? { type: "approve", approvers: s.approvers, values: s.values ?? "unusual" } : s.type === "publish" ? { type: "publish", lock: s.lock ?? false } : s)))
      : w.template === "reminders" ? [{ type: "remind", daysBefore: 2 }, { type: "escalate", to: "stand-in", daysAfter: 1 }, { type: "escalate", to: "owner", daysAfter: 2 }, { type: "publish", lock: false }]
      : w.template === "approval" ? [{ type: "approve", approvers, values: "every" }, { type: "publish", lock: false }]
      : [{ type: "remind", daysBefore: 2 }, { type: "escalate", to: "stand-in", daysAfter: 1 }, { type: "escalate", to: "owner", daysAfter: 2 }, { type: "check", changePct: 30, outsideTarget: true }, { type: "approve", approvers, values: "unusual" }, { type: "publish", lock: true }];
    const days = w.asking?.days;
    const asking: CompiledWorkflow["asking"] = !w.asking ? null : { hour: w.asking.hour ?? null, days: days === "every-day" ? { kind: "every_day" } : days === "weekdays" ? { kind: "weekdays" } : days === "monday" ? { kind: "chosen_weekdays", days: [1] } : days === "friday" ? { kind: "chosen_weekdays", days: [5] } : { kind: "month_day", day: "last" } };
    return { id: w.id, name: w.name, dueWorkingDays: w.dueWorkingDays ?? 3, steps, asking };
  });
  const metricWorkflows = ws.metrics.flatMap((m) => (m.workflow ? [{ metric: m.id, workflow: m.workflow }] : []));
  const absences = new Map<string, { starts: string; ends: string }>();
  const standIns: CompiledStandIn[] = (ws.standIns ?? []).map((s) => {
    const away = s.awayFromDay !== undefined && s.awayToDay !== undefined ? { starts: dayPlus(today, s.awayFromDay), ends: dayPlus(today, s.awayToDay) } : null;
    const had = absences.get(s.submitter);
    // Away belongs to the person, not the Metric: two different absences for one person cannot both be stored.
    if (away && had && (had.starts !== away.starts || had.ends !== away.ends)) throw new Error(`${at}.standIns: ${s.submitter} is away on two different days; Away is one window for a person.`);
    if (away) absences.set(s.submitter, away);
    return { metric: s.metric, submitter: s.submitter, standIn: s.standIn, away };
  });
  const alerts: CompiledAlert[] = (ws.alerts ?? []).map((a) => {
    const m = ws.metrics.find((x) => x.id === a.metric)!;
    const by = a.by ?? metricOwner(ws, m) ?? null;
    return { metric: a.metric, by, condition: a.kind === "missing_after_due" ? { kind: a.kind } : a.kind === "at_or_above" || a.kind === "below" ? { kind: a.kind, value: String(a.value) } : { kind: a.kind, share: String(a.share) }, delivery: a.delivery ?? "usual" };
  });
  // A moment of a day for history: nine in the morning, never later than now (the newest period has not ended yet).
  // A moment still in the future is held at the start of today (UTC), not at the clock: the same file must give the same history on
  // every run of the day, or verify would find a difference only because time passed.
  const capAt = `${ctx.now.toISOString().replace(/T.*$/, "")}T00:00:00.000Z`;
  let held = true;
  const at9 = (day: string, plusHours = 0) => { const t = new Date(Date.parse(`${day}T09:00:00.000Z`) + plusHours * 3_600_000).toISOString(); return held && t > capAt ? capAt : t; };
  const line = (metric: string, ago: number, what: string) => {
    const t = timeline.get(metric);
    const k = t ? t.periods.length - 1 - ago : -1;
    if (!t || k < 0) throw new Error(`${at}.history: ${what} is for “${metric}” ${ago} periods ago, which has no value (a Total or Derived Metric has none).`);
    return { period: t.periods[k]!, end: t.ends[k]! };
  };
  const h = ws.history ?? {};
  const historyNow = (): CompiledHistory => ({
    prompts: (h.prompts ?? []).map((p, i) => {
      const { period, end } = line(p.metric, p.periodsAgo, `Prompt ${i}`);
      const asked = dayPlus(end, p.askedDaysAfterEnd ?? 1);
      const answered = p.answeredAfterDays === undefined ? null : dayPlus(asked, p.answeredAfterDays);
      return { metric: p.metric, person: p.person, period, askedAt: at9(asked), answeredAt: answered ? at9(answered, 2) : null, source: answered ? p.source ?? "web_form" : null, reminders: (p.reminders ?? []).map((r) => ({ at: at9(dayPlus(asked, r.afterDays), 1), state: r.state ?? "sent" })) };
    }),
    approvals: (h.approvals ?? []).map((a, i) => {
      const { period, end } = line(a.metric, a.periodsAgo, `Approval ${i}`);
      const asked = dayPlus(end, a.askedDaysAfterEnd ?? 1);
      return { metric: a.metric, period, approver: a.approver, outcome: a.outcome, askedAt: at9(asked), decidedAt: a.outcome === "waiting" ? null : at9(dayPlus(asked, a.decidedAfterDays ?? 1), 3), comment: a.comment ?? null };
    }),
    threads: (h.threads ?? []).map((t, i) => {
      const { period, end } = line(t.metric, t.periodsAgo, `thread ${i}`);
      const made = dayPlus(end, t.daysAfterEnd ?? 2);
      return { metric: t.metric, period, kind: t.kind ?? "question", by: t.by, to: t.to, text: t.text, madeAt: at9(made), dueOn: t.dueInDays === undefined ? null : dayPlus(made, t.dueInDays), replies: (t.replies ?? []).map((r) => ({ by: r.by, text: r.text, at: at9(dayPlus(made, r.afterDays ?? 1), 2) })), done: t.done ?? false };
    }),
  });
  const history = historyNow();
  held = false;
  const stable = { history: historyNow(), recorded };
  return {
    slug: ws.slug, calculated, header, records, metrics, people, groups, dashboards, decks, packs: (ws.packs ?? []).map((p) => p.pack), feeds: (ws.feeds ?? []).map((f) => ({ name: f.name, metrics: [...f.metrics] })), shares: resolveShares(ws), theme, totals: pending.map((t) => t.id), yearStart, timeZone: ws.timeZone ?? "UTC", today,
    workflows, metricWorkflows, standIns, alerts, history, stable,
    profile: { industry: ws.industry ?? null, country: ws.country ?? null, currency: ws.currency ?? null, numberStyle: ws.numberStyle ?? null },
  };
}
