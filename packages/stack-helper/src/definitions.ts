// Moving a Workspace's definitions from one target's Ziffr to another's (spec 0142 section 3, ticket #3813; GLOSSARY:
// Workspace, Metric, Workflow, Dashboard, Widget, Theme, View Design, Template). It compares the two through the public API and, after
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
type Kind = "theme" | "view design" | "workflow" | "metric" | "dashboard" | TemplateKind;
type TemplateKind = "dashboard template" | "widget template" | "deck template" | "workflow template";

/** Where each family of Templates is listed, read and written; a whole family is read or not at all. */
const TEMPLATE_PATHS = [["dashboard template", "/templates/files"], ["workflow template", "/workflow-templates/files"]] as const;
const templatePath = (kind: string) => TEMPLATE_PATHS[kind === "workflow template" ? 1 : 0];

/** One definition of the source and what would happen to it, with old and new of what changes. `unclear` and `left out`
 * are not written. */
type Item = { kind: Kind; name: string; status: "new" | "changed" | "same" | "unclear" | "left out"; detail?: string[] };

/** Something that could not be written, and why. */
export type NotWritten = { what: string; why: string };

/** Choices of the person: source Metric slugs to be made new although one of the same name is there. */
export type Choices = { asNew?: string[] };

/** What was read of one side. `unread` names the kinds whose list could not be read; a Workflow that alone could not be
 * read (it is someone else's) stays listed, marked `unreadable`. */
type Side = { metrics: Row[]; archived: Row[]; workflows: Row[]; dashboards: Row[]; themes: Row[]; viewDesigns: Row[]; templates: Row[]; unread: Set<Kind> };

