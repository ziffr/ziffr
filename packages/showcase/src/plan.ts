// The structured plan of a Showcase File and its plain-words difference (GLOSSARY: Showcase File; spec 0102 decisions 17,
// 18 and ticket 3): `explain --json` prints the plan, `showcase diff` compares two. A plan holds what the Runner would
// build, by name: no seed, brief, note, comment or tour text, so it is as safe to store as the file's own handover. A
// Version stores it, and the difference between two Versions needs no bundle (spec 0102 decision 18). Pure.
import { hashSeed } from "./generate.js";
import { widgetMetricNames, type ExpandedShowcase, type ShowcaseWorkspace } from "./format.js";
import { resolveShares } from "./owners.js";

/** The most bytes a plan may have when printed. A larger one is reduced to counts, never cut in the middle. */
export const PLAN_BYTES = 64 * 1024;
/** The plan's format name, so a stored plan can be told from a later one. */
export const PLAN_FORMAT = "ziffr.showcase.plan/1";

/** One Metric as the plan names it. `numbers` is a digest of everything that decides its made-up numbers. */
export type PlanMetric = { id: string; name?: string; key?: string; pack?: string; unit?: string; period?: string; polarity?: string; aggregation?: string; formula?: string; shape?: string; source?: string; owner?: string; numbers: string };
/** One Dashboard or Deck: its template, or its widgets by Metric name. */
export type PlanView = { name: string; template?: string; widgets?: string };
/** One Workspace as the plan names it; the lists are left out (and the counts kept) in a reduced plan. */
export type PlanWorkspace = {
  slug: string; name: string; theme?: string; industry?: string; country?: string; currency?: string; numberStyle?: string; timeZone?: string; yearStart?: number; acceptsOffers: boolean;
  counts: { people: number; groups: number; metrics: number; dashboards: number; decks: number; offers: number; shares: number; connectors: number; packs: number; feeds: number; workflows: number; standIns: number; alerts: number; history: number };
  people?: { id: string; name: string; role: string }[];
  groups?: { name: string; members: string }[];
  metrics?: PlanMetric[];
  dashboards?: PlanView[];
  decks?: PlanView[];
  offers?: { metrics: string; to: string }[];
  connectors?: string[];
  packs?: string[];
  feeds?: { name: string; metrics: string }[];
  workflows?: { id: string; name: string; steps: string }[];
};
/** One Theme as the plan names it. */
export type PlanTheme = { name: string; base?: string; colors?: Record<string, string>; fonts?: string; logo: boolean };
/** What a file builds, as data. */
export type ShowcasePlan = {
  format: typeof PLAN_FORMAT; detail: "full" | "counts";
  meta?: { name?: string; version?: string; label?: string };
  organisation: string; themes: PlanTheme[]; workspaces: PlanWorkspace[];
};

/** A 64-bit digest, as 16 hex digits, of a value written in a fixed order. */
function digest(value: unknown): string {
  const text = JSON.stringify(value) ?? "";
  return [hashSeed(text), hashSeed(`~${text.length}~${text}`)].map((n) => n.toString(16).padStart(8, "0")).join("");
}

const list = <T>(xs: readonly T[] | undefined): readonly T[] => xs ?? [];

