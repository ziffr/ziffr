// Moving a Workspace's definitions from one target's Ziffr to another's (spec 0142 section 3, ticket #3813; GLOSSARY:
// Workspace, Metric, Workflow, Dashboard, Widget, Theme, View Design). It compares the two through the public API and, after
// the person's yes, writes what differs. It is code and not the assistant's judgement, so two runs do the same.
// What it never does: move values, people, Shares or keys; delete or remove anything on the destination; say
// `confirmReveal` (which would widen who sees a Metric); work around a refusal of the API. Where it cannot carry a
// restriction (a Checklist Item kept to a Group, an Approval, a Metric's Retention) it does not write, and says so.
import { question, unanswered, visible, type Answer, type Context } from "./context.js";
import { readLinks, writeLinks } from "./links.js";
import { target } from "./settings.js";
import { ziffr, type ZiffrApi } from "./ziffr.js";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- the API's answers, read field by field

/** What is compared, in the order it is written. */
type Kind = "theme" | "view design" | "workflow" | "metric" | "dashboard";

/** One definition of the source and what would happen to it, with old and new of what changes. `unclear` and `left out`
 * are not written. */
type Item = { kind: Kind; name: string; status: "new" | "changed" | "same" | "unclear" | "left out"; detail?: string[] };

/** Something that could not be written, and why. */
export type NotWritten = { what: string; why: string };

/** Choices of the person: source Metric slugs to be made new although one of the same name is there. */
export type Choices = { asNew?: string[] };

type Side = { metrics: Row[]; archived: Row[]; workflows: Row[]; dashboards: Row[]; themes: Row[]; viewDesigns: Row[] };

/** A read the key may not be allowed to make: then that kind is left out and said so. */
async function readable<T>(what: string, run: () => Promise<T[]>, notes: NotWritten[]): Promise<T[]> {
  try {
    return await run();
  } catch (e) {
    notes.push({ what, why: `Not compared, it could not be read: ${(e as Error).message}` });
    return [];
  }
}

async function read(api: ZiffrApi, where: string, notes: NotWritten[]): Promise<Side> {
  const details = async (list: Row[], path: (row: Row) => string) => {
    const rows: Row[] = [];
    for (const row of list) rows.push(await api.get<Row>(path(row)));
    return rows;
  };
  const metricPath = (m: Row) => `/metrics/${encodeURIComponent(m.slug)}`;
  // Metrics must be readable on both sides: without them a match cannot be told from a new one.
  const metrics = await details(await api.all<Row>("/metrics?include_hidden=true"), metricPath);
  // A Total's own answer says which Metrics it adds up.
  for (const m of metrics) if (m.total) m.total.parts = (await api.get<Row>(`${metricPath(m)}/total`)).parts;
  const archived = await api.all<Row>("/metrics?archived=true&include_hidden=true");
  const at = (what: string) => `${what} of ${where}`;
  return {
    metrics,
    archived,
    workflows: await readable(at("Workflows"), async () => details(await api.all<Row>("/workflows"), (w) => `/workflows/${w.id}`), notes),
    dashboards: await readable(at("Dashboards"), async () => details(await api.all<Row>("/dashboards"), (d) => `/dashboards/${d.id}`), notes),
    themes: await readable(at("Themes"), async () => (await api.get<Row>("/themes")).themes as Row[], notes),
    viewDesigns: await readable(at("View Designs"), async () => (await api.get<Row>("/view-designs")).view_designs as Row[], notes),
  };
}

const key = (name: unknown) => String(name ?? "").trim().toLowerCase();

/** A value with its object keys in order, so that two of the same content read the same. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable((value as Row)[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** The Metric fields that move, as `PATCH /metrics/{slug}` takes them. */
const METRIC_FIELDS = ["name", "description", "calculation_note", "other_names", "unit", "unit_position", "format", "decimals", "period", "submission_rule", "polarity", "aggregation", "target_min", "target_max", "attainment_method", "ask_for_note", "accepts_future_periods", "sources", "tags"] as const;
/** What a Derived Metric or a Total refuses. */
const NOT_FOR_DERIVED = ["sources", "aggregation", "submission_rule"];

/** A formula with its inputs' slugs replaced; undefined while one of them has no match yet. */
function mapFormula(formula: string, slugs: Map<string, string>): string | undefined {
  let missing = false;
  const mapped = formula.replace(/\{([a-z0-9-]+)\}/g, (whole, slug: string) => {
    const to = slugs.get(slug);
    if (to) return `{${to}}`;
    missing = true;
    return whole;
  });
  return missing ? undefined : mapped;
}

/** A Metric's fields in the shape that is written. */
function metricFields(m: Row): Row {
  const out: Row = {};
  for (const f of METRIC_FIELDS) if (m[f] !== undefined) out[f] = f === "tags" || f === "other_names" || f === "sources" ? [...(m[f] as string[])].sort() : m[f];
  // A limit is carried only where it can be read: never "none", which would take the destination's away.
  if (m.allowed_range?.status === "set") {
    if (typeof m.allowed_range.min === "number") out.allowed_min = m.allowed_range.min;
    if (typeof m.allowed_range.max === "number") out.allowed_max = m.allowed_range.max;
  }
  if (m.derived || m.total) for (const f of NOT_FOR_DERIVED) delete out[f];
  return out;
}

type MetricMatch = { from: Row; to?: Row; unclear?: string; leftOut?: string };

