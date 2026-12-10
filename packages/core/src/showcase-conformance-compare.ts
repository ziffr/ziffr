// Comparing what a browser shows with what a Showcase File says (GLOSSARY: Showcase, Showcase File, Theme, Offer; spec 0098 ticket 13).
// Pure: no database, no browser, no clock. `showcase-conformance.ts` works out what each made-up person should see from the file; the
// script scripts/showcase-conformance.mjs signs each of them in with a real one-time link, reads the screens with Playwright, and
// gives both here. This counts every item it compares and names every difference with where it is, what the file says and what the
// browser showed. Nothing is skipped silently: a screen that could not be read is a difference, not a pass.

import { Tally } from "./showcase-verify-compare";

/** One value of a Metric: its period (first day, `YYYY-MM-DD`) and number. */
export type WantedValue = { period: string; value: number };
/** The look a Workspace's frame wears: what the app derives from the Theme of the file. */
export type ShowcaseLook = {
  /** The CSS custom properties of the frame (colours already made readable), by name. */
  vars: Record<string, string>;
  /** The font families the frame loads. */
  fonts: string[];
  /** The address the frame loads the logo from, and the SHA-256 (hex) and type of the logo's bytes; null without a logo. */
  logoAddress: string | null;
  logoSha256: string | null;
  logoType: string | null;
  tokens: Record<string, unknown>;
};
/** One Metric as the file implies it. `offeredBy` names the Workspace it comes from when it is an Offered Metric, else null. */
export type WantedMetric = {
  name: string; unit: string; format: string; decimals: number | null; unitPosition: string | null; period: string; polarity: string; aggregation: string;
  values: WantedValue[]; sources: Record<string, string>; targets: Record<string, number>; offeredBy: string | null;
  /** A Derived Metric: the app works its numbers out from a formula, so the file holds no values for it and the download no rows. */
  derived?: boolean;
  /** A Total of Metrics that add up (aggregation sum): the app shows the add-up of its parts' newest values, though the file holds none of its own. Null: not worked out here, so not compared. */
  totalLatest?: number | null;
};
/** One made-up person, and what the file lets them see. */
export type WantedPerson = { id: string; name: string; email: string; role: string; metrics: WantedMetric[]; offered: WantedMetric[]; dashboards: string[] };
/** One Workspace of the file, with its people and the look. `numberStyle` is how its numbers are written. */
export type WantedWorkspace = {
  slug: string; id: string; name: string; people: WantedPerson[]; metrics: WantedMetric[];
  /** Own widgets by Metric name; `offered` are the widgets that draw Metrics of other Workspaces (spec 0100), each Metric as its source has it. */
  dashboards: { name: string; widgets: { view: string; metrics: string[] }[]; offered?: { view: string; metrics: WantedMetric[] }[] }[];
  groups: { name: string; members: string[] }[];
  look: ShowcaseLook;
  numberStyle?: string;
  /** People the file did not make but the People tab shows: the Owner who ran the Runner. */
  extraPeople?: { name: string; role: string }[];
};

/** One Metric as a browser showed it: the list row and the downloaded values. */
export type FoundMetric = {
  name: string; slug: string;
  /** The text of the "Latest" cell and of the "Target" cell, as on screen. */
  latest: string | null; target: string | null;
  /** From the values download; null when it could not be read. */
  unit: string | null; period: string | null;
  values: { period: string; value: number; source: string }[] | null;
};
/** What one person's browser showed in one Workspace. A field is null when its screen could not be read (a difference). */
export type FoundVisit = {
  workspace: string; person: string;
  metrics: FoundMetric[] | null;
  /** Offered Metrics a person may take in: name and the Workspace it is from. */
  offered: { name: string; from: string }[] | null;
  dashboards: { name: string; metrics: string[] }[] | null;
  /** The People tab: name and role label; the Groups tab: names. Null for a person who may not see them. */
  people: { name: string; role: string }[] | null;
  groups: string[] | null;
  look: { vars: Record<string, string>; fonts: string[]; logoSrc: string | null; logoSha256: string | null } | null;
  /** Whether the page scrolled sideways at 390 wide, in light and dark. */
  sidewaysScroll: { light: boolean; dark: boolean } | null;
};

/** One thing that differs. */
export type Difference = { path: string; expected: string; found: string };
/** The outcome: how many items were compared in each area and every difference. */
export type ConformanceReport = { showcase: string; ok: boolean; compared: Record<string, number>; total: number; differences: Difference[] };

/** The words of one Workspace role as the People tab shows them; injected so this file stays free of the app. */
export type Words = { role: (role: string) => string; format: (m: WantedMetric, value: number) => string };