/** A read the key may not be allowed to make: then that kind is left out and said so. */
async function readable<T>(what: string, run: () => Promise<T[]>, notes: NotWritten[], failed: () => void): Promise<T[]> {
  try {
    return await run();
  } catch (e) {
    failed();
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
  const unread = new Set<Kind>();
  const kind = <T>(k: Kind, what: string, run: () => Promise<T[]>) => readable(`${what} of ${where}`, run, notes, () => unread.add(k));
  // One Workflow at a time: the list also names those of others, whose details this key may not read.
  const workflows = async () => {
    const rows: Row[] = [];
    for (const w of await api.all<Row>("/workflows")) rows.push(await api.get<Row>(`/workflows/${w.id}`).catch(() => ({ id: w.id, name: w.name, unreadable: true })));
    return rows;
  };
  // A widget's settings leave only through their own endpoint. A refused one stays listed, with the API's words.
  const withSettings = async (list: Row[]) => {
    const dashboards = await details(list, (d) => `/dashboards/${d.id}`);
    for (const d of dashboards) {
      for (const w of (d.widgets ?? []) as Row[]) {
        if (w.view !== "section") w.more = await api.get<Row>(`/dashboards/${d.id}/widget-settings?widget=${w.id}`).catch((e: Error) => ({ unreadable: e.message }));
      }
    }
    return dashboards;
  };
  // Each Template as its file, which names no Metric and no person. These lists are not paged.
  const templates: Row[] = [];
  for (const [family, path] of TEMPLATE_PATHS) {
    templates.push(...(await kind(family, family === "workflow template" ? "Workflow Templates" : "Dashboard, Widget and Deck Templates", async () => {
      const rows: Row[] = [];
      for (const t of ((await api.get<Row>(path)).items ?? []) as Row[]) {
        const file = await api.get<Row>(`${path}/${t.id}`).then((f) => ({ file: f.file, leftOut: f.leftOut }), (e: Error) => ({ unreadable: e.message }));
        rows.push({ kind: `${t.kind} template`, name: t.name, mine: t.mine, ...file });
      }
      return rows;
    })));
  }
  return {
    templates,
    metrics,
    archived,
    workflows: await kind("workflow", "Workflows", workflows),
    dashboards: await kind("dashboard", "Dashboards", async () => withSettings(await api.all<Row>("/dashboards"))),
    themes: await kind("theme", "Themes", async () => {
      const rows = (await api.get<Row>("/themes")).themes as Row[];
      // The pictures a Theme file does not hold. A Ziffr that cannot answer them moves the file alone, and says so.
      for (const t of rows) {
        t.pictures = await api.get<Row>(`/themes/${t.id}/pictures`).catch((e: Error) => {
          notes.push({ what: `Pictures of Theme "${t.name}" of ${where}`, why: `Not moved, they could not be read: ${e.message}` });
          return undefined;
        });
      }
      return rows;
    }),
    viewDesigns: await kind("view design", "View Designs", async () => (await api.get<Row>("/view-designs")).view_designs as Row[]),
    unread,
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

/** Takes out of a patch whatever would loosen a safeguard of a Metric on the destination, and says so. `holds`: its
 * Workflow there holds back Unusual Values judged against the Target (or cannot be read). */
export function keepSafeguards(from: Row, to: Row, patch: Row, what: string, notes: NotWritten[], holds = false): void {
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
  // "Lower is better" turns a Target Series' bound around, past the Approval that judges by it.
  if (holds && typeof patch.polarity === "string" && (patch.polarity === "lower") !== (to.polarity === "lower")) {
    delete patch.polarity;
    notes.push({ what, why: "Its Workflow there holds back values outside the target: the destination's direction (higher or lower is better) stays." });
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
  if (holds) {
    let kept = false;
    for (const [field, wider] of [["target_min", (a: number, b: number) => a < b], ["target_max", (a: number, b: number) => a > b]] as const) {
      const live = to[field] as number | null | undefined;
      const next = patch[field] as number | null | undefined;
      if (live === null || live === undefined || next === undefined || (next !== null && !wider(next, live))) continue;
      delete patch[field];
      kept = true;
    }
    if (kept) notes.push({ what, why: "Its Workflow there holds back values outside the Target: a Target that would be wider or gone stays as on the destination. Change it in Ziffr." });
  }
}

/** Whether the destination Metric's Workflow holds back Unusual Values judged against its Target, or cannot be read. */
function holdsByTarget(to: Row, dest: Side): boolean {
  if (!to.workflow) return false;
  const w = dest.workflows.find((x) => x.id === to.workflow.id);
  if (!w || w.unreadable) return true;
  const steps = (w.steps ?? []) as Row[];
  return steps.some((x) => x.type === "approve" && x.values !== "every") && steps.some((x) => x.type === "check" && x.outside_target === true);
}

/** Why no Workflow of this name can be assigned on the destination, or undefined when exactly one is or will be there. */
function unassignable(name: string, source: Side, dest: Side): string | undefined {
  const named = (side: Side) => side.workflows.filter((w) => key(w.name) === key(name));
  const [there, here] = [named(dest), named(source)];
  if (dest.unread.has("workflow")) return "The Workflows there cannot be read: no Workflow is assigned.";
  if (there.length > 1 || here.length > 1) return `More than one Workflow is named "${name}": none is assigned. Assign it in Ziffr.`;
  if (there[0]?.unreadable) return `The Workflow "${name}" there cannot be read: it is not assigned. Assign it in Ziffr.`;
  if (!there.length && (!here.length || here[0]!.unreadable)) return `No Workflow named "${name}" can be made there: none is assigned.`;
  return undefined;
}

/** What differs of a matched Metric, as a patch; the formula only when every input has its match. */
function metricPatch(from: Row, to: Row, slugs: Map<string, string>, notes: NotWritten[] = [], holds = false): Row {
  const mine = metricFields(from);
  const theirs = metricFields(to);
  const patch: Row = {};
  for (const [f, v] of Object.entries(mine)) if (stable(v) !== stable(theirs[f] ?? null)) patch[f] = v;
  const what = `Metric "${from.name}"`;
  keepSafeguards(from, to, patch, what, notes, holds);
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
    else if (t.type === "remind" && !steps.some((x) => x.type === "remind")) {
      steps.unshift(t);
      left.push("The remind step is only on the destination and stays.");
    }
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
 * Workflow's are the ones it has now. The new one must also lock (values and summary), check, tell and list Checklist
 * Items as the current one does. A Send Snapshot step cannot be read through the API, so it is not compared. */
export function weakerApproval(current: Row | null | undefined, name: string, workflows: Row[]): string | undefined {
  if (!current) return undefined;
  const now = workflows.find((w) => w.id === current.id);
  if (!now || now.unreadable) return "Its Workflow there cannot be read, so it is not moved to another one: assign it in Ziffr.";
  const next = workflows.filter((w) => key(w.name) === key(name));
  // An Approve step that names nobody holds nothing back.
  const approve = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).find((x) => x.type === "approve" && Array.isArray(x.approvers) && x.approvers.length > 0);
  const checks = (w: Row | undefined) => stable(((w?.steps ?? []) as Row[]).filter((x) => x.type === "check"));
  const only = next.length === 1 ? next[0] : undefined;
  const tells = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).filter((x) => x.type === "tell").map(stable);
  const locks = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).some((x) => x.type === "publish" && x.lock === true);
  const items = (w: Row | undefined) => ((w?.steps ?? []) as Row[]).filter((x) => x.type === "checklist").map((x) => stable({ ...x, id: undefined }));
  const lost = [
    locks(now) && !locks(only) && "the lock when publishing",
    now.lock_summary && !only?.lock_summary && "the lock of the summary",
    items(now).some((i) => !items(only).includes(i)) && "a Checklist Item",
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

type WidgetPlan = { add: Row[]; change: { id: number; view: string; title: string; patch: Row; was: Row }[]; extra: string[] };

/** Settings set only in Ziffr that say what a widget draws: without them it is not the same widget. */
const DEFINES = ["panels", "tagSource", "ratingSource", "metricSource", "analysis", "canvas", "canvasSeed", "element"];
const definedBy = (w: Row): string[] => ((w.more?.leftOut ?? []) as string[]).filter((k) => DEFINES.includes(k));

/** A widget in words both sides share: Metric names by destination slug. */
function widgetShape(w: Row, slugs: Map<string, string>): Row | undefined {
  const map = (list: string[]) => (list.every((s) => slugs.has(s)) ? list.map((s) => slugs.get(s)!) : undefined);
  const metrics = map(w.metrics ?? []);
  const sectionMetrics = map(w.section?.metrics ?? []);
  if (!metrics || !sectionMetrics) return undefined;
  // A story's Panels name Metrics too.
  const panels = (w.more?.settings?.panels as Row[] | undefined)?.map((p) => ({ ...p, metrics: map(p.metrics ?? []) }));
  if (panels?.some((p) => !p.metrics)) return undefined;
  const settings: Row = { ...(w.more?.settings ?? {}), ...(panels ? { panels } : {}), ...(w.display ? { display: w.display } : {}), ...(w.numberLook ? { numberLook: w.numberLook } : {}) };
  return {
    view: w.view,
    title: w.title ?? null,
    metrics,
    ...(w.view === "section" ? { section: { line: w.section?.line, folded: w.section?.folded, ...(w.section?.words ? { words: w.section.words } : {}), ...(sectionMetrics.length ? { metrics: sectionMetrics } : {}) } } : {}),
    ...(w.view === "design" && w.more?.design ? { design: w.more.design } : {}),
    ...(Object.keys(settings).length ? { settings } : {}),
    x: w.x, y: w.y, w: w.w, h: w.h,
  };
}

const identity = (slugs: string[]) => new Map(slugs.map((s) => [s, s]));
const slugsOf = (w: Row): string[] => [...(w.metrics ?? []), ...(w.section?.metrics ?? []), ...((w.more?.settings?.panels ?? []) as Row[]).flatMap((p) => (p.metrics ?? []) as string[])];

/** Which widgets to add and change. A widget only on the destination stays and is named. */
function widgetPlan(from: Row, to: Row | undefined, slugs: Map<string, string>, notes: NotWritten[]): WidgetPlan {
  const plan: WidgetPlan = { add: [], change: [], extra: [] };
  const free: Row[] = [...(to?.widgets ?? [])];
  const theirs = (w: Row) => widgetShape(w, identity(slugsOf(w)))!;
  const label = (w: Row) => `${w.view}${w.title ? ` "${w.title}"` : ""}`;
  const rest: { shape: Row; widget: Row }[] = [];
  const take = (w: Row) => free.splice(free.indexOf(w), 1);
  for (const widget of from.widgets as Row[]) {
    const what = `Widget ${label(widget)} on Dashboard "${from.name}"`;
    const shape = widgetShape(widget, slugs);
    if (!shape) {
      notes.push({ what, why: "It draws a Metric that has no match there." });
      continue;
    }
    if (widget.more?.unreadable) notes.push({ what, why: `Its settings could not be read, so they are not moved: ${widget.more.unreadable}` });
    const only = (widget.more?.leftOut ?? []) as string[];
    if (only.length) notes.push({ what, why: `Set only in Ziffr, so not moved: ${only.join(", ")}.` });
    const same = free.find((w) => stable(theirs(w)) === stable(shape));
    if (same) take(same);
    else rest.push({ shape, widget });
  }
  for (const { shape, widget } of rest) {
    const what = `Widget ${label(widget)} on Dashboard "${from.name}"`;
    const near = [
      free.filter((w) => w.view === shape.view && (w.title ?? null) === shape.title && stable(w.metrics) === stable(shape.metrics)),
      free.filter((w) => shape.title !== null && w.view === shape.view && w.title === shape.title),
      free.filter((w) => shape.metrics.length && stable(w.metrics) === stable(shape.metrics)),
    ].find((list) => list.length === 1);
    if (!near) {
      if (definedBy(widget).length) notes.push({ what, why: "What it draws is set only in Ziffr: it is not made there. Add it in Ziffr." });
      else plan.add.push(shape);
      continue;
    }
    const there = near[0]!;
    const was = theirs(there);
    take(there);
    const patch: Row = Object.fromEntries(Object.entries(shape).filter(([k, v]) => stable(v) !== stable(was[k] ?? null)));
    // Settings that all went away are a change too.
    delete patch.settings;
    if (stable(shape.settings ?? {}) !== stable(was.settings ?? {})) patch.settings = shape.settings ?? {};
    // A list of Metrics written over a widget that works out its own would change what it is.
    if (definedBy(widget).length || definedBy(there).length) delete patch.metrics;
    if (widget.more?.unreadable || there.more?.unreadable) {
      delete patch.settings;
      delete patch.design;
      if (there.more?.unreadable) notes.push({ what, why: `Its settings there could not be read, so they are not changed: ${there.more.unreadable}` });
    }
    if (Object.keys(patch).length) plan.change.push({ id: there.id, view: shape.view, title: label(shape), patch, was });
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

/** A Theme's pictures that the source has and the destination lacks or has otherwise. One only the destination has stays. */
function picturePatch(from: Row, to: Row | undefined): Row {
  return Object.fromEntries(["logo", "background"].filter((k) => from.pictures?.[k] && from.pictures[k] !== to?.pictures?.[k]).map((k) => [k, from.pictures[k]]));
}

/** The parts of a Total that are still counted, by slug. */
const counted = (m: Row) => ((m.total?.parts ?? []) as Row[]).filter((p) => !p.until);

/** What is written for one item. A Metric's patch also says whose it is: the source slug, and the destination slug where it is a change. */
type Ref = { from: string; to?: string; status: Item["status"] };
type Patch = { kind: Kind; name: string; patch: unknown; ref?: Ref };
type Plan = { items: Item[]; notWritten: NotWritten[]; matches: MetricMatch[]; slugs: Map<string, string>; patches: Patch[] };

/** A value as a person reads it in the preview, cut when long. */
function show(value: unknown): string {
  const text = value === undefined || value === null || value === "" ? "none" : typeof value === "string" ? `"${value}"` : stable(value);
  return text;
}
const LONG = 300;
/** Fields a person must see whole before a yes. */
const WHOLE = ["steps", "lock_summary", "sources", "allowed_min", "allowed_max", "formula", "approvers", "settings"];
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
const changes = (patch: Row, was: Row): string[] => Object.entries(patch).flatMap(([f, v]) => (f === "steps" && Array.isArray(v) ? stepChanges((was[f] ?? []) as Row[], v as Row[]) : [`${f}: ${pair(f, was[f], v)}`]));
/** "field: value" for each field of something new. */
const fieldsOf = (value: Row) => Object.entries(value).filter(([, v]) => v !== null && v !== undefined && stable(v) !== "[]" && v !== "").map(([f, v]) => `${f}: ${short(show(v), f)}`);

/** What moving would do. Nothing is written. */
function plan(source: Side, dest: Side, links: { from: string; to: string }[], asNew: string[], notes: NotWritten[]): Plan {
  const items: Item[] = [];
  const patches: Patch[] = [];
  const matches = matchMetrics(source, dest, links, asNew);
  // A new Metric's slug is not known before it is made. What stands in for it can be no Metric's slug (":" is in none),
  // so it is never taken for a live Metric of the same slug.
  const slugs = new Map(matches.filter((m) => !m.unclear && !m.leftOut).map((m) => [m.from.slug as string, (m.to?.slug ?? `new:${m.from.slug}`) as string]));
  const names = new Map(source.metrics.map((m) => [m.slug as string, m.name as string]));
  const spoken = (line: string) => line.replace(/\{new:([a-z0-9-]+)\}|new:([a-z0-9-]+)/g, (whole, a?: string, b?: string) => (names.has(a ?? b!) ? `the new Metric ${names.get(a ?? b!)}` : whole));
  const add = (kind: Kind, name: string, status: Item["status"], detail?: string[], patch?: unknown, ref?: Pick<Ref, "from" | "to">) => {
    items.push({ kind, name, status, ...(detail?.length ? { detail: detail.map(spoken) } : {}) });
    if (patch !== undefined) patches.push({ kind, name, patch, ...(ref ? { ref: { ...ref, status } } : {}) });
  };

  for (const [kind, mine, theirs] of [["theme", source.themes, dest.themes], ["view design", source.viewDesigns, dest.viewDesigns]] as const) {
    for (const from of mine) {
      const { to, unclear } = byName(theirs, mine, from);
      if (dest.unread.has(kind)) add(kind, from.name, "unclear", ["This kind cannot be read there: nothing of it is written."]);
      else if (unclear) add(kind, from.name, "unclear", [unclear]);
      else if (to && stable(to.file) === stable(from.file) && !Object.keys(picturePatch(from, to)).length) add(kind, from.name, "same");
      else {
        const file = (from.file ?? {}) as Row;
        const was = (to?.file ?? {}) as Row;
        // The file replaces the one there, so a field only the destination has is lost and is listed too.
        const fields = [...new Set([...Object.keys(file), ...Object.keys(was)])];
        const differs = Object.fromEntries(fields.filter((f) => stable(file[f] ?? null) !== stable(was[f] ?? null)).map((f) => [f, file[f]]));
        const pictures = picturePatch(from, to);
        // Named without their bytes: the person is shown which pictures are written.
        const shown = Object.keys(pictures).map((k) => (k === "logo" ? "logo" : "background picture"));
        add(kind, from.name, to ? "changed" : "new", [...(to ? changes(differs, was) : fieldsOf(file)), ...shown], file);
      }
    }
  }
  for (const from of source.workflows) {
    const { to, unclear } = byName(dest.workflows, source.workflows, from);
    const what = `Workflow "${from.name}"`;
    if (dest.unread.has("workflow")) add("workflow", from.name, "unclear", ["The Workflows there cannot be read: none is written."]);
    else if (from.unreadable) add("workflow", from.name, "unclear", ["Its details cannot be read on the source (it may be someone else's): not moved."]);
    else if (unclear) add("workflow", from.name, "unclear", [unclear]);
    else if (to?.unreadable) add("workflow", from.name, "unclear", ["The Workflow of this name there cannot be read (it may be someone else's): not written."]);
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
      if (from.workflow && !from.derived) {
        const why = unassignable(from.workflow.name, source, dest);
        if (why) notes.push({ what, why });
        else fields.workflow = from.workflow.name;
      }
      if (from.kind === "rating") fields.scale = from.scale;
      add("metric", `${from.name} (${from.slug})`, "new", fieldsOf(fields), fields, { from: from.slug });
    } else {
      const patch = metricPatch(from, to, slugs, notes, holdsByTarget(to, dest));
      const was: Row = { ...metricFields(to), formula: to.formula };
      if (from.workflow && key(from.workflow.name) !== key(to.workflow?.name)) {
        const refused = unassignable(from.workflow.name, source, dest) ?? weakerApproval(to.workflow, from.workflow.name, dest.workflows);
        if (refused) notes.push({ what, why: refused });
        else {
          if (to.workflow) notes.push({ what, why: "A Send Snapshot step cannot be read through the API, so it was not compared between the two Workflows: check it in Ziffr." });
          patch.workflow = from.workflow.name;
          was.workflow = to.workflow?.name;
        }
      }
      const missing = from.total && to.total ? counted(from).filter((p) => slugs.has(p.metric) && !counted(to).some((q) => q.metric === slugs.get(p.metric))) : [];
      if (missing.length) {
        was.total_parts = counted(to).map((p) => p.metric);
        patch.total_parts = [...(was.total_parts as string[]), ...missing.map((p) => slugs.get(p.metric))];
      }
      if (Object.keys(patch).length) add("metric", `${from.name} (${to.slug})`, "changed", changes(patch, was), patch, { from: from.slug, to: to.slug });
      else add("metric", `${from.name} (${to.slug})`, "same");
    }
  }
  for (const from of source.dashboards) {
    const { to, unclear } = byName(dest.dashboards, source.dashboards, from);
    if (dest.unread.has("dashboard")) add("dashboard", from.name, "unclear", ["The Dashboards there cannot be read: none is written."]);
    else if (unclear) add("dashboard", from.name, "unclear", [unclear]);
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
  for (const from of source.templates) {
    const kind = from.kind as TemplateKind;
    const what = `${kind} "${from.name}"`;
    const named = (t: Row) => t.kind === from.kind && key(t.name) === key(from.name);
    const there = dest.templates.filter(named);
    const mine = there.filter((t) => t.mine);
    const to = mine[0];
    const identical = (t: Row) => !t.unreadable && stable(t.file) === stable(from.file);
    // What a file does not carry is said for every Template that has some.
    if (from.leftOut?.length) notes.push({ what, why: `Not in its file, so not moved: ${from.leftOut.join(" ")}` });
    // Writing replaces what is there. "Its ..." (Theme, Fonts) is kept by the API; anything else would be lost.
    const lost = ((to?.leftOut ?? []) as string[]).filter((l) => !l.startsWith("Its "));
    const leave = (status: "unclear" | "left out", why: string) => {
      add(kind, from.name, status, [why]);
      notes.push({ what, why });
    };
    if (dest.unread.has(templatePath(kind)[0])) add(kind, from.name, "unclear", ["This kind cannot be read there: nothing of it is written."]);
    else if (from.unreadable) leave("left out", `It could not be read on the source: ${from.unreadable}`);
    else if (source.templates.filter(named).length > 1 || mine.length > 1) add(kind, from.name, "unclear", ["More than one Template of this kind has this name. Rename them in Ziffr so that each name is there once."]);
    else if (to ? identical(to) : there.some(identical)) add(kind, from.name, "same");
    else if (!to && there.length) add(kind, from.name, "unclear", ["A Template of this name there is someone else's, and writing would add a second one. Rename one in Ziffr."]);
    else if (to?.unreadable) leave("unclear", `The Template there could not be read, so it is not replaced: ${to.unreadable}`);
    else if (lost.length) leave("left out", `The Template there holds what a file cannot carry, and writing would take it away: ${lost.join(" ")} Change it in Ziffr.`);
    else {
      const file = (from.file ?? {}) as Row;
      const was = (to?.file ?? {}) as Row;
      const fields = [...new Set([...Object.keys(file), ...Object.keys(was)])];
      const differs = Object.fromEntries(fields.filter((f) => stable(file[f] ?? null) !== stable(was[f] ?? null)).map((f) => [f, file[f]]));
      add(kind, from.name, to ? "changed" : "new", to ? changes(differs, was) : fieldsOf(file), file);
    }
  }
  return { items, notWritten: notes, matches, slugs, patches };
}

/** What this move never writes, said every time. */
const NEVER_MOVED = [
  "Not moved by this command: values, people, Submitters, Approvers, owners, Shares, keys, Webhooks, Alerts and settings.",
  "Not written by this command: Hierarchies, Decks, saved analyses and Analysis Recipes, Retention and Hide from lists. Set these in Ziffr.",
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

/** Changes one widget: what it draws through its settings, where it sits (and all of a section) through the widget. */
async function writeChange(api: ZiffrApi, base: string, change: WidgetPlan["change"][number], what: string, notes: NotWritten[]): Promise<void> {
  const path = `${base}/widgets/${change.id}`;
  if (change.view === "section") return patchEach(api, path, change.patch, what, notes);
  const { view, metrics, design, settings, title, ...rest } = change.patch;
  const content: Row = Object.fromEntries(Object.entries({ view, metrics, design, title }).filter(([, v]) => v !== undefined));
  if (settings || view !== undefined) {
    const was = (change.was.settings ?? {}) as Row;
    const now = (settings ?? change.was.settings ?? {}) as Row;
    // A new view starts from its own defaults, so it is told all of them; otherwise what differs, null to remove.
    const names = view !== undefined ? Object.keys(now) : [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => stable(was[k] ?? null) !== stable(now[k] ?? null));
    content.settings = Object.fromEntries(names.map((k) => [k, now[k] ?? null]));
  }
  if (Object.keys(content).length) await attempt(notes, what, () => api.post(`${base}/widget-settings`, { widget: change.id, ...content }));
  await patchEach(api, path, rest, what, notes);
}

/** Writes the plan on the destination and answers the slug each source Metric has there. */
async function write(api: ZiffrApi, source: Side, dest: Side, { items, matches, patches }: Plan, notes: NotWritten[]): Promise<Map<string, string>> {
  const status = (kind: Kind, name: string) => items.find((i) => i.kind === kind && i.name === name)?.status;
  // A Metric is written only where the plan marked it new or changed, and only with the fields the person was shown.
  const planned = (from: Row, to?: Row) => patches.find((p) => p.kind === "metric" && p.ref?.from === from.slug && p.ref?.to === to?.slug && p.ref?.status === (to ? "changed" : "new"))?.patch as Row | undefined;
  for (const [kind, path, mine] of [["theme", "/themes", source.themes], ["view design", "/view-designs", source.viewDesigns]] as const) {
    for (const from of mine) {
      const s = status(kind, from.name);
      if (s !== "new" && s !== "changed") continue;
      const made = await attempt(notes, `${kind} "${from.name}"`, () => api.post<Row>(path, { file: from.file }));
      if (kind !== "theme" || !made) continue;
      const pictures = picturePatch(from, byName(dest.themes, mine, from).to);
      if (Object.keys(pictures).length) await attempt(notes, `Pictures of Theme "${from.name}"`, () => api.post(`/themes/${made.id}/pictures`, pictures));
    }
  }

  // Only a name that is there once, and readable, stands for a Workflow.
  const once = dest.workflows.filter((w) => !w.unreadable && dest.workflows.filter((x) => key(x.name) === key(w.name)).length === 1);
  const workflows = new Map(once.map((w) => [key(w.name), w.id as number]));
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
  const workflowId = (m: Row, what: string) => {
    const id = workflows.get(key(m.workflow.name));
    if (!id) notes.push({ what, why: `The Workflow "${m.workflow.name}" was not made, so it is not assigned: assign it in Ziffr.` });
    return id;
  };
  // What is there is changed first, all but formulas: a new Total or Formula is judged by its inputs' units.
  for (const { from, to, leftOut } of matches) {
    if (!to || leftOut) continue;
    // Formula, Workflow and Total parts are written later, once every Metric they name exists.
    const patch = Object.fromEntries(Object.entries(planned(from, to) ?? {}).filter(([field]) => !["formula", "workflow", "total_parts"].includes(field)));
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
      const workflow = planned(from)?.workflow ? workflowId(from, what) : undefined;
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
        if (workflow) input.workflow = workflow;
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
    const shown = planned(from, to) ?? {};
    const formula = "formula" in shown ? mapFormula(from.formula, slugs) : undefined;
    const patch: Row = formula === undefined ? {} : { formula };
    if ("formula" in shown && formula === undefined) notes.push({ what, why: "Its Formula uses a Metric that was not made: the Formula is not written." });
    const workflow = shown.workflow ? workflowId(from, what) : undefined;
    if (workflow) patch.workflow = workflow;
    await patchEach(api, path, patch, what, notes);
    if (!from.total) continue;
    if (!to.total) {
      notes.push({ what, why: "It is a Total on the source and not on the destination; a Metric is not turned into a Total." });
      continue;
    }
    const add = !("total_parts" in shown) ? [] : counted(from).filter((p) => slugs.has(p.metric) && !counted(to).some((q) => q.metric === slugs.get(p.metric))).map((p) => ({ metric: slugs.get(p.metric)! }));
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
      const named = title ? { title } : {};
      // A section has no settings of its own; every other widget is made where its settings can be said.
      const made = await attempt(notes, `${what}: widget ${rest.view}${title ? ` "${title}"` : ""}`, () =>
        rest.view === "section"
          ? api.post<Row>(`${base}/widgets`, { view: "section", ...named, section })
          : api.post<Row>(`${base}/widget-settings`, { ...rest, ...(metrics.length ? { metrics } : {}), ...named }),
      );
      if (made) await attempt(notes, `${what}: position of widget ${rest.view}`, () => api.patch(`${base}/widgets/${made.id}`, { x, y, w, h }));
    }
    for (const change of plan.change) await writeChange(api, base, change, `${what}: widget ${change.title}`, notes);
  }
  // Templates come last: a file may hold a View Design, which is then there already.
  for (const from of source.templates) {
    const s = status(from.kind as Kind, from.name);
    if (s === "new" || s === "changed") await attempt(notes, `${from.kind} "${from.name}"`, () => api.post(templatePath(from.kind)[1], { file: from.file }));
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
  // The code stands for both Workspaces, which Metric is which, every patch and everything that was read.
  const ask = (r: Awaited<ReturnType<typeof prepare>>) =>
    question("definitions", `Write these definitions from "${from}" to "${to}" (${r.to.ziffrUrl})?`, confirmation(r.plan), [r.from.ziffrUrl, r.to.ziffrUrl, to, [...r.plan.slugs], r.plan.patches, r.plan.notWritten, r.source, r.dest]);
  const writesOf = (r: Awaited<ReturnType<typeof prepare>>) => r.plan.items.filter((i) => i.status === "new" || i.status === "changed");
  let ready = await prepare(ctx, from, to, choices);
  for (let round = 0; writesOf(ready).length; round++) {
    const asked = ask(ready);
    const stop = await unanswered(ctx, [asked]);
    if (stop) return { ...stop, ...preview(ready.plan, to) };
    // The person may have taken a while: what is written is what is there now, and only if it still is what they saw.
    ready = await prepare(ctx, from, to, choices);
    if (ask(ready).code === asked.code) break;
    if (round === 2) return { done: false, message: "Nothing was changed: the Workspaces kept changing while you were asked. Try again when nobody else is changing them.", ...preview(ready.plan, to) };
  }
  const { plan: p, source, dest, destApi, links } = ready;
  const writes = writesOf(ready);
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