/** Which Metric is which: the link file first, then the slug, then the one Metric of the same name. */
function matchMetrics(source: Side, dest: Side, links: { from: string; to: string }[], asNew: string[]): MetricMatch[] {
  const bySlug = new Map(dest.metrics.map((m) => [m.slug as string, m]));
  const archivedSlugs = new Set(dest.archived.map((m) => m.slug as string));
  const taken = new Set<string>();
  const out = new Map<string, MetricMatch>();
  const settle = (from: Row, match: Omit<MetricMatch, "from">) => {
    if (match.to) taken.add(match.to.slug);
    out.set(from.slug, { from, ...match });
  };
  for (const from of source.metrics) {
    const link = links.find((l) => l.from === from.slug);
    if (!link) continue;
    const to = bySlug.get(link.to);
    settle(from, to ? { to } : { unclear: `The link file says it is "${link.to}", which is not there${archivedSlugs.has(link.to) ? " (it is archived)" : ""}.` });
  }
  const sameName = (from: Row) => dest.metrics.filter((m) => key(m.name) === key(from.name) && !taken.has(m.slug));
  for (const from of source.metrics) {
    if (out.has(from.slug) || asNew.includes(from.slug)) continue;
    const to = bySlug.get(from.slug);
    if (!to || taken.has(to.slug)) continue;
    const others = sameName(from).filter((m) => m.slug !== to.slug);
    if (key(to.name) !== key(from.name) && others.length) settle(from, { unclear: `"${to.slug}" has its slug and ${others.map((m) => `"${m.slug}"`).join(", ")} has its name.` });
    else settle(from, { to });
  }
  for (const from of source.metrics) {
    if (out.has(from.slug)) continue;
    if (asNew.includes(from.slug)) {
      settle(from, {});
      continue;
    }
    const named = sameName(from);
    if (named.length === 1) settle(from, { to: named[0]! });
    else if (named.length) settle(from, { unclear: `${named.length} Metrics have its name: ${named.map((m) => `"${m.slug}"`).join(", ")}.` });
    else if (dest.archived.some((m) => m.slug === from.slug || key(m.name) === key(from.name))) settle(from, { unclear: "An archived Metric there has its slug or name: restore it in Ziffr, or say it is new." });
    else settle(from, {});
  }
  // A Retention cannot be written through the API: without the same one there, the Metric is not written at all.
  const retention = (m: Row | undefined) => stable([m?.retention ?? null, m?.retention_pending ?? null]);
  for (const match of out.values()) {
    if (!match.unclear && (match.from.retention || match.from.retention_pending) && retention(match.from) !== retention(match.to)) match.leftOut = "It has a Retention, which this move cannot set: not written. Make it in Ziffr and set the Retention there.";
  }
  return source.metrics.map((m) => out.get(m.slug)!);
}

/** What differs of a matched Metric, as a patch; the formula only when every input has its match. */
/** Takes out of a patch whatever would loosen a safeguard of a Metric on the destination, and says so. */
export function keepSafeguards(from: Row, to: Row, patch: Row, what: string, notes: NotWritten[]): void {
  const range = (m: Row) => m.allowed_range as { status?: string; min?: number | null; max?: number | null } | undefined;
  const mine = range(from);
  const theirs = range(to);
  const unreadable = (r: ReturnType<typeof range>) => r?.status === "set" && r.min === undefined && r.max === undefined;
  const differs = stable(mine ?? null) !== stable(theirs ?? null);
  if (differs && (unreadable(mine) || unreadable(theirs) || !theirs || !mine)) {
    delete patch.allowed_min;
    delete patch.allowed_max;
    notes.push({ what, why: "Its allowed range cannot be read on both sides: the destination's stays. Set it in Ziffr." });
  } else if (differs) {
    let kept = false;
    for (const [field, end, tighter] of [["allowed_min", "min", (a: number, b: number) => a > b], ["allowed_max", "max", (a: number, b: number) => a < b]] as const) {
      const a = mine!.status === "set" ? (mine![end] ?? null) : null;
      const b = theirs!.status === "set" ? (theirs![end] ?? null) : null;
      if (a === b) continue;
      if (a !== null && (b === null || tighter(a, b))) continue;
      delete patch[field];
      kept = true;
    }
    if (kept) notes.push({ what, why: "The source's allowed range is wider or has no limit there: the destination's limit stays." });
  }
  const more = Array.isArray(patch.sources) && Array.isArray(to.sources) && (patch.sources as string[]).some((x) => !(to.sources as string[]).includes(x));
  if (more) {
    delete patch.sources;
    notes.push({ what, why: "The source allows more ways to send values: the destination's Sources stay." });
  }
  if (patch.accepts_future_periods === true && to.accepts_future_periods === false) {
    delete patch.accepts_future_periods;
    notes.push({ what, why: "The destination takes no values for future periods, and keeps it that way." });
  }
  if (to.submission_rule === "reject" && patch.submission_rule !== undefined) {
    delete patch.submission_rule;
    notes.push({ what, why: "The destination refuses a second value for a period, and keeps it that way." });
  }
}

function metricPatch(from: Row, to: Row, slugs: Map<string, string>, notes: NotWritten[] = []): Row {
  const mine = metricFields(from);
  const theirs = metricFields(to);
  const patch: Row = {};
  for (const [f, v] of Object.entries(mine)) if (stable(v) !== stable(theirs[f] ?? null)) patch[f] = v;
  const what = `Metric "${from.name}"`;
  keepSafeguards(from, to, patch, what, notes);
  if (from.kind !== to.kind || stable(from.scale ?? null) !== stable(to.scale ?? null)) notes.push({ what, why: "Its kind or Rating Scale differs. Those are set when a Metric is made and are not changed afterwards." });
  if (from.formula) {
    const formula = mapFormula(from.formula, slugs);
    if (formula === undefined) notes.push({ what, why: "Its Formula uses a Metric that has no match there yet (or that the key cannot see)." });
    else if (formula !== to.formula) patch.formula = formula;
  } else if (to.formula) notes.push({ what, why: "It has a Formula on the destination and none on the source; a Formula is not taken away by this move." });
  else if (from.derived && !from.total) notes.push({ what, why: "Its Formula could not be read: the key cannot see every input." });
  return patch;
}