const show = (v: unknown): string => {
  const t = v === undefined ? "nothing" : JSON.stringify(v) ?? String(v);
  return t.length > 160 ? `${t.slice(0, 157)}...` : t;
};
const squash = (s: string): string => s.replace(/\s+/g, " ").trim();
const day = (p: string): string => (/^\d{4}-\d{2}$/.test(p) ? `${p}-01` : p.slice(0, 10));

/** The verify Tally, with the sets of names and the unreadable screen the browser comparison needs. */
class BrowserTally extends Tally {
  /** Two sets of names: every missing and every extra name is its own difference. */
  names(area: string, path: string, expected: readonly string[], found: readonly string[]): void {
    const have = new Set(found), want = new Set(expected);
    for (const n of expected) this.one(area, `${path}: ${n}`, "there", have.has(n) ? "there" : "not there");
    for (const n of found) if (!want.has(n)) { this.compared[area] = (this.compared[area] ?? 0) + 1; this.differences.push({ path: `${path}: ${n}`, expected: "not there", found: "there" }); }
  }
  unreadable(area: string, path: string): void {
    this.compared[area] = (this.compared[area] ?? 0) + 1;
    this.differences.push({ path, expected: "a screen that can be read", found: "it could not be read" });
  }
}

/** The Metric a found row stands for, matched by name (names are unique in a Workspace). */
function compareMetric(t: BrowserTally, path: string, want: WantedMetric, got: FoundMetric, words: Words): void {
  const last = want.values.at(-1);
  // A Derived Metric's latest value is computed by the app, not stored: there is no stored number to compare it with.
  if (want.totalLatest !== undefined) {
    if (want.totalLatest !== null) t.one("latest value", `${path} latest`, words.format(want, want.totalLatest), got.latest === null ? "nothing" : squash(got.latest));
  } else if (!want.derived) t.one("latest value", `${path} latest`, last ? words.format(want, last.value) : "–", got.latest === null ? "nothing" : squash(got.latest));
  if (got.unit !== null) t.one("unit", `${path} unit`, want.unit, got.unit);
  if (got.period !== null) t.one("period", `${path} period`, want.period, got.period);
  // The target: only where the file gives one for the latest period, as "≥" (higher is better) or "≤" (lower is better); a target the
  // Metric Catalog sets, or one that does not reach the latest period are not compared (the app picks the one in effect).
  if (last && want.targets[last.period] !== undefined) {
    const mark = want.polarity === "lower" ? "≤" : "≥";
    t.one("target", `${path} target`, `${mark} ${words.format(want, want.targets[last.period]!)}`, got.target === null ? "nothing" : squash(got.target));
  }
  if (got.values === null) { t.unreadable("values", `${path} values`); return; }
  const byPeriod = new Map(got.values.map((v) => [day(v.period), v]));
  t.one("values", `${path} number of values`, want.values.length, got.values.length);
  for (const v of want.values) {
    const f = byPeriod.get(day(v.period));
    // Written with up to two decimals in the download: the same number must come back within half a cent.
    const ok = f !== undefined && Math.abs(f.value - v.value) <= 0.005 + Math.abs(v.value) * 1e-9;
    t.compared.values = (t.compared.values ?? 0) + 1;
    if (!ok) t.differences.push({ path: `${path} value ${day(v.period)}`, expected: show(v.value), found: f === undefined ? "nothing" : show(f.value) });
    const channel = want.sources[v.period] ?? want.sources[day(v.period)];
    if (channel !== undefined) t.one("channels", `${path} channel ${day(v.period)}`, channel, f?.source ?? "nothing");
  }
}

/** What the app writes as a Metric's newest value; null where it works the number out itself and the file holds none to compare. */
function latestWords(want: WantedMetric, words: Words): string | null {
  if (want.totalLatest !== undefined) return want.totalLatest === null ? null : words.format(want, want.totalLatest);
  if (want.derived) return null;
  const last = want.values.at(-1);
  return last ? words.format(want, last.value) : "No values yet";
}

/** The views that draw one named series for each Offered Metric (a legend or a list). */
const SERIES_VIEWS = new Set(["line", "bars", "number", "gauge", "table", "pareto"]);

/** The title the app gives a widget of several Offered Metrics: see `offeredTitle` in offered-labels.ts. */
function offeredTitleWanted(ms: readonly WantedMetric[]): string {
  const names = new Set(ms.map((m) => m.name));
  return names.size === 1 ? `${ms[0]!.name}, from ${new Set(ms.map((m) => m.offeredBy)).size} Workspaces` : `${ms.length} Metrics`;
}

/** The offered tiles of one dashboard page (spec 0100 ticket 11). `lines` is the page's text, one entry per line. Someone who may take in
 * Offered Metrics sees, for a widget of one Metric, its name, its newest value as the app writes it and "Offered by <source>"; for a widget
 * of several the footer naming every source. A Guest without the Beyond-members switch sees "Not available" and NOTHING of the number, the
 * name or the source. A dashboard with no offered widget shows no "Offered by" line at all. */
