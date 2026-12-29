// Comparing a Showcase File with the live Showcase (GLOSSARY: Showcase, Showcase File; spec 0098, ticket "showcase verify"). Pure:
// no database, no clock. `showcase-verify.ts` builds the two sides (what the file says, what is stored and what each made-up person
// sees); this counts every item it compares and names every difference with its path in the file, what the file says and what
// was found. Nothing is skipped silently: what the Runner does not build is listed as "not compared", with a count.

/** One value of a Metric: its period and number. */
export type SideValue = { period: string; value: number };
/** One Metric as expected or found. `owner` is the made-up owner's address, or null when a real person (the Runner's) owns it. */
export type SideMetric = {
  name: string; unit: string; format: string; decimals: number | null; unitPosition: string | null; period: string; polarity: string; aggregation: string;
  formula: string | null; targetMin: number | null; targetMax: number | null; owner: string | null; values: SideValue[];
  /** What the file states beyond the numbers (widening A); left out where it says nothing. By period: the channel, the target, the projection. */
  /** The Allowed range the file states (spec 0107); left out where it states none. Compared when stated, so drift is not silent. Never a condition of peer standing. */
  allowedMin?: number | null; allowedMax?: number | null;
  sources?: Record<string, string>;
  targets?: Record<string, number>;
  projections?: Record<string, number>;
  tags?: string[];
  otherNames?: string[];
  /** By period: the words of the notes on a value, the day it was recorded, and who sent and entered it (by name). */
  notes?: Record<string, string>;
  recorded?: Record<string, string>;
  submittedBy?: Record<string, string>;
  enteredBy?: Record<string, string>;
  /** The names of a Total's parts. */
  parts?: string[];
  /** The addresses of the people who fill it in. */
  submitters?: string[];
  /** The name of the Workflow it runs through (widening B), or null for none; left out where the file says nothing. */
  workflow?: string | null;
};
/** What a Workspace holds besides its numbers (widening B), each item as a plain record with people by address and moments in UTC. */
export type SideWorking = {
  workflows: { name: string; dueWorkingDays: number; steps: unknown[]; asking: unknown }[];
  standIns: string[];
  away: string[];
  alerts: string[];
  prompts: { key: string; askedAt: string; answeredAt: string | null; source: string | null; reminders: string[] }[];
  approvals: { key: string; approver: string; outcome: string; askedAt: string; decidedAt: string | null }[];
  threads: { key: string; kind: string; by: string; to: string; madeAt: string; dueOn: string | null; replies: string[]; done: boolean }[];
  /** How many Deliveries are in any state but the Outbox: a Showcase sends nothing, so none. */
  sentOut: number;
};
/** One Share as a line of words: of what (`metric:<name>` or `dashboard:<name>`), with whom (`person:<address>` or `group:<name>`), in which role. */
export type SideShare = { of: string; with: string; role: string };
/** One dashboard: its name and, widget by widget in order, the view and the names of its Metrics. */
export type SideDashboard = { name: string; owner: string | null; widgets: { view: string; metrics: string[] }[] };
/** One deck: its name, its owner's address (null: the Workspace's Owner) and, slide by slide, the Metrics of its widgets. */
export type SideDeck = { name: string; owner: string | null; slides: string[][] };
/** What a made-up person sees: the names of the Metrics, dashboards and decks. */
export type SideSeen = { metrics: string[]; dashboards: string[]; decks?: string[] };
/** One Workspace as expected or found. */
export type SideWorkspace = {
  slug: string; name: string; timeZone: string; yearStart: number; acceptsOffers: boolean;
  people: { email: string; name: string; role: string }[];
  groups: { name: string; members: string[] }[];
  metrics: SideMetric[];
  dashboards: SideDashboard[];
  decks?: SideDeck[];
  /** Packs installed by the file: id, version, where from, and how many catalog entries and templates it made. */
  packs?: { pack: string; version: string; source: string; catalog: number; templates: number }[];
  /** Simulated Feeds: the name and the Metrics it is the Submitter of. No key is read or compared. */
  feeds?: { name: string; metrics: string[] }[];
  shares: SideShare[];
  /** By the person's address. Found: read through the core as that person. */
  seen: Record<string, SideSeen>;
  /** The Workspace's default Theme: name, every token, the logo as a data URL (or null). */
  theme: { name: string; tokens: Record<string, unknown>; logo: string | null };
  working?: SideWorking;
};
/** An Offer: from a Workspace's Metric to another Workspace. */
export type SideOffer = { source: string; metric: string; target: string };
/** A whole Showcase as expected or found. */
export type SideShowcase = { organisation: string | null; workspaces: SideWorkspace[]; offers: SideOffer[]; workspaceCount: number };