/** Steps that name people: they belong to their Workspace and are never carried over. */
const namesPeople = (s: Row) => s.type === "approve" || s.type === "tell" || (s.type === "checklist" && Boolean(s.people?.length || s.groups?.length || s.assignee || s.stand_in || s.read_group));
const PERSONAL = ["id", "people", "groups", "assignee", "stand_in", "read_group"];
const unnamed = (s: Row) => Object.fromEntries(Object.entries(s).filter(([k]) => !PERSONAL.includes(k)));
/** The part of a Checklist Item or a step that moves, to tell whether two are the same one. */
const stepKey = (s: Row) => (s.type === "checklist" ? stable(["checklist", s.kind, s.text]) : stable(unnamed(s)));

const stepName = (s: Row) => (s.type === "checklist" ? `Checklist Item "${s.text}"` : `the ${s.type} step`);

/** The steps the destination would have. The source's that name nobody move. The destination's Approve and Tell steps,
 * its Checklist Items, its check step (when the source has none, or its Approve holds back Unusual Values) and its lock
 * stay as they are: this move never takes a safeguard away. */
export function mergedSteps(from: Row, to: Row | undefined): { steps: Row[]; left: string[] } {
  const theirs: Row[] = to?.steps ?? [];
  const mine: Row[] = from.steps ?? [];
  const left: string[] = [];
  const steps: Row[] = [];
  const used = new Set<Row>();
  const held = theirs.filter((t) => t.type === "approve");
  const checks = theirs.filter((t) => t.type === "check");
  const keepCheck = checks.length > 0;
  if (keepCheck && stable(checks) !== stable(mine.filter((m) => m.type === "check"))) left.push("The check step stays as on the destination.");
  if (held.length && !mine.some((m) => m.type === "approve")) left.push("The source has no Approve step; the destination's stays.");
  for (const step of mine) {
    if (step.type === "approve" || step.type === "tell") {
      if (!theirs.some((t) => t.type === step.type)) left.push(`The ${step.type === "approve" ? "Approval" : "Tell"} step names people: add it in Ziffr.`);
      continue;
    }
    if (step.type === "check" && keepCheck) continue;
    // The destination's escalation stays where it has one.
    if (step.type === "escalate" && theirs.some((t) => t.type === "escalate")) continue;
    if (step.type === "publish") {
      steps.push({ ...step, lock: step.lock === true || theirs.some((t) => t.type === "publish" && t.lock === true) });
      continue;
    }
    if (step.type === "checklist") {
      const same = theirs.find((t) => t.type === "checklist" && !used.has(t) && stepKey(t) === stepKey(step));
      const readGroup = typeof step.read_group === "number";
      // An item kept to a Group would be open to more people without it: only the destination's own limit counts.
      if (readGroup && typeof same?.read_group !== "number") {
        left.push(`Checklist Item "${step.text}" is kept to a Group on the source: not written. Add it in Ziffr and choose the Group there.`);
        if (same) {
          used.add(same);
          steps.push(same);
        }
        continue;
      }
      if (same) {
        used.add(same);
        steps.push({ ...same, ...unnamed(step) });
        continue;
      }
      if (namesPeople(step)) left.push(`Checklist Item "${step.text}" names people: choose them in Ziffr.`);
    }
    steps.push(unnamed(step));
  }
  const publish = () => {
    const at = steps.findIndex((x) => x.type === "publish");
    return at < 0 ? steps.length : at;
  };
  if (keepCheck) steps.splice(publish(), 0, ...checks);
  steps.splice(publish(), 0, ...held);
  steps.push(...theirs.filter((t) => t.type === "tell" || t.type === "escalate"));
  for (const t of theirs) {
    if (used.has(t)) continue;
    if (t.type === "checklist") {
      steps.push(t);
      left.push(`${stepName(t)} is only on the destination and stays.`);
    } else if (t.type === "publish" && !steps.some((x) => x.type === "publish")) steps.push(t);
  }
  return { steps, left };
}

function workflowPatch(from: Row, to: Row): { patch: Row; left: string[] } {
  const patch: Row = {};
  for (const f of ["due_working_days", "lock_summary", "asking"]) if (stable(from[f] ?? null) !== stable(to[f] ?? null)) patch[f] = from[f];
  if (to.lock_summary) delete patch.lock_summary;
  const { steps, left } = mergedSteps(from, to);
  const shape = (list: Row[]) => stable(list.map(stepKey).sort());
  if (shape(steps) !== shape(to.steps ?? [])) patch.steps = steps;
  return { patch, left };
}

/** Why a Metric is not moved from its Workflow on the destination to the one of this name: undefined when it may be. A
 * Workflow that cannot be read counts as one with an Approval. This move never writes an Approve step, so the new
 * Workflow's are the ones it has now. The new one must also lock, check and tell as the current one does. */