function planWorkspace(w: ShowcaseWorkspace, full: boolean): PlanWorkspace {
  const counts = {
    people: list(w.people).length, groups: list(w.groups).length, metrics: w.metrics.length, dashboards: list(w.dashboards).length, decks: list(w.decks).length,
    offers: list(w.offers).reduce((n, o) => n + o.metrics.length * o.to.length, 0), shares: resolveShares(w).length, connectors: list(w.connectors).length, packs: list(w.packs).length,
    feeds: list(w.feeds).length, workflows: list(w.workflows).length, standIns: list(w.standIns).length, alerts: list(w.alerts).length,
    history: list(w.history?.prompts).length + list(w.history?.approvals).length + list(w.history?.threads).length,
  };
  const base: PlanWorkspace = { slug: w.slug, name: w.name, theme: w.theme, industry: w.industry, country: w.country, currency: w.currency, numberStyle: w.numberStyle, timeZone: w.timeZone, yearStart: w.yearStart, acceptsOffers: w.acceptsOffers === true, counts };
  if (!full) return base;
  const view = (d: { name: string; template?: string | undefined; widgets?: { metric?: string | undefined; metrics?: string[] | undefined; view?: string | undefined }[] | undefined }): PlanView => ({
    name: d.name, template: d.template, widgets: d.widgets ? digest(d.widgets.map((x) => [widgetMetricNames(x), x.view])) : undefined,
  });
  return {
    ...base,
    people: list(w.people).map((p) => ({ id: p.id, name: p.name, role: p.role })),
    groups: list(w.groups).map((g) => ({ name: g.name, members: digest(g.members) })),
    metrics: w.metrics.map((m) => ({
      id: m.id, name: m.name, key: m.key, pack: m.pack, unit: m.unit, period: m.period, polarity: m.polarity, aggregation: m.aggregation, formula: m.formula, shape: m.shape, source: m.source, owner: m.owner,
      // Everything that decides the made-up numbers, hashed: the seed itself is never printed (a handover never shows it either).
      numbers: digest([m.shape, m.level, m.from, m.to, m.periods, m.seed, m.values, m.points, m.targets, m.projections, m.late, m.totalOf]),
    })),
    dashboards: list(w.dashboards).map(view),
    decks: list(w.decks).map(view),
    offers: list(w.offers).map((o) => ({ metrics: [...o.metrics].sort().join(","), to: [...o.to].sort().join(",") })),
    connectors: list(w.connectors).map((c) => c.kind),
    packs: list(w.packs).map((p) => p.pack),
    feeds: list(w.feeds).map((f) => ({ name: f.name, metrics: [...f.metrics].sort().join(",") })),
    workflows: list(w.workflows).map((x) => ({ id: x.id, name: x.name, steps: digest([x.template, x.steps, x.approvers, x.dueWorkingDays]) })),
  };
}

/** What the file builds, as data. Reduced to counts when the full plan would pass `PLAN_BYTES`. */
export function plan(file: ExpandedShowcase): ShowcasePlan {
  const build = (full: boolean): ShowcasePlan => ({
    format: PLAN_FORMAT, detail: full ? "full" : "counts",
    meta: file.meta && (file.meta.name ?? file.meta.version ?? file.meta.label) !== undefined ? { name: file.meta.name, version: file.meta.version, label: file.meta.label } : undefined,
    organisation: file.organisation.name,
    themes: list(file.themes).map((t) => ({ name: t.name, base: t.base, colors: t.colors as Record<string, string> | undefined, fonts: t.fontSet ?? (t.fonts ? `${t.fonts.heading}/${t.fonts.body}/${t.fonts.figures}` : undefined), logo: t.logo !== undefined })),
    workspaces: file.workspaces.map((w) => planWorkspace(w, full)),
  });
  const full = build(true);
  return planText(full).length <= PLAN_BYTES ? full : build(false);
}

/** The plan printed as JSON, undefined fields left out. */
export function planText(p: ShowcasePlan): string {
  return JSON.stringify(p, null, 2);
}

const q = (s: string) => `“${s}”`;
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const MORE = 40;

/** The ids present in one list and not the other, by key. */
function sets<T>(a: readonly T[], b: readonly T[], key: (x: T) => string) {
  const ka = new Map(a.map((x) => [key(x), x])), kb = new Map(b.map((x) => [key(x), x]));
  return { added: [...kb].filter(([k]) => !ka.has(k)).map(([, x]) => x), removed: [...ka].filter(([k]) => !kb.has(k)).map(([, x]) => x), both: [...ka].filter(([k]) => kb.has(k)).map(([k, x]) => [x, kb.get(k)!] as const) };
}

/** What changed in the fields of one thing, as `field changed from A to B` phrases; fields that only hold a digest say `changed`. */
function fieldChanges(a: object, b: object, fields: Record<string, string>, digests: string[] = []): string[] {
  const out: string[] = [];
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  for (const [f, label] of Object.entries(fields)) {
    if (JSON.stringify(x[f]) === JSON.stringify(y[f])) continue;
    out.push(digests.includes(f) ? `${label} changed` : `${label} changed from ${x[f] === undefined ? "the default" : String(x[f])} to ${y[f] === undefined ? "the default" : String(y[f])}`);
  }
  return out;
}

const SHAPE_WORDS = (s: unknown) => (s === undefined ? "the default shape" : `a ${String(s)} shape`);