/** One thing that differs. */
export type Difference = { path: string; expected: string; found: string };
/** What the file asks for that nothing builds yet, and so cannot be compared. */
export type NotCompared = { what: string; count: number; why: string };
/** The outcome: how many items were compared in each area, every difference, and what was not compared. */
export type VerifyReport = { showcase: string; ok: boolean; compared: Record<string, number>; total: number; differences: Difference[]; notCompared: NotCompared[] };

/** A value as words in a report, never longer than 160 characters. */
function show(v: unknown): string {
  const text = v === undefined ? "nothing" : typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v) ?? String(v);
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

/** Whether two values are the same, whatever the order of an object's keys. */
function same(a: unknown, b: unknown): boolean {
  return canon(a) === canon(b);
}
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "undefined";
}

/** Counts items and collects differences (also used by the browser comparison, showcase-conformance-compare.ts). */
export class Tally {
  readonly compared: Record<string, number> = {};
  readonly differences: Difference[] = [];
  /** One item: expected and found must be the same. */
  one(area: string, path: string, expected: unknown, found: unknown): void {
    this.compared[area] = (this.compared[area] ?? 0) + 1;
    if (!same(expected, found)) this.differences.push({ path, expected: show(expected), found: show(found) });
  }
  /** One item that must be there (or must not). */
  present(area: string, path: string, expected: boolean, found: boolean): void {
    this.compared[area] = (this.compared[area] ?? 0) + 1;
    if (expected !== found) this.differences.push({ path, expected: expected ? "there" : "not there", found: found ? "there" : "not there" });
  }
  /** Two keyed lists: each expected key must be found, and each found key must be expected. Answers the keys in both. */
  keys(area: string, path: string, expected: string[], found: string[]): string[] {
    const f = new Set(found), e = new Set(expected);
    const both: string[] = [];
    for (const k of expected) {
      this.present(area, `${path}[${k}]`, true, f.has(k));
      if (f.has(k)) both.push(k);
    }
    for (const k of found) if (!e.has(k)) this.present(area, `${path}[${k}]`, false, true);
    return both;
  }
}

/** A list by a key, the first of each key (a duplicate is its own difference). */
function byKey<T>(tally: Tally, area: string, path: string, items: T[], key: (t: T) => string): Map<string, T> {
  const out = new Map<string, T>();
  for (const i of items) {
    const k = key(i);
    if (out.has(k)) tally.differences.push({ path: `${path}[${k}]`, expected: "one", found: "two or more" });
    else out.set(k, i);
  }
  void area;
  return out;
}