export function weakerApproval(current: Row | null | undefined, name: string, workflows: Row[]): string | undefined {
  if (!current) return undefined;
  const now = workflows.find((w) => w.id === current.id);
  if (!now) return "Its Workflow there cannot be read, so it is not moved to another one: assign it in Ziffr.";
  const next = workflows.filter((w) => key(w.name) === key(name));
  // An Approve step that names nobody holds nothing back.
  const approve = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).find((x) => x.type === "approve" && Array.isArray(x.approvers) && x.approvers.length > 0);
  const checks = (w: Row | undefined) => stable(((w?.steps ?? []) as Row[]).filter((x) => x.type === "check"));
  const only = next.length === 1 ? next[0] : undefined;
  const tells = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).filter((x) => x.type === "tell").map(stable);
  const locks = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).some((x) => x.type === "publish" && x.lock === true);
  const lost = [
    locks(now) && !locks(only) && "the lock when publishing",
    checks(now) !== "[]" && checks(now) !== checks(only) && "the check step",
    tells(now).some((t) => !tells(only).includes(t)) && "a Tell step",
  ].filter(Boolean);
  if (lost.length) return `Its Workflow there, "${now.name}", has ${lost.join(" and ")} that "${name}" does not give in the same way: not reassigned. Set this in Ziffr.`;
  const had = approve(now);
  if (!had) return undefined;
  const has = next.length === 1 ? approve(next[0]) : undefined;
  const who = (a: Row) => stable([...(a.approvers as string[])].sort());
  const weaker = !has || who(had) !== who(has) || (had.values === "every" && has.values !== "every") || (had.nobody_else === "self-check" && has.nobody_else !== "self-check") || (had.values === "unusual" && has.values === "unusual" && checks(now) !== checks(next[0]));
  return weaker ? `Its Workflow there, "${now.name}", has an Approval that "${name}" does not give in the same way: not reassigned. Set this in Ziffr.` : undefined;
}

/** One Dashboard, Workflow, Theme or View Design of the same name on the destination, or why it is unclear. */
function byName(list: Row[], sources: Row[], from: Row): { to?: Row; unclear?: string } {
  const found = list.filter((r) => key(r.name) === key(from.name));
  if (found.length > 1 || sources.filter((r) => key(r.name) === key(from.name)).length > 1) return { unclear: "More than one has this name. Rename them in Ziffr so that each name is there once." };
  return found.length ? { to: found[0]! } : {};
}

type WidgetPlan = { add: Row[]; change: { id: number; title: string; patch: Row; was: Row }[]; extra: string[] };

/** A widget in words both sides share: Metric names by destination slug. */
function widgetShape(w: Row, slugs: Map<string, string>): Row | undefined {
  const map = (list: string[]) => (list.every((s) => slugs.has(s)) ? list.map((s) => slugs.get(s)!) : undefined);
  const metrics = map(w.metrics ?? []);
  const sectionMetrics = map(w.section?.metrics ?? []);
  if (!metrics || !sectionMetrics) return undefined;
  const settings: Row = { ...(w.settings ?? {}), ...(w.display ? { display: w.display } : {}), ...(w.numberLook ? { numberLook: w.numberLook } : {}) };
  return {
    view: w.view,
    title: w.title ?? null,
    metrics,
    ...(w.view === "section" ? { section: { line: w.section?.line, folded: w.section?.folded, ...(w.section?.words ? { words: w.section.words } : {}), ...(sectionMetrics.length ? { metrics: sectionMetrics } : {}) } } : {}),
    ...(Object.keys(settings).length ? { settings } : {}),
    x: w.x, y: w.y, w: w.w, h: w.h,
  };
}

const identity = (slugs: string[]) => new Map(slugs.map((s) => [s, s]));
const slugsOf = (w: Row): string[] => [...(w.metrics ?? []), ...(w.section?.metrics ?? [])];

/** Which widgets to add and change. A widget only on the destination stays and is named. */
function widgetPlan(from: Row, to: Row | undefined, slugs: Map<string, string>, notes: NotWritten[]): WidgetPlan {
  const plan: WidgetPlan = { add: [], change: [], extra: [] };
  const free: Row[] = [...(to?.widgets ?? [])];
  const theirs = (w: Row) => widgetShape(w, identity(slugsOf(w)))!;
  const label = (w: Row) => `${w.view}${w.title ? ` "${w.title}"` : ""}`;
  const rest: Row[] = [];
  const take = (w: Row) => free.splice(free.indexOf(w), 1);
  for (const widget of from.widgets as Row[]) {
    const shape = widgetShape(widget, slugs);
    if (!shape) {
      notes.push({ what: `Widget ${label(widget)} on Dashboard "${from.name}"`, why: "It draws a Metric that has no match there." });
      continue;
    }
    const same = free.find((w) => stable(theirs(w)) === stable(shape));
    if (same) take(same);
    else rest.push(shape);
  }
  for (const shape of rest) {
    const near = [
      free.filter((w) => w.view === shape.view && (w.title ?? null) === shape.title && stable(w.metrics) === stable(shape.metrics)),
      free.filter((w) => shape.title !== null && w.view === shape.view && w.title === shape.title),
      free.filter((w) => shape.metrics.length && stable(w.metrics) === stable(shape.metrics)),
    ].find((list) => list.length === 1);
    if (!near) {
      plan.add.push(shape);
      continue;
    }
    const was = theirs(near[0]!);
    take(near[0]!);
    const patch = Object.fromEntries(Object.entries(shape).filter(([k, v]) => stable(v) !== stable(was[k] ?? null)));
    plan.change.push({ id: near[0]!.id, title: label(shape), patch, was });
  }
  plan.extra = free.map(label);
  return plan;
}

/** A Dashboard's own fields that differ (or, for a new one, that are set). */
function lookPatch(from: Row, to: Row | undefined): Row {
  const patch: Row = {};
  for (const f of ["intro", "theme", "font_set", "snapshot_every", "snapshot_wait_days"]) {
    if (to ? stable(from[f] ?? null) !== stable(to[f] ?? null) : Boolean(from[f])) patch[f] = from[f];
  }
  return patch;
}

/** The parts of a Total that are still counted, by slug. */
const counted = (m: Row) => ((m.total?.parts ?? []) as Row[]).filter((p) => !p.until);

