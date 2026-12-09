// Compiling a Showcase File (GLOSSARY: Showcase, Showcase File) into the records of a Workspace Export, so the one import
// builds it (spec 0098: one build path). Pure: no database, no clock (the caller says what today is), nothing random (the
// numbers come from the seeded generator). The same file on the same day gives the same records.
import { generate, metricOwner, valueFacts, resolveShares, type ExpandedShowcase, type ResolvedShare, type ShowcaseMetric, type ShowcaseTheme, type ShowcaseWorkspace } from "@ziffr/showcase";
import type { DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import type { MetricFile } from "@ziffr/pack/metric-file";
import { WORKSPACE_EXPORT_TOTALS_FORMAT, type DashboardRecord, type GroupRecord, type HeaderRecord, type MetricRecord, type PersonRecord, type ProjectionRecord, type TargetRecord, type TotalRecord, type ValueRecord, type WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { fontSet } from "./font-sets";
import { bundledPacks } from "./included-packs";
import { periodStart, shiftPeriod } from "./periods";
import { STANDARD_THEMES } from "./standard-themes";
import type { ThemeSlides, ThemeTokens } from "./types";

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
/** One dashboard as built: its name and, for each widget, the ids of its Metrics. */
export type CompiledDashboard = { name: string; widgets: { view: string; metrics: string[] }[] };
/** A made-up person as built. */
export type CompiledPerson = { id: string; name: string; email: string; role: "owner" | "admin" | "member" | "guest" };
/** A Theme as built: what is stored, and the logo's data URL. */
export type CompiledTheme = { name: string; tokens: ThemeTokens; slides: ThemeSlides; fontSet: string | null };

/** One Workspace of a file, compiled. */
export type CompiledWorkspace = {
  slug: string;
  header: HeaderRecord;
  records: WorkspaceExportRecord[];
  metrics: CompiledMetric[];
  people: CompiledPerson[];
  groups: { name: string; members: string[] }[];
  dashboards: CompiledDashboard[];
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
export function compileWorkspace(file: ExpandedShowcase, ws: ShowcaseWorkspace, ctx: CompileContext): CompiledWorkspace {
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
  const dayPlus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * dayMs).toISOString().slice(0, 10);
  // A person of the file is named by their name in a value's record (an imported value keeps only a name); anyone else by the words given.
  const nameOf = (id: string | undefined) => (id === undefined ? undefined : people.find((p) => p.id === id)?.name ?? id);
  const pending: { id: string; parts: string[]; first: string }[] = [];
  const numbersOf: { id: string; targets: TargetRecord[]; projections: ProjectionRecord[]; values: ValueRecord[] }[] = [];
  const metrics: CompiledMetric[] = [];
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
    const numbers = derived || isTotal ? [] : m.values ?? generate({ shape: m.shape ?? "steady-growth", level: m.level, from: m.from, to: m.to, periods: n, seed: `${ws.slug}/${m.id}/${m.seed ?? 0}` });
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
    metrics.push({ id: m.id, name: file1.name, unit: file1.unit ?? "", format: file1.valueFormat ?? "number", period: file1.period, polarity: file1.polarity, aggregation: file1.aggregation, formula: derived ? m.formula! : null, values, sources, targets, projections, tags: m.tags ?? [], otherNames: m.otherNames ?? [], notes: noted, submitters: m.submitters ?? [], totalOf: m.totalOf ?? null });
    numbersOf.push({
      id: m.id,
      targets: targets.map((t) => ({ kind: "target", metric: m.id, period: t.period, ...(polarityLower ? { max: t.value } : { min: t.value }) })),
      projections: projections.map((t) => ({ kind: "projection", metric: m.id, period: t.period, value: t.value })),
      values: values.map((v, k) => {
        const f = facts[k]!;
        const by = nameOf(f.submittedBy);
        const entered = nameOf(f.enteredBy);
        return { kind: "value", metric: m.id, period: v.period, value: v.value, recordedAt: stamp(f.recordedAt), ...(f.source ? { source: f.source } : {}), ...(by ? { submittedBy: by } : {}), ...(entered ? { enteredBy: entered } : {}) } satisfies ValueRecord;
      }),
    });
    if (m.totalOf) pending.push({ id: m.id, parts: m.totalOf, first: pos(0) });
    // The Metric Owner: the file's, else its first Owner or Admin; none means the Workspace's Owner (the Runner's person) keeps it.
    const owner = metricOwner(ws, m);
    records.push({ kind: "metric", id: m.id, key: m.id, metric: file1, ...(m.otherNames?.length ? { otherNames: m.otherNames } : {}), ...(m.tags?.length ? { tags: m.tags } : {}), ...(owner ? { owner } : {}), ...(m.submitters?.length ? { submitters: m.submitters } : {}) } satisfies MetricRecord);
  });
  // A Total's record follows the Metrics (a Total takes its own targets), and its file is of the later format.
  for (const t of pending) records.push({ kind: "total", metric: t.id, targets: "own", open: false, parts: t.parts.map((metric) => ({ metric, first: t.first })) } satisfies TotalRecord);
  if (pending.length) header.format = WORKSPACE_EXPORT_TOTALS_FORMAT as typeof header.format;
  const ids = ws.metrics.map((m) => m.id);
  const dashboards: CompiledDashboard[] = [];
  (ws.dashboards ?? []).forEach((d, i) => {
    const made = dashboardRecord(i, d, catalog, ids);
    records.push(made.record);
    dashboards.push(made.shown);
  });
  // Targets and Projections are listed by Metric label, then period, in rising order; each Metric's values follow its own.
  for (const n of [...numbersOf].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) records.push(...n.targets, ...n.projections, ...n.values);
  return {
    slug: ws.slug, header, records, metrics, people, groups, dashboards, shares: resolveShares(ws), theme, totals: pending.map((t) => t.id), yearStart, timeZone: ws.timeZone ?? "UTC", today,
    profile: { industry: ws.industry ?? null, country: ws.country ?? null, currency: ws.currency ?? null, numberStyle: ws.numberStyle ?? null },
  };
}