function compareMetric(t: Tally, at: string, e: SideMetric, f: SideMetric): void {
  t.one("Metrics", `${at}.name`, e.name, f.name);
  t.one("Metrics", `${at}.unit`, e.unit, f.unit);
  t.one("Metrics", `${at}.format`, e.format, f.format);
  t.one("Metrics", `${at}.period`, e.period, f.period);
  t.one("Metrics", `${at}.polarity`, e.polarity, f.polarity);
  t.one("Metrics", `${at}.aggregation`, e.aggregation, f.aggregation);
  t.one("Metrics", `${at}.formula`, e.formula, f.formula);
  t.one("Metrics", `${at}.owner`, e.owner, f.owner);
  // What the file's Catalog entry or the app's default leaves open is not asked: only what the file's side states.
  if (e.decimals !== null) t.one("Metrics", `${at}.decimals`, e.decimals, f.decimals);
  if (e.unitPosition !== null) t.one("Metrics", `${at}.unitPosition`, e.unitPosition, f.unitPosition);
  t.one("Targets", `${at}.targetMin`, e.targetMin, f.targetMin);
  t.one("Targets", `${at}.targetMax`, e.targetMax, f.targetMax);
  // The Allowed range: only what the file states (a file with none says nothing about it).
  if (e.allowedMin !== undefined || e.allowedMax !== undefined) {
    t.one("Ranges", `${at}.allowedMin`, e.allowedMin ?? null, f.allowedMin ?? null);
    t.one("Ranges", `${at}.allowedMax`, e.allowedMax ?? null, f.allowedMax ?? null);
  }
  // The channel, targets, projections, tags, other names and submitters the file states, each one by one.
  for (const [p, v] of Object.entries(e.sources ?? {})) t.one("Channels", `${at}.values[${p}].source`, v, f.sources?.[p] ?? "no value");
  for (const [p, v] of Object.entries(e.targets ?? {})) t.one("Targets", `${at}.targets[${p}]`, v, f.targets?.[p] ?? "none");
  for (const [p, v] of Object.entries(e.projections ?? {})) t.one("Projections", `${at}.projections[${p}]`, v, f.projections?.[p] ?? "none");
  const sortedWords = (l: string[] | undefined) => [...(l ?? [])].map((x) => x.trim().toLowerCase()).sort().join(" | ");
  if (e.tags) t.one("Tags", `${at}.tags`, sortedWords(e.tags), sortedWords(f.tags));
  if (e.otherNames) t.one("Other names", `${at}.otherNames`, sortedWords(e.otherNames), sortedWords(f.otherNames));
  // Notes on values: every note the file states, and no other.
  if (e.notes || Object.keys(f.notes ?? {}).length) for (const p of new Set([...Object.keys(e.notes ?? {}), ...Object.keys(f.notes ?? {})])) t.one("Notes", `${at}.values[${p}].note`, e.notes?.[p] ?? "none", f.notes?.[p] ?? "none");
  for (const [p, v] of Object.entries(e.recorded ?? {})) t.one("Recording days", `${at}.values[${p}].recordedOn`, v, f.recorded?.[p] ?? "none");
  for (const [p, v] of Object.entries(e.submittedBy ?? {})) t.one("Sent by", `${at}.values[${p}].submittedBy`, v, f.submittedBy?.[p] ?? "nobody");
  // Who entered a value for someone else: stated or not, it must be the same, so none appears that the file does not say.
  if (e.enteredBy || Object.keys(f.enteredBy ?? {}).length) for (const p of new Set([...Object.keys(e.enteredBy ?? {}), ...Object.keys(f.enteredBy ?? {})])) t.one("Entered by", `${at}.values[${p}].enteredBy`, e.enteredBy?.[p] ?? "nobody", f.enteredBy?.[p] ?? "nobody");
  if (e.parts || f.parts?.length) t.one("Total parts", `${at}.parts`, [...(e.parts ?? [])].sort(), [...(f.parts ?? [])].sort());
  if (e.workflow !== undefined) t.one("Workflows", `${at}.workflow`, e.workflow, f.workflow ?? null);
  for (const who of e.submitters ?? []) t.present("Submitters", `${at}.submitters[${who}]`, true, (f.submitters ?? []).includes(who));
  // Every period and value, exactly. (The format gives a value no source of its own, so there is none to compare.)
  const fv = new Map(f.values.map((v) => [v.period, v.value]));
  const dup = f.values.length - fv.size;
  if (dup > 0) t.differences.push({ path: `${at}.values`, expected: "one value for each period", found: `${dup} period${dup === 1 ? "" : "s"} with more than one value` });
  for (const v of e.values) {
    t.compared["Values"] = (t.compared["Values"] ?? 0) + 1;
    const got = fv.get(v.period);
    if (got === undefined) t.differences.push({ path: `${at}.values[${v.period}]`, expected: show(v.value), found: "no value" });
    else if (got !== v.value) t.differences.push({ path: `${at}.values[${v.period}]`, expected: show(v.value), found: show(got) });
  }
  const ep = new Set(e.values.map((v) => v.period));
  for (const v of f.values) if (!ep.has(v.period)) { t.compared["Values"] = (t.compared["Values"] ?? 0) + 1; t.differences.push({ path: `${at}.values[${v.period}]`, expected: "no value", found: show(v.value) }); }
}