type Patch = { kind: Kind; name: string; patch: unknown };
type Plan = { items: Item[]; notWritten: NotWritten[]; matches: MetricMatch[]; slugs: Map<string, string>; patches: Patch[] };

/** A value as a person reads it in the preview, cut when long. */
function show(value: unknown): string {
  const text = value === undefined || value === null || value === "" ? "none" : typeof value === "string" ? `"${value}"` : stable(value);
  return text;
}
const LONG = 300;
/** Fields a person must see whole before a yes. */
const WHOLE = ["steps", "lock_summary", "sources", "allowed_min", "allowed_max", "formula", "approvers"];
const short = (text: string, field: string) => (WHOLE.includes(field) || text.length <= LONG ? text : `${text.slice(0, LONG)}... (cut: ${text.length} characters)`);
/** "old -> new"; long other texts are shown where they differ, and it is said that they are cut. */
function pair(field: string, old: unknown, next: unknown): string {
  const a = show(old);
  const b = show(next);
  if (WHOLE.includes(field) || (a.length <= LONG && b.length <= LONG)) return `${a} -> ${b}`;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const part = (t: string) => t.slice(Math.max(0, at - 40), at + 200);
  return `(cut: ${a.length} and ${b.length} characters, differing from character ${at}) ...${part(a)}... -> ...${part(b)}...`;
}
/** One line per step that is added, removed or changed. */
export function stepChanges(was: Row[], now: Row[]): string[] {
  const keyed = (list: Row[]) => {
    const seen = new Map<string, number>();
    return new Map(list.map((x) => {
      const base = x.type === "checklist" ? `Checklist Item "${x.id ?? x.text}"` : `${x.type} step`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return [n > 1 ? `${base} ${n}` : base, x];
    }));
  };
  const before = keyed(was);
  const after = keyed(now);
  const out: string[] = [];
  for (const [name, step] of after) {
    const old = before.get(name);
    if (!old) out.push(`added ${name}: ${show(step)}`);
    else if (stable(old) !== stable(step)) {
      const fields = [...new Set([...Object.keys(old), ...Object.keys(step)])].filter((f) => stable(old[f] ?? null) !== stable(step[f] ?? null));
      out.push(`changed ${name}: ${fields.map((f) => `${f}: ${pair(f === "text" ? f : "steps", old[f], step[f])}`).join(", ")}`);
    }
  }
  for (const [name, step] of before) if (!after.has(name)) out.push(`removed ${name}: ${show(step)}`);
  return out;
}
/** "field: old -> new" for each field of a patch. */
const changes = (patch: Row, was: Row): string[] => Object.entries(patch).flatMap(([f, v]) => (f === "steps" ? stepChanges((was[f] ?? []) as Row[], v as Row[]) : [`${f}: ${pair(f, was[f], v)}`]));
/** "field: value" for each field of something new. */
const fieldsOf = (value: Row) => Object.entries(value).filter(([, v]) => v !== null && v !== undefined && stable(v) !== "[]" && v !== "").map(([f, v]) => `${f}: ${short(show(v), f)}`);