function compareOfferedTiles(t: BrowserTally, at: string, d: WantedWorkspace["dashboards"][number], lines: readonly string[], guest: boolean, words: Words): void {
  const path = `${at} dashboard ${d.name}`;
  const offeredLines = lines.filter((l) => /^Offered by /.test(l));
  const widgets = d.offered ?? [];
  if (!widgets.length) { t.one("offered tiles", `${path}: no offered tile`, 0, offeredLines.length); return; }
  if (guest) {
    // One "Not available" for each widget; a bare short number is not looked for below, since an own tile may show the same digits.
    t.one("offered tiles", `${path}: a Guest sees "Not available" in each offered widget`, widgets.length, lines.filter((l) => l === "Not available").length);
    t.one("offered tiles", `${path}: a Guest sees no source`, 0, offeredLines.length);
    for (const w of widgets) for (const m of w.metrics) {
      t.one("offered tiles", `${path}: a Guest sees no name of ${m.name}`, "not there", lines.includes(m.name) ? "there" : "not there");
      const latest = latestWords(m, words);
      if (latest !== null && latest !== "No values yet" && latest.length >= 4) t.one("offered tiles", `${path}: a Guest sees no number of ${m.name}`, "not there", lines.includes(latest) ? "there" : "not there");      t.one("offered tiles", `${path}: a Guest sees no company ${m.offeredBy}`, "not there", lines.includes(String(m.offeredBy)) ? "there" : "not there");
    }
    // The title and legend of a widget of several carry names too: a Guest's card has neither.
    for (const w of widgets) if (w.metrics.length > 1) t.one("offered tiles", `${path}: a Guest sees no title ${offeredTitleWanted(w.metrics)}`, "not there", lines.includes(offeredTitleWanted(w.metrics)) ? "there" : "not there");
    return;
  }
  for (const w of widgets) {
    if (w.metrics.length === 1) {
      const m = w.metrics[0]!, latest = latestWords(m, words);
      t.one("offered tiles", `${path}: ${m.name} name`, "there", lines.includes(m.name) ? "there" : "not there");
      // Only the number and gauge views write the newest value as text; a bar or line chart shows axes, so those are held to the name and source.
      if (latest !== null && (w.view === "number" || w.view === "gauge")) t.one("offered tiles", `${path}: ${m.name} newest value`, latest, lines.includes(latest) ? latest : "not there");
      t.one("offered tiles", `${path}: ${m.name} source`, "there", offeredLines.some((l) => l.startsWith(`Offered by ${m.offeredBy}`)) ? "there" : "not there");
    } else {
      for (const from of new Set(w.metrics.map((m) => m.offeredBy))) t.one("offered tiles", `${path}: ${w.metrics.map((m) => m.name).join(" + ")} source ${from}`, "there", offeredLines.some((l) => l.includes(String(from))) ? "there" : "not there");
      // A widget of several (issue #2427): its title names the shared Metric and the companies, and the legend names every one by the
      // company when the Metric names alike, else by the Metric. Only the views that draw one series each carry a legend or list.
      const sameName = new Set(w.metrics.map((m) => m.name)).size === 1;
      t.one("offered tiles", `${path}: ${w.metrics.map((m) => m.name).join(" + ")} title`, offeredTitleWanted(w.metrics), lines.includes(offeredTitleWanted(w.metrics)) ? offeredTitleWanted(w.metrics) : "not there");
      if (SERIES_VIEWS.has(w.view)) for (const l of w.metrics.map((m) => (sameName ? String(m.offeredBy) : m.name))) t.one("offered tiles", `${path}: legend names ${l}`, "there", lines.includes(l) ? "there" : "not there");
    }
  }
}

/** Compares the frame's colours, fonts and logo with what the Theme of the file makes of them. */
function compareLook(t: BrowserTally, path: string, want: ShowcaseLook, got: FoundVisit["look"]): void {
  if (!got) { t.unreadable("theme", `${path} theme`); return; }
  for (const [k, v] of Object.entries(want.vars)) t.one("theme", `${path} ${k}`, squash(v), got.vars[k] === undefined ? "nothing" : squash(got.vars[k]!));
  // Other screens may load the fonts of a dashboard Theme as well, so every font the frame needs must be loaded; more is not a difference.
  for (const f of want.fonts) t.one("theme", `${path} font ${f}`, "loaded", got.fonts.includes(f) ? "loaded" : "not loaded");
  t.one("theme", `${path} logo address`, want.logoAddress, got.logoSrc);
  t.one("theme", `${path} logo bytes (SHA-256)`, want.logoSha256, got.logoSha256);
}