function compareWorkspace(t: Tally, e: SideWorkspace, f: SideWorkspace): void {
  const at = `workspaces[${e.slug}]`;
  t.one("Workspaces", `${at}.name`, e.name, f.name);
  t.one("Workspaces", `${at}.timeZone`, e.timeZone, f.timeZone);
  t.one("Workspaces", `${at}.yearStart`, e.yearStart, f.yearStart);
  t.one("Accepts Offers", `${at}.acceptsOffers`, e.acceptsOffers, f.acceptsOffers);

  const fp = byKey(t, "People", `${at}.people`, f.people, (p) => p.email);
  for (const k of t.keys("People", `${at}.people`, e.people.map((p) => p.email), [...fp.keys()])) {
    const ep = e.people.find((p) => p.email === k)!, got = fp.get(k)!;
    t.one("People", `${at}.people[${k}].name`, ep.name, got.name);
    t.one("People", `${at}.people[${k}].role`, ep.role, got.role);
  }

  const fg = byKey(t, "Groups", `${at}.groups`, f.groups, (g) => g.name);
  for (const k of t.keys("Groups", `${at}.groups`, e.groups.map((g) => g.name), [...fg.keys()])) {
    const eg = e.groups.find((g) => g.name === k)!;
    t.keys("Group members", `${at}.groups[${k}].members`, eg.members, fg.get(k)!.members);
  }

  const fm = byKey(t, "Metrics", `${at}.metrics`, f.metrics, (m) => m.name);
  for (const k of t.keys("Metrics", `${at}.metrics`, e.metrics.map((m) => m.name), [...fm.keys()])) compareMetric(t, `${at}.metrics[${k}]`, e.metrics.find((m) => m.name === k)!, fm.get(k)!);

  const fd = byKey(t, "Dashboards", `${at}.dashboards`, f.dashboards, (d) => d.name);
  for (const k of t.keys("Dashboards", `${at}.dashboards`, e.dashboards.map((d) => d.name), [...fd.keys()])) {
    const ed = e.dashboards.find((d) => d.name === k)!, got = fd.get(k)!;
    t.one("Dashboards", `${at}.dashboards[${k}].owner`, ed.owner, got.owner);
    t.one("Widgets", `${at}.dashboards[${k}].widgets.length`, ed.widgets.length, got.widgets.length);
    ed.widgets.forEach((w, i) => {
      const g = got.widgets[i];
      t.one("Widgets", `${at}.dashboards[${k}].widgets[${i}].view`, w.view, g?.view);
      t.one("Widgets", `${at}.dashboards[${k}].widgets[${i}].metrics`, w.metrics, g?.metrics);
    });
  }

  const fpk = byKey(t, "Packs", `${at}.packs`, f.packs ?? [], (p) => p.pack);
  for (const k of t.keys("Packs", `${at}.packs`, (e.packs ?? []).map((p) => p.pack), [...fpk.keys()])) {
    const ep = (e.packs ?? []).find((p) => p.pack === k)!, got = fpk.get(k)!;
    for (const field of ["version", "source", "catalog", "templates"] as const) t.one("Packs", `${at}.packs[${k}].${field}`, ep[field], got[field]);
  }
  const ff = byKey(t, "Feeds", `${at}.feeds`, f.feeds ?? [], (x) => x.name);
  for (const k of t.keys("Feeds", `${at}.feeds`, (e.feeds ?? []).map((x) => x.name), [...ff.keys()])) {
    t.one("Feeds", `${at}.feeds[${k}].metrics`, (e.feeds ?? []).find((x) => x.name === k)!.metrics, ff.get(k)!.metrics);
  }

  const fk = byKey(t, "Decks", `${at}.decks`, f.decks ?? [], (d) => d.name);
  for (const k of t.keys("Decks", `${at}.decks`, (e.decks ?? []).map((d) => d.name), [...fk.keys()])) {
    const ed = (e.decks ?? []).find((d) => d.name === k)!, got = fk.get(k)!;
    t.one("Decks", `${at}.decks[${k}].owner`, ed.owner, got.owner);
    t.one("Slides", `${at}.decks[${k}].slides.length`, ed.slides.length, got.slides.length);
    ed.slides.forEach((metrics, i) => t.one("Slides", `${at}.decks[${k}].slides[${i}].metrics`, metrics, got.slides[i]));
  }

  const line = (s: SideShare) => `${s.of} with ${s.with} as ${s.role}`;
  t.keys("Shares", `${at}.shares`, e.shares.map(line), f.shares.map(line));

  // Who sees what: each made-up person's exact sets, as the core answers for that person.
  for (const person of e.people) {
    const want = e.seen[person.email] ?? { metrics: [], dashboards: [] }, got = f.seen[person.email] ?? { metrics: [], dashboards: [] };
    t.keys("Seen Metrics", `${at}.sees[${person.email}].metrics`, want.metrics, got.metrics);
    t.keys("Seen dashboards", `${at}.sees[${person.email}].dashboards`, want.dashboards, got.dashboards);
    t.keys("Seen decks", `${at}.sees[${person.email}].decks`, want.decks ?? [], got.decks ?? []);
  }

  if (e.working) compareWorking(t, at, e.working, f.working);
  t.one("Themes", `${at}.theme.name`, e.theme.name, f.theme.name);
  for (const [k, v] of Object.entries(e.theme.tokens)) t.one("Themes", `${at}.theme.${k}`, v, f.theme.tokens[k]);
  t.one("Themes", `${at}.theme.logo`, e.theme.logo === null ? null : fingerprint(e.theme.logo), f.theme.logo === null ? null : fingerprint(f.theme.logo));
}