/** What moving would do. Nothing is written. */
function plan(source: Side, dest: Side, links: { from: string; to: string }[], asNew: string[], notes: NotWritten[]): Plan {
  const items: Item[] = [];
  const patches: Patch[] = [];
  const matches = matchMetrics(source, dest, links, asNew);
  // A new Metric's slug is not known before it is made: its own slug stands in, so that formulas and widgets can be read.
  const slugs = new Map(matches.filter((m) => !m.unclear && !m.leftOut).map((m) => [m.from.slug as string, (m.to?.slug ?? m.from.slug) as string]));
  const add = (kind: Kind, name: string, status: Item["status"], detail?: string[], patch?: unknown) => {
    items.push({ kind, name, status, ...(detail?.length ? { detail } : {}) });
    if (patch !== undefined) patches.push({ kind, name, patch });
  };

  for (const [kind, mine, theirs] of [["theme", source.themes, dest.themes], ["view design", source.viewDesigns, dest.viewDesigns]] as const) {
    for (const from of mine) {
      const { to, unclear } = byName(theirs, mine, from);
      if (unclear) add(kind, from.name, "unclear", [unclear]);
      else if (to && stable(to.file) === stable(from.file)) add(kind, from.name, "same");
      else {
        const file = (from.file ?? {}) as Row;
        const was = (to?.file ?? {}) as Row;
        const differs = Object.fromEntries(Object.entries(file).filter(([f, v]) => stable(v) !== stable(was[f] ?? null)));
        add(kind, from.name, to ? "changed" : "new", to ? changes(differs, was) : fieldsOf(file), file);
      }
    }
  }
  for (const from of source.workflows) {
    const { to, unclear } = byName(dest.workflows, source.workflows, from);
    const what = `Workflow "${from.name}"`;
    if (unclear) add("workflow", from.name, "unclear", [unclear]);
    else if (!to) {
      const { steps, left } = mergedSteps(from, undefined);
      notes.push(...left.map((why) => ({ what, why })));
      const made = { due_working_days: from.due_working_days, lock_summary: from.lock_summary, steps, asking: from.asking };
      add("workflow", from.name, "new", fieldsOf(made), made);
    } else {
      const { patch, left } = workflowPatch(from, to);
      notes.push(...left.map((why) => ({ what, why })));
      if (Object.keys(patch).length) add("workflow", from.name, "changed", changes(patch, to), patch);
      else add("workflow", from.name, "same");
    }
  }
  for (const { from, to, unclear, leftOut } of matches) {
    const what = `Metric "${from.name}"`;
    if (unclear) add("metric", `${from.name} (${from.slug})`, "unclear", [unclear]);
    else if (leftOut) {
      add("metric", `${from.name} (${from.slug})`, "left out", [leftOut]);
      notes.push({ what, why: leftOut });
    } else if (!to) {
      const fields = metricFields(from);
      if (from.formula) fields.formula = mapFormula(from.formula, slugs) ?? null;
      if (from.total) fields.total_parts = counted(from).map((p) => slugs.get(p.metric) ?? p.metric);
      if (from.workflow) fields.workflow = from.workflow.name;
      if (from.kind === "rating") fields.scale = from.scale;
      add("metric", `${from.name} (${from.slug})`, "new", fieldsOf(fields), fields);
    } else {
      const patch = metricPatch(from, to, slugs, notes);
      const was: Row = { ...metricFields(to), formula: to.formula };
      if (from.workflow && key(from.workflow.name) !== key(to.workflow?.name)) {
        const refused = weakerApproval(to.workflow, from.workflow.name, dest.workflows);
        if (refused) notes.push({ what, why: refused });
        else {
          patch.workflow = from.workflow.name;
          was.workflow = to.workflow?.name;
        }
      }
      const missing = from.total && to.total ? counted(from).filter((p) => slugs.has(p.metric) && !counted(to).some((q) => q.metric === slugs.get(p.metric))) : [];
      if (missing.length) {
        was.total_parts = counted(to).map((p) => p.metric);
        patch.total_parts = [...(was.total_parts as string[]), ...missing.map((p) => slugs.get(p.metric))];
      }
      if (Object.keys(patch).length) add("metric", `${from.name} (${to.slug})`, "changed", changes(patch, was), patch);
      else add("metric", `${from.name} (${to.slug})`, "same");
    }
  }
  for (const from of source.dashboards) {
    const { to, unclear } = byName(dest.dashboards, source.dashboards, from);
    if (unclear) add("dashboard", from.name, "unclear", [unclear]);
    else {
      const widgets = widgetPlan(from, to, slugs, notes);
      if (widgets.extra.length) notes.push({ what: `Dashboard "${from.name}"`, why: `Only on the destination, left as they are (nothing is removed): ${widgets.extra.join(", ")}.` });
      const look = lookPatch(from, to);
      const lines = [
        ...(to ? changes(look, to) : fieldsOf(look)),
        ...widgets.add.map((shape) => `add widget: ${fieldsOf(shape).join(", ")}`),
        ...widgets.change.map((c) => `change widget ${c.title}: ${changes(c.patch, c.was).join(", ")}`),
      ];
      if (!to) add("dashboard", from.name, "new", lines, { look, add: widgets.add });
      else if (lines.length) add("dashboard", from.name, "changed", lines, { look, add: widgets.add, change: widgets.change });
      else add("dashboard", from.name, "same");
    }
  }
  return { items, notWritten: notes, matches, slugs, patches };
}

/** What this move never writes, said every time. */
const NEVER_MOVED = [
  "Not moved by this command: values, people, Submitters, Approvers, owners, Shares, keys, Webhooks, Alerts and settings.",
  "Not written by this command: Hierarchies, Decks, Dashboard, Deck, Widget and Workflow Templates, saved analyses and Analysis Recipes, Retention and Hide from lists. Set these in Ziffr.",
];

/** Runs one write; a refusal is noted in the API's own words and the move goes on. */
async function attempt<T>(notes: NotWritten[], what: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run();
  } catch (e) {
    notes.push({ what, why: (e as Error).message });
    return undefined;
  }
}

/** Patches all at once; refused, field by field, so that one refused field does not keep the others out. */
async function patchEach(api: ZiffrApi, path: string, patch: Row, what: string, notes: NotWritten[]): Promise<void> {
  if (!Object.keys(patch).length) return;
  try {
    await api.patch(path, patch);
  } catch {
    for (const [field, value] of Object.entries(patch)) await attempt(notes, `${what}: ${field}`, () => api.patch(path, { [field]: value }));
  }
}