function diffMetrics(ws: string, a: PlanMetric[], b: PlanMetric[]): string[] {
  const s = sets(a, b, (m) => m.id);
  const out: string[] = [];
  const name = (m: PlanMetric) => q(m.name ?? m.key ?? m.id);
  if (s.added.length) out.push(`${n(s.added.length, "Metric")} added to Workspace ${q(ws)}: ${s.added.slice(0, 5).map(name).join(", ")}${s.added.length > 5 ? ", ..." : ""}.`);
  if (s.removed.length) out.push(`${n(s.removed.length, "Metric")} removed from Workspace ${q(ws)}: ${s.removed.slice(0, 5).map(name).join(", ")}${s.removed.length > 5 ? ", ..." : ""}.`);
  for (const [x, y] of s.both) {
    const parts: string[] = [];
    if (x.shape !== y.shape) parts.push(`changed from ${SHAPE_WORDS(x.shape)} to ${SHAPE_WORDS(y.shape)}`);
    parts.push(...fieldChanges(x, y, { name: "its name", key: "its Catalog key", pack: "its Pack", unit: "its unit", period: "its period", polarity: "its polarity", aggregation: "its aggregation", formula: "its formula", source: "its source", owner: "its owner" }));
    if (x.numbers !== y.numbers && x.shape === y.shape) parts.push("its made-up numbers changed");
    if (parts.length) out.push(`Metric ${name(y)} in Workspace ${q(ws)}: ${parts.join("; ")}.`);
  }
  return out;
}

function diffViews(ws: string, label: "Dashboard" | "Deck", a: PlanView[], b: PlanView[]): string[] {
  const s = sets(a, b, (v) => v.name);
  const out: string[] = [];
  for (const v of s.added) out.push(`${label} ${q(v.name)} added to Workspace ${q(ws)}.`);
  for (const v of s.removed) out.push(`${label} ${q(v.name)} removed from Workspace ${q(ws)}.`);
  for (const [x, y] of s.both) {
    const parts = fieldChanges(x, y, { template: "its template" }, []).concat(x.widgets !== y.widgets ? ["its widgets changed"] : []);
    if (parts.length) out.push(`${label} ${q(y.name)} in Workspace ${q(ws)}: ${parts.join("; ")}.`);
  }
  return out;
}

function diffWorkspace(x: PlanWorkspace, y: PlanWorkspace): string[] {
  const ws = y.name;
  const out: string[] = [];
  const own = fieldChanges(x, y, { name: "its name", theme: "the Theme", industry: "the industry", country: "the country", currency: "the currency", numberStyle: "the number style", timeZone: "the time zone", yearStart: "the first month of the year" });
  if (own.length) out.push(`Workspace ${q(x.name)}: ${own.join("; ")}.`);
  if (x.acceptsOffers !== y.acceptsOffers) out.push(`Workspace ${q(ws)} ${y.acceptsOffers ? "now accepts" : "no longer accepts"} Offers.`);
  if (x.people && y.people) {
    const s = sets(x.people, y.people, (p) => p.id);
    if (s.added.length) out.push(`${n(s.added.length, "person", "people")} added to Workspace ${q(ws)}: ${s.added.slice(0, 5).map((p) => p.name).join(", ")}${s.added.length > 5 ? ", ..." : ""}.`);
    if (s.removed.length) out.push(`${n(s.removed.length, "person", "people")} removed from Workspace ${q(ws)}: ${s.removed.slice(0, 5).map((p) => p.name).join(", ")}${s.removed.length > 5 ? ", ..." : ""}.`);
    for (const [p, r] of s.both) {
      if (p.role !== r.role) out.push(`${r.name} in Workspace ${q(ws)} changed from ${p.role} to ${r.role}.`);
      else if (p.name !== r.name) out.push(`A person of Workspace ${q(ws)} was renamed from ${p.name} to ${r.name}.`);
    }
  } else if (x.counts.people !== y.counts.people) out.push(`Workspace ${q(ws)} has ${n(y.counts.people, "person", "people")} instead of ${x.counts.people}.`);
  if (x.metrics && y.metrics) out.push(...diffMetrics(ws, x.metrics, y.metrics));
  else if (x.counts.metrics !== y.counts.metrics) out.push(`Workspace ${q(ws)} has ${n(y.counts.metrics, "Metric")} instead of ${x.counts.metrics}.`);
  if (x.dashboards && y.dashboards) out.push(...diffViews(ws, "Dashboard", x.dashboards, y.dashboards));
  else if (x.counts.dashboards !== y.counts.dashboards) out.push(`Workspace ${q(ws)} has ${n(y.counts.dashboards, "Dashboard")} instead of ${x.counts.dashboards}.`);
  if (x.decks && y.decks) out.push(...diffViews(ws, "Deck", x.decks, y.decks));
  else if (x.counts.decks !== y.counts.decks) out.push(`Workspace ${q(ws)} has ${n(y.counts.decks, "Deck")} instead of ${x.counts.decks}.`);
  if (x.offers && y.offers) {
    const s = sets(x.offers, y.offers, (o) => `${o.metrics}>${o.to}`);
    for (const o of s.added) out.push(`Workspace ${q(ws)} now offers ${o.metrics.replace(/,/g, ", ")} to ${o.to.replace(/,/g, ", ")}.`);
    for (const o of s.removed) out.push(`Workspace ${q(ws)} no longer offers ${o.metrics.replace(/,/g, ", ")} to ${o.to.replace(/,/g, ", ")}.`);
  } else if (x.counts.offers !== y.counts.offers) out.push(`Workspace ${q(ws)} makes ${n(y.counts.offers, "Offer")} instead of ${x.counts.offers}.`);
  if (x.counts.shares !== y.counts.shares) out.push(`Workspace ${q(ws)} has ${n(y.counts.shares, "Share")} instead of ${x.counts.shares}.`);
  for (const [key, one] of [["groups", "Group"], ["connectors", "Connector"], ["packs", "Pack"], ["feeds", "Feed"], ["workflows", "Workflow"], ["standIns", "Stand-in"], ["alerts", "Alert"], ["history", "record of history"]] as const) {
    const [p, r] = [x.counts[key], y.counts[key]];
    if (p !== r) out.push(`Workspace ${q(ws)} has ${n(r, one)} instead of ${p}.`);
  }
  if (x.workflows && y.workflows) for (const [p, r] of sets(x.workflows, y.workflows, (w) => w.id).both) if (p.steps !== r.steps || p.name !== r.name) out.push(`Workflow ${q(r.name)} in Workspace ${q(ws)} changed.`);
  if (x.groups && y.groups) for (const [p, r] of sets(x.groups, y.groups, (g) => g.name).both) if (p.members !== r.members) out.push(`The members of Group ${q(r.name)} in Workspace ${q(ws)} changed.`);
  if (x.feeds && y.feeds) for (const [p, r] of sets(x.feeds, y.feeds, (f) => f.name).both) if (p.metrics !== r.metrics) out.push(`The Metrics of Feed ${q(r.name)} in Workspace ${q(ws)} changed.`);
  return out;
}