/** Workflows, Stand-ins, Away, Alerts and history, item by item; and that nothing was sent. */
function compareWorking(t: Tally, at: string, e: SideWorking, f: SideWorking | undefined): void {
  const g: SideWorking = f ?? { workflows: [], standIns: [], away: [], alerts: [], prompts: [], approvals: [], threads: [], sentOut: 0 };
  const keyed = <T,>(area: string, path: string, want: T[], got: T[], key: (x: T) => string, parts: (x: T) => Record<string, unknown>) => {
    const fm = byKey(t, area, path, got, key);
    for (const k of t.keys(area, path, want.map(key), [...fm.keys()])) {
      const w = parts(want.find((x) => key(x) === k)!), h = parts(fm.get(k)!);
      for (const name of Object.keys(w)) t.one(area, `${path}[${k}].${name}`, w[name], h[name]);
    }
  };
  keyed("Workflows", `${at}.workflows`, e.workflows, g.workflows, (w) => w.name, (w) => ({ dueWorkingDays: w.dueWorkingDays, steps: w.steps, asking: w.asking }));
  t.keys("Stand-ins", `${at}.standIns`, e.standIns, g.standIns);
  t.keys("Away", `${at}.away`, e.away, g.away);
  t.keys("Alerts", `${at}.alerts`, e.alerts, g.alerts);
  keyed("History prompts", `${at}.history.prompts`, e.prompts, g.prompts, (p) => p.key, (p) => ({ askedAt: p.askedAt, answeredAt: p.answeredAt, source: p.source, reminders: [...p.reminders].sort() }));
  keyed("History approvals", `${at}.history.approvals`, e.approvals, g.approvals, (a) => a.key, (a) => ({ approver: a.approver, outcome: a.outcome, askedAt: a.askedAt, decidedAt: a.decidedAt }));
  keyed("History threads", `${at}.history.threads`, e.threads, g.threads, (x) => x.key, (x) => ({ kind: x.kind, by: x.by, to: x.to, madeAt: x.madeAt, dueOn: x.dueOn, replies: x.replies, done: x.done }));
  t.one("Nothing sent", `${at}.deliveriesLeftOutbox`, e.sentOut, g.sentOut);
}

/** A short stand-in for a logo's data URL, so a report names it without printing the picture: its type and size. */
function fingerprint(dataUrl: string): string {
  return `${dataUrl.slice(0, dataUrl.indexOf(",") + 1)}${simpleHash(dataUrl)} (${dataUrl.length} characters)`;
}
/** A hash of the whole text (FNV-1a, 52 bits are enough to tell two logos apart in a report; the comparison itself is exact). */
function simpleHash(text: string): string {
  let a = 0x811c9dc5, b = 0xcbf29ce4;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(text.length - 1 - i), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** Compares the file's side with what is live. `notCompared` is what the file asks for that is not built yet. */
export function compareShowcase(showcase: string, expected: SideShowcase, found: SideShowcase, notCompared: NotCompared[] = []): VerifyReport {
  const t = new Tally();
  t.one("Organisation", "organisation.name", expected.organisation, found.organisation);
  t.one("Workspaces", "workspaceCount", expected.workspaceCount, found.workspaceCount);
  const fw = byKey(t, "Workspaces", "workspaces", found.workspaces, (w) => w.slug);
  for (const k of t.keys("Workspaces", "workspaces", expected.workspaces.map((w) => w.slug), [...fw.keys()])) compareWorkspace(t, expected.workspaces.find((w) => w.slug === k)!, fw.get(k)!);
  const off = (o: SideOffer) => `${o.source}: ${o.metric} to ${o.target}`;
  t.keys("Offers", "offers", expected.offers.map(off), found.offers.map(off));
  const total = Object.values(t.compared).reduce((a, b) => a + b, 0);
  return { showcase, ok: t.differences.length === 0, compared: t.compared, total, differences: t.differences, notCompared: notCompared.filter((n) => n.count > 0) };
}

/** The report as lines to print: what was compared, every difference, what was not compared, and the verdict. */
export function verifyLines(r: VerifyReport): string[] {
  const out = [`Showcase “${r.showcase}”: ${r.total} items compared.`];
  for (const [area, n] of Object.entries(r.compared)) out.push(`  ${area}: ${n}`);
  for (const n of r.notCompared) out.push(`Not compared: ${n.what} (${n.count}): ${n.why}`);
  if (r.differences.length) {
    out.push(`${r.differences.length} difference${r.differences.length === 1 ? "" : "s"}:`);
    for (const d of r.differences) out.push(`  ${d.path}: expected ${d.expected}, found ${d.found}`);
  }
  out.push(r.ok ? "The live Showcase equals the file." : "The live Showcase does NOT equal the file.");
  return out;
}