/** Writes the plan on the destination and answers the slug each source Metric has there. */
async function write(api: ZiffrApi, source: Side, dest: Side, { items, matches }: Plan, notes: NotWritten[]): Promise<Map<string, string>> {
  const status = (kind: Kind, name: string) => items.find((i) => i.kind === kind && i.name === name)?.status;
  for (const [kind, path, mine] of [["theme", "/themes", source.themes], ["view design", "/view-designs", source.viewDesigns]] as const) {
    for (const from of mine) {
      const s = status(kind, from.name);
      if (s === "new" || s === "changed") await attempt(notes, `${kind} "${from.name}"`, () => api.post(path, { file: from.file }));
    }
  }

  const workflows = new Map(dest.workflows.map((w) => [key(w.name), w.id as number]));
  for (const from of source.workflows) {
    const what = `Workflow "${from.name}"`;
    const { to } = byName(dest.workflows, source.workflows, from);
    if (status("workflow", from.name) === "new") {
      const { steps } = mergedSteps(from, undefined);
      const made = await attempt(notes, what, () => api.post<Row>("/workflows", { name: from.name, due_working_days: from.due_working_days, lock_summary: from.lock_summary, steps, asking: from.asking }));
      if (made) workflows.set(key(from.name), made.id);
    } else if (status("workflow", from.name) === "changed") {
      await patchEach(api, `/workflows/${to!.id}`, workflowPatch(from, to!).patch, what, notes);
    }
  }

  // Metrics: a new one is made once every input of its Formula or Total has its slug there.
  const slugs = new Map(matches.filter((m) => m.to && !m.leftOut).map((m) => [m.from.slug as string, m.to!.slug as string]));
  const workflowId = (m: Row) => (m.workflow ? workflows.get(key(m.workflow.name)) : undefined);
  // What is there is changed first, all but formulas: a new Total or Formula is judged by its inputs' units.
  for (const { from, to, leftOut } of matches) {
    if (!to || leftOut) continue;
    const patch = metricPatch(from, to, slugs);
    delete patch.formula;
    await patchEach(api, `/metrics/${encodeURIComponent(to.slug)}`, patch, `Metric "${from.name}"`, notes);
  }
  let waiting = matches.filter((m) => !m.to && !m.unclear && !m.leftOut).map((m) => m.from);
  for (let progress = true; progress && waiting.length; ) {
    progress = false;
    for (const from of [...waiting]) {
      const what = `Metric "${from.name}"`;
      const parts = from.total ? counted(from) : [];
      const formula = from.formula ? mapFormula(from.formula, slugs) : undefined;
      if ((from.formula && formula === undefined) || parts.some((p) => !slugs.has(p.metric))) continue;
      waiting = waiting.filter((m) => m !== from);
      progress = true;
      const fields = metricFields(from);
      for (const f of Object.keys(fields)) if (fields[f] === null) delete fields[f];
      let made: Row | undefined;
      if (from.total) {
        const total: Row = { name: from.name, parts: parts.map((p) => slugs.get(p.metric)!), targets: from.total.targets };
        for (const f of ["description", "calculation_note", "other_names", "decimals", "polarity", "target_min", "target_max"]) if (fields[f] !== undefined) total[f] = fields[f];
        made = await attempt(notes, what, () => api.post<Row>("/totals", total));
        if (made) await patchEach(api, `/metrics/${made.slug}`, metricPatch(from, made, slugs), what, notes);
      } else {
        const { attainment_method, ...input } = fields;
        if (from.kind === "rating") Object.assign(input, { kind: "rating", scale: from.scale });
        if (from.kind === "rating") for (const f of ["unit", "unit_position", "format", "decimals", "aggregation"]) delete input[f];
        if (formula) {
          input.formula = formula;
          // A Derived Metric takes no values, so the API refuses these.
          for (const f of ["sources", "aggregation", "submission_rule", "ask_for_note", "accepts_future_periods"]) delete input[f];
        }
        if (!from.derived && workflowId(from)) input.workflow = workflowId(from);
        made = await attempt(notes, what, () => api.post<Row>("/metrics", input));
        if (made && attainment_method) await patchEach(api, `/metrics/${made.slug}`, { attainment_method }, what, notes);
      }
      if (made) slugs.set(from.slug, made.slug);
    }
  }
  for (const from of waiting) notes.push({ what: `Metric "${from.name}"`, why: "A Metric its Formula or Total uses is not there, or the key cannot see it." });

  for (const { from, to, leftOut } of matches) {
    if (!to || leftOut) continue;
    const what = `Metric "${from.name}"`;
    const path = `/metrics/${encodeURIComponent(to.slug)}`;
    const { formula } = metricPatch(from, to, slugs);
    const patch: Row = formula === undefined ? {} : { formula };
    // Judged against the destination as it was read; this move adds no Approve step, so none appears meanwhile.
    if (from.workflow && key(from.workflow.name) !== key(to.workflow?.name) && workflowId(from) && !weakerApproval(to.workflow, from.workflow.name, dest.workflows)) patch.workflow = workflowId(from);
    await patchEach(api, path, patch, what, notes);
    if (!from.total) continue;
    if (!to.total) {
      notes.push({ what, why: "It is a Total on the source and not on the destination; a Metric is not turned into a Total." });
      continue;
    }
    const add = counted(from).filter((p) => slugs.has(p.metric) && !counted(to).some((q) => q.metric === slugs.get(p.metric))).map((p) => ({ metric: slugs.get(p.metric)! }));
    if (add.length) await attempt(notes, `${what}: parts`, () => api.patch(`${path}/total`, { add }));
    if (counted(to).some((q) => !counted(from).some((p) => slugs.get(p.metric) === q.metric))) notes.push({ what, why: "It adds up a Metric the source's does not; parts are not taken out by this move." });
  }

  for (const from of source.dashboards) {
    const s = status("dashboard", from.name);
    if (s !== "new" && s !== "changed") continue;
    const what = `Dashboard "${from.name}"`;
    let { to } = byName(dest.dashboards, source.dashboards, from);
    const look = lookPatch(from, to);
    const plan = widgetPlan(from, to, slugs, []);
    if (!to) {
      to = await attempt(notes, what, () => api.post<Row>("/dashboards", { name: from.name, ...(from.intro ? { intro: from.intro } : {}) }));
      delete look.intro;
    }
    if (!to) continue;
    const base = `/dashboards/${to.id}`;
    await patchEach(api, base, look, what, notes);
    for (const shape of plan.add) {
      const { x, y, w, h, metrics, section, title, ...rest } = shape;
      const body = rest.view === "section" ? { view: "section", ...(title ? { title } : {}), section } : { ...rest, metrics, ...(title ? { title } : {}) };
      const made = await attempt(notes, `${what}: widget ${rest.view}${title ? ` "${title}"` : ""}`, () => api.post<Row>(`${base}/widgets`, body));
      if (made) await attempt(notes, `${what}: position of widget ${rest.view}`, () => api.patch(`${base}/widgets/${made.id}`, { x, y, w, h }));
    }
    for (const change of plan.change) await patchEach(api, `${base}/widgets/${change.id}`, change.patch, `${what}: widget ${change.title}`, notes);
  }
  return slugs;
}