/** Everything one made-up person's browser showed against what the file implies for them. */
function compareVisit(t: BrowserTally, ws: WantedWorkspace, person: WantedPerson, got: FoundVisit, words: Words): void {
  const at = `${ws.slug} / ${person.name}`;
  if (got.metrics === null) t.unreadable("metrics", `${at} Metrics`);
  else {
    // Own Metrics only: Metrics of another Workspace or of someone who shared nothing must never be on the list.
    t.names("metrics", `${at} Metric`, person.metrics.map((m) => m.name), got.metrics.map((m) => m.name));
    for (const want of person.metrics) {
      const row = got.metrics.find((m) => m.name === want.name);
      if (row) compareMetric(t, `${at} ${want.name}`, want, row, words);
    }
  }
  if (got.offered === null) t.unreadable("offers", `${at} Offered Metrics`);
  else {
    const label = (name: string, from: string) => `${name} (from ${from})`;
    // A Guest takes in no Offered Metric; everyone else sees exactly what other Workspaces offered the Workspace.
    const wantList = person.role === "guest" ? [] : person.offered.map((m) => label(m.name, m.offeredBy ?? "?"));
    t.names("offers", `${at} Offered Metric`, wantList, got.offered.map((o) => label(o.name, o.from)));
  }
  if (got.dashboards === null) t.unreadable("dashboards", `${at} dashboards`);
  else {
    t.names("dashboards", `${at} dashboard`, person.dashboards, got.dashboards.map((d) => d.name));
    for (const d of ws.dashboards) {
      const f = got.dashboards.find((x) => x.name === d.name);
      if (!f) continue;
      for (const wd of d.widgets) for (const m of wd.metrics) t.one("widgets", `${at} dashboard ${d.name}: ${m}`, "there", f.metrics.includes(m) ? "there" : "not there");
      compareOfferedTiles(t, at, d, f.metrics, person.role === "guest", words);
    }
  }
  const mayList = person.role !== "guest";
  if (mayList) {
    if (got.people === null) t.unreadable("people", `${at} people`);
    else {
      const everyone = [...ws.people.map((p) => ({ name: p.name, role: p.role })), ...(ws.extraPeople ?? [])];
      t.names("people", `${at} person`, everyone.map((p) => p.name), got.people.map((p) => p.name));
      for (const p of everyone) {
        const f = got.people.find((x) => x.name === p.name);
        if (f) t.one("roles", `${at} role of ${p.name}`, words.role(p.role), f.role);
      }
    }
    if (got.groups === null) t.unreadable("groups", `${at} Groups`);
    else t.names("groups", `${at} Group`, ws.groups.map((g) => g.name), got.groups);
  }
  compareLook(t, at, ws.look, got.look);
  if (got.sidewaysScroll === null) t.unreadable("scroll", `${at} sideways scroll`);
  else {
    t.one("scroll", `${at} sideways scroll at 390 wide, light`, false, got.sidewaysScroll.light);
    t.one("scroll", `${at} sideways scroll at 390 wide, dark`, false, got.sidewaysScroll.dark);
  }
}

/** Compares what each made-up person's browser showed with what the file implies. A person with no visit is a difference. */
export function compareConformance(showcase: string, wanted: readonly WantedWorkspace[], visits: readonly FoundVisit[], words: Words): ConformanceReport {
  const t = new BrowserTally();
  const used = new Set<FoundVisit>();
  for (const ws of wanted) {
    for (const person of ws.people) {
      const got = visits.find((v) => v.workspace === ws.slug && v.person === person.email);
      if (!got) { t.unreadable("visits", `${ws.slug} / ${person.name} visit`); continue; }
      used.add(got);
      t.compared.visits = (t.compared.visits ?? 0) + 1;
      compareVisit(t, ws, person, got, words);
    }
  }
  for (const v of visits) if (!used.has(v)) { t.compared.visits = (t.compared.visits ?? 0) + 1; t.differences.push({ path: `${v.workspace} / ${v.person} visit`, expected: "not in the file", found: "a visit" }); }
  const total = Object.values(t.compared).reduce((a, b) => a + b, 0);
  return { showcase, ok: t.differences.length === 0, compared: t.compared, total, differences: t.differences };
}

/** The report in words: every area counted, every difference named. */
export function conformanceWords(r: ConformanceReport): string[] {
  const out = [`Showcase ${r.showcase}: ${r.ok ? "the browser shows what the file says" : `${r.differences.length} difference${r.differences.length === 1 ? "" : "s"}`} (${r.total} items compared).`];
  for (const [area, n] of Object.entries(r.compared).sort()) out.push(`  ${area}: ${n}`);
  for (const d of r.differences) out.push(`DIFFERENCE ${d.path}: expected ${d.expected}, found ${d.found}`);
  return out;
}