function diffThemes(a: PlanTheme[], b: PlanTheme[]): string[] {
  const s = sets(a, b, (t) => t.name);
  const out: string[] = [];
  for (const t of s.added) out.push(`Theme ${q(t.name)} added.`);
  for (const t of s.removed) out.push(`Theme ${q(t.name)} removed.`);
  for (const [x, y] of s.both) {
    if (x.base !== y.base) out.push(`Theme ${q(x.name)} now starts from ${y.base ?? "the default"} instead of ${x.base ?? "the default"}.`);
    for (const c of new Set([...Object.keys(x.colors ?? {}), ...Object.keys(y.colors ?? {})])) {
      const [p, r] = [x.colors?.[c], y.colors?.[c]];
      if (p !== r) out.push(`The ${c} colour of Theme ${q(x.name)} changed from ${p ?? "the default"} to ${r ?? "the default"}.`);
    }
    if (x.fonts !== y.fonts) out.push(`The fonts of Theme ${q(x.name)} changed.`);
    if (x.logo !== y.logo) out.push(`The logo of Theme ${q(x.name)} ${y.logo ? "was added" : "was removed"}.`);
  }
  return out;
}

/** What two plans build differently, in plain sentences; the first says "No difference" when they build the same. */
export function diffPlans(a: ShowcasePlan, b: ShowcasePlan): string[] {
  const out: string[] = [];
  if (a.organisation !== b.organisation) out.push(`The Organisation was renamed from ${q(a.organisation)} to ${q(b.organisation)}.`);
  const s = sets(a.workspaces, b.workspaces, (w) => w.slug);
  for (const w of s.added) out.push(`Workspace ${q(w.name)} added.`);
  for (const w of s.removed) out.push(`Workspace ${q(w.name)} removed.`);
  for (const [x, y] of s.both) out.push(...diffWorkspace(x, y));
  out.push(...diffThemes(a.themes, b.themes));
  const built = out.length;
  const m = fieldChanges(a.meta ?? {}, b.meta ?? {}, { name: "the file's name", version: "the file's version", label: "the file's label" });
  if (built === 0 && m.length === 0) return ["No difference: the two files build the same."];
  if (built === 0) return [`Only the file's own details changed (${m.join("; ")}); nothing it builds is different.`];
  if (m.length) out.push(`The file's own details changed too (${m.join("; ")}).`);
  return out.length > MORE ? [...out.slice(0, MORE), `and ${out.length - MORE} more changes.`] : out;
}