/** Asks Ziffr's own set-up check whether each moved Metric is on the destination with the same period. */
async function check(api: ZiffrApi, source: Side, slugs: Map<string, string>): Promise<unknown> {
  const moved = source.metrics.filter((m) => slugs.has(m.slug));
  const results: Row[] = [];
  for (let at = 0; at < moved.length; at += 200) {
    const chunk = moved.slice(at, at + 200);
    const file = {
      format: "ziffr.setup/1",
      metrics: chunk.map((m, i) => ({ key: `m${i}`, name: m.name, period: m.period })),
      existing: chunk.map((m, i) => ({ metric: `m${i}`, use: slugs.get(m.slug) })),
    };
    results.push(await api.post<Row>("/setups/check", { file }));
  }
  return { ok: results.every((r) => r.ok), metrics_found: results.reduce((n, r) => n + (r.exists_already?.length ?? 0), 0), problems: results.flatMap((r) => r.problems ?? []), limits: results.flatMap((r) => r.limits ?? []) };
}

async function prepare(ctx: Context, fromName: string, toName: string, choices: Choices) {
  const from = target(ctx.settings, fromName);
  const to = target(ctx.settings, toName);
  const sourceApi = ziffr(from);
  const destApi = ziffr(to);
  if (from.ziffrUrl === to.ziffrUrl && from.ziffrApiKey === to.ziffrApiKey) throw new Error("Both targets are the same Workspace.");
  const notes: NotWritten[] = [];
  const source = await read(sourceApi, from.name, notes);
  const dest = await read(destApi, to.name, notes);
  const links = readLinks(ctx.settings.folder, to.name);
  return { from, to, destApi, source, dest, links, plan: plan(source, dest, links.metrics, choices.asNew ?? [], notes) };
}

/** The preview: what differs, what is unclear and what will not be written. Writes nothing. */
export async function compare(ctx: Context, from: string, to: string, choices: Choices = {}): Promise<Answer> {
  const { plan: p } = await prepare(ctx, from, to, choices);
  return { done: true, message: `Compared ${from} with ${to}. Nothing was changed.`, ...preview(p, to) };
}

/** Every text of an answer as a person can trust it: nothing unseen in it, and none without end. */
export function clean<T>(value: T): T {
  if (typeof value === "string") return visible(value).slice(0, 1000) as T;
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [clean(k), clean(v)])) as T;
  return value;
}

function preview({ items, notWritten }: Plan, to: string): Record<string, unknown> {
  const of = (status: Item["status"]) => items.filter((i) => i.status === status);
  return clean({
    counts: { new: of("new").length, changed: of("changed").length, same: of("same").length, unclear: of("unclear").length, left_out: of("left out").length },
    new: of("new"),
    changed: of("changed"),
    same: of("same").map((i) => `${i.kind} ${i.name}`),
    unclear: of("unclear"),
    left_out: of("left out"),
    ...(of("unclear").length ? { to_settle: `An unclear one is not written. Ask the person which it is, then record it (link-metric ${to} <source slug> <destination slug>) or compare again naming the source slug as new.` } : {}),
    not_written: [...notWritten, ...NEVER_MOVED.map((why) => ({ what: "Everything", why }))],
  });
}

/** What the person reads before the yes: each change with old and new, then what is left out and what to watch. */
function confirmation({ items, notWritten }: Plan): string[] {
  const writes = items.filter((i) => i.status === "new" || i.status === "changed");
  return [
    ...writes.flatMap((i) => [`${i.status}: ${i.kind} ${i.name}`, ...(i.detail ?? []).map((d) => `  ${d}`)]),
    ...items.filter((i) => i.status === "unclear" || i.status === "left out").map((i) => `${i.status}, not written: ${i.kind} ${i.name}`),
    ...notWritten.map((n) => `Note: ${n.what}: ${n.why}`),
    `unchanged: ${items.filter((i) => i.status === "same").length}`,
  ];
}

/** Writes what is new or changed on `to`, after the person's yes to exactly that. Records the links and checks them. */
export async function applyDefinitions(ctx: Context, from: string, to: string, choices: Choices = {}): Promise<Answer> {
  const ready = await prepare(ctx, from, to, choices);
  const { plan: p, source, dest, destApi, links } = ready;
  const writes = p.items.filter((i) => i.status === "new" || i.status === "changed");
  if (writes.length) {
    // The code stands for both Workspaces, which Metric is which, every patch and everything that was read.
    const about = [ready.from.ziffrUrl, ready.to.ziffrUrl, to, [...p.slugs], p.patches, p.notWritten, source, dest];
    const stop = await unanswered(ctx, [question("definitions", `Write these definitions from "${from}" to "${to}" (${ready.to.ziffrUrl})?`, confirmation(p), about)]);
    if (stop) return { ...stop, ...preview(p, to) };
  }
  const notes = [...p.notWritten];
  const slugs = writes.length ? await write(destApi, source, dest, p, notes) : new Map(p.matches.filter((m) => m.to && !m.leftOut).map((m) => [m.from.slug as string, m.to!.slug as string]));
  const metrics = [...links.metrics.filter((l) => !slugs.has(l.from)), ...[...slugs].map(([a, b]) => ({ from: a, to: b }))];
  writeLinks(ctx.settings.folder, { ...links, metrics });
  const setup = await attempt(notes, "Check of the destination (check_setup)", () => check(destApi, source, slugs));
  const feeds = readLinks(ctx.settings.folder, ready.from.name).feeds;
  return {
    done: true,
    message: writes.length ? `Written to ${to}. Read not_written: it is what is still to do.` : "Nothing to write: everything that can be compared is the same or unclear.",
    ...preview({ ...p, notWritten: notes }, to),
    link_file: `links/${to}.json (${metrics.length} Metrics)`,
    ...(setup ? { check_setup: setup } : {}),
    ...(feeds.length ? { feeds_to_propose: feeds } : {}),
  };
}
