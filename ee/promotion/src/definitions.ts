// Promotion (spec 0136): one Workspace's movable parts as definitions that can be compared. A definition holds only the
// left-hand column of the spec: never values, people, Shares or anything that sends. Each part says whether the person
// may see and change it, so a preview can count what is hidden without naming it. The caller has checked the Actor.
import type { Actor } from "@ziffr/core/actor";
import { mayReadItem } from "@ziffr/core/checklist-rules";
import { getGroups, getShares, visibleDashboards, visibleDecks, visibleToPrograms } from "@ziffr/core/access";
import { db } from "@ziffr/core/db";
import { describedDeck } from "@ziffr/core/deck-form";
import { readKeptSlides } from "@ziffr/core/deck-kept-slides";
import { offeredInputIds, formulaInputs } from "@ziffr/core/formula";
import { readOfferedNames } from "@ziffr/core/offered-metrics";
import { offeredIdsOf } from "@ziffr/core/template-offered";
import { seenMetrics } from "@ziffr/core/pack-export";
import { openRows } from "@ziffr/core/sealed-columns";
import { textMetricIds } from "@ziffr/core/slide-text";
import { readTags } from "@ziffr/core/tag-rows";
import { tagSight } from "@ziffr/core/tag-sight";
import type { ChecklistItem, Metric, WidgetSettings } from "@ziffr/core/types";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { openWorkflowRows } from "@ziffr/core/workflow-rows";
import { allRows, getMetrics } from "@ziffr/core/workspace-data";
import type { PromotionKind } from "./kinds";
import { HIDDEN_REF, REF, withRefs, type Lookup } from "./refs";

/** One movable part of one Workspace. */
export type Part = {
  kind: PromotionKind;
  lineage: string;
  id: string;
  name: string;
  /** The definition, field by field. A field of a Widget or a Hierarchy entry is written "<item>/<field>". */
  fields: Record<string, unknown>;
  /** What the items in the field names are called. */
  items: Map<string, string>;
  /** The references of the parts this one needs. */
  needs: Set<string>;
  /** A Workflow's stored step ids, in step order. They stay on the server: they only say which step is which. */
  stepIds?: (string | undefined)[];
  /** Metric ids, in their source, of the Offered Metrics it reads; true where a formula reads one. */
  offered: Map<number, boolean>;
  /** Whether the person may see it. A part that is not seen is only counted. */
  seen: boolean;
  /** Whether it refers to something the person may not see, so it is not compared and never overwritten. */
  covers: boolean;
  /** Why the person may not change it on its own page, when they may not. */
  locked: string | null;
  archived: boolean;
  /** The Metric row, for the rules of a change that can break numbers. */
  metric?: Metric & { total_targets?: unknown };
};

/** One Workspace's parts, by their reference, with the names references are shown by. */
export type Side = { parts: Map<string, Part>; names: Map<string, string> };

/** A side's parts by kind and row id, as a browser names them, each with its reference. */
export const byId = (side: Side): Map<string, [string, Part]> => new Map([...side.parts].map(([ref, p]) => [idKey(p.kind, p.id), [ref, p]]));
/** The key byId files a part under. */
export const idKey = (kind: unknown, id: unknown): string => `${String(kind)} ${String(id)}`;

/** The reference of a part: its kind and lineage. */
export const refOf = (kind: PromotionKind, lineage: string): string => `${REF}${kind}:${lineage}`;

type Row = Record<string, unknown> & { id: number | string; lineage_id: string };

const COLUMNS = {
  metrics: "id, lineage_id, total_targets, workflow_id, hierarchy_cell, hierarchy_item_id, hierarchy_number_id",
  tags: "id, lineage_id",
  hierarchies: "id, lineage_id, name",
  hierarchy_items: "id, lineage_id, hierarchy_id, name",
  hierarchy_numbers: "id, lineage_id, hierarchy_id, name, rule, kind, scale, period, aggregation, format, unit, unit_position, polarity, decimals, tell_leads, removed_at",
  workflows: "id, lineage_id, owner_id, name, config",
  dashboards: "id, lineage_id, owner_id, name, kind, intro, theme_id, font_set, snapshot_every, snapshot_wait_days",
  widgets: "id, lineage_id, owner_id, dashboard_id, saved, title, template, metric_ids, settings, x, y, w, h",
  decks: "id, lineage_id, owner_id, name, document, made, theme_id, footer, font_set",
  team_templates: "id, lineage_id, owner_id, name, description, kind, view, slots, body, w, h",
  themes: "id, lineage_id, name, tokens, slides",
  view_designs: "id, lineage_id, name, body",
} as const;
type Table = keyof typeof COLUMNS;

const rows = (table: Table, workspaceId: string): Promise<Row[]> =>
  allRows<Row>((from, to) => db().from(table).select(COLUMNS[table]).eq("workspace_id", workspaceId).order("id").range(from, to).throwOnError() as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>);

async function related(table: "metric_tags" | "total_parts" | "hierarchy_memberships", columns: string, workspaceId: string): Promise<Record<string, unknown>[]> {
  const order = table === "hierarchy_memberships" ? "id" : table === "metric_tags" ? "metric_id" : "part_id";
  return allRows<Record<string, unknown>>((from, to) => db().from(table).select(columns).eq("workspace_id", workspaceId).order(order).range(from, to).throwOnError() as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>);
}

const blank = (kind: PromotionKind, row: Row, name: string): Part => ({
  kind, lineage: row.lineage_id, id: String(row.id), name, fields: {}, items: new Map(), needs: new Set(), offered: new Map(), seen: true, covers: false, locked: null, archived: false,
});

/** The fields taken from a row as they are. */
const taken = (from: object, keys: readonly string[]): Record<string, unknown> => Object.fromEntries(keys.map((k) => [k, (from as Record<string, unknown>)[k] ?? null]));

type Ids = Map<string, string>;
type Context = {
  actor: Actor;
  seen: Map<number, Metric>;
  side: Side;
  /** Row id to reference, per table that others point at. */
  refs: Record<"metrics" | "tags" | "workflows" | "dashboards" | "themes" | "view_designs", Ids>;
  /** Metric ids of this Workspace. */
  own: Set<number>;
};

/** The reference for a Metric id: an own seen Metric, an Offered Metric by its id in its source, or hidden. */
function metricRef(c: Context, part: Part, id: number): string {
  if (!Number.isSafeInteger(id) || id <= 0) { part.covers = true; return HIDDEN_REF; }
  if (!c.own.has(id)) {
    // Kept only if this person is served it here; checked for all parts at once (coverUnserved).
    part.offered.set(id, part.offered.get(id) ?? false);
    return `${REF}offered:${id}`;
  }
  const ref = c.seen.has(id) ? c.refs.metrics.get(String(id)) : undefined;
  if (!ref) { part.covers = true; return HIDDEN_REF; }
  // A Hierarchy cell belongs to its Hierarchy and is no part to pick.
  if (ref.startsWith(`${REF}metric:`)) part.needs.add(ref);
  return ref;
}

function needed(part: Part, ids: Ids, id: unknown): string | null {
  if (id === null || id === undefined) return null;
  const ref = ids.get(String(id));
  if (!ref) return HIDDEN_REF;
  part.needs.add(ref);
  return ref;
}

const lookup = (c: Context, part: Part): Lookup => ({
  metric: (id) => metricRef(c, part, id),
  dashboard: (id) => needed(part, c.refs.dashboards, id) ?? HIDDEN_REF,
  tag: (id) => needed(part, c.refs.tags, id) ?? HIDDEN_REF,
  // A View Design removed from the Workspace leaves the widget its own copy, so a missing one is no dependency.
  design: (id) => { const ref = c.refs.view_designs.get(String(id)); if (ref) part.needs.add(ref); return ref ?? `${REF}removed`; },
});

const add = (c: Context, part: Part) => {
  const ref = refOf(part.kind, part.lineage);
  c.side.parts.set(ref, part);
  if (part.seen) c.side.names.set(ref, part.name);
};

const refMap = (kind: PromotionKind, list: Row[]): Ids => new Map(list.map((r) => [String(r.id), refOf(kind, r.lineage_id)]));

const METRIC_FIELDS = ["name", "description", "calculation_note", "unit", "unit_position", "format", "decimals", "period", "polarity", "submission_rule", "aggregation", "in_period_aggregation", "attainment_method", "target_min", "target_max", "allowed_min", "allowed_max", "kind", "scale", "accepts_future", "ask_note", "other_names"] as const;

/** A formula with each slug replaced by the reference of the Metric it names. */
function formulaDefinition(c: Context, part: Part, formula: string, bySlug: Map<string, number>): string {
  for (const id of offeredInputIds(formula)) part.offered.set(id, true);
  return formulaInputs(formula).reduce((text, slug) => {
    if (slug.startsWith("offered:") && !/^offered:[1-9][0-9]{0,14}$/.test(slug)) part.covers = true;
    if (slug.startsWith("offered:")) return text.replaceAll(`{${slug}}`, `{${REF}${slug}}`);
    const id = bySlug.get(slug);
    return text.replaceAll(`{${slug}}`, `{${id === undefined ? HIDDEN_REF : metricRef(c, part, id)}}`);
  }, formula);
}

type MetricLinks = { tags: Record<string, unknown>[]; totals: Record<string, unknown>[]; bySlug: Map<string, number>; workflows: Ids };

function metricPart(c: Context, row: Row, m: Metric, links: MetricLinks, editors: Set<number>): Part {
  const part = blank("metric", row, m.name);
  part.metric = { ...m, total_targets: row.total_targets };
  part.seen = c.seen.has(m.id);
  part.archived = Boolean(m.archived_at);
  if (m.owner_id !== c.actor.personId && !editors.has(m.id)) part.locked = "Only the Metric's owner and its Editors change it.";
  if (!part.seen) return part;
  const tags = links.tags.filter((l) => Number(l.metric_id) === m.id).map((l) => needed(part, c.refs.tags, l.tag_id)).sort();
  const parts = links.totals.filter((t) => Number(t.total_id) === m.id).map((t) => ({ metric: metricRef(c, part, Number(t.part_id)), first: t.first_period, last: t.last_period })).sort((a, b) => a.metric.localeCompare(b.metric));
  part.fields = {
    ...taken(m, METRIC_FIELDS),
    sources: [...(m.sources ?? [])].sort(),
    formula: m.formula ? formulaDefinition(c, part, m.formula, links.bySlug) : null,
    total_targets: row.total_targets ?? null,
    total_parts: parts.length ? parts : null,
    tags: tags.length ? tags : null,
    workflow: needed(part, links.workflows, row.workflow_id),
  };
  return part;
}

async function addMetrics(c: Context, all: Row[], metrics: Metric[], workflows: Ids): Promise<void> {
  const ws = c.actor.workspaceId;
  const [tags, totals, shares] = await Promise.all([
    related("metric_tags", "metric_id, tag_id", ws),
    related("total_parts", "total_id, part_id, first_period, last_period", ws),
    getShares(ws, false, c.actor.personId),
  ]);
  const editors = new Set(shares.filter((s) => s.object_type === "metric" && s.user_id === c.actor.personId && s.role === "editor").map((s) => s.object_id));
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const links = { tags, totals, bySlug: new Map(metrics.map((m) => [m.slug, m.id])), workflows };
  for (const row of all) {
    const m = byId.get(Number(row.id));
    if (m && !row.hierarchy_cell) add(c, metricPart(c, row, m, links, editors));
  }
}

async function addTags(c: Context, all: Row[]): Promise<void> {
  const [tags, sight] = await Promise.all([readTags(c.actor.workspaceId), tagSight(c.actor)]);
  const listed = new Set(sight.tags.map((t) => t.id));
  for (const t of tags) {
    const row = all.find((r) => String(r.id) === t.id);
    if (!row) continue;
    const part = blank("tag", row, t.name);
    part.seen = listed.has(t.id) || t.createdBy === c.actor.personId;
    part.fields = { name: t.name };
    add(c, part);
  }
}

type PeopleStep = Record<string, unknown> & { type?: string };

/** A Workflow step without the people, Groups and Webhooks it names: those stay in each Workspace. */
function stepDefinition(step: PeopleStep): PeopleStep {
  return withoutPeople(step) as PeopleStep;
}

const PEOPLE_KEYS = new Set(["approvers", "standIns", "people", "groups", "webhooks", "assignee", "standIn", "readGroup", "addedOn", "id"]);

function withoutPeople(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutPeople);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !PEOPLE_KEYS.has(k)).map(([k, v]) => [k, withoutPeople(v)]));
}

/** A template's own words, without the example Metrics of its slots, which are row ids of this side. The mark of the
 * Offered Metrics it was made from says who may see it, so it stays, as references: each is checked like any Offered
 * Metric a part reads (coverUnserved, offerWarnings), and apply writes the mark back or refuses the template. Only its
 * creator changes it, as for a Workflow. */
function addTemplates(c: Context, list: Row[]): void {
  for (const row of list) {
    const part = blank("template", row, String(row.name));
    if (row.owner_id !== c.actor.personId) part.locked = "Only the template's creator changes it.";
    const ids = offeredIdsOf(row.body);
    for (const id of ids ?? []) part.offered.set(id, part.offered.get(id) ?? false);
    const body = ids ? { ...(row.body as Row), offered: ids.map((id) => `${REF}offered:${id}`).sort() } : row.body;
    const slots = ((row.slots ?? []) as Row[]).map(({ exampleIds: _ids, ...slot }) => slot);
    part.fields = withRefs(taken({ ...row, slots, body }, ["name", "description", "kind", "view", "slots", "body", "w", "h"]), lookup(c, part)) as Record<string, unknown>;
    add(c, part);
  }
}

async function addWorkflows(c: Context, list: Row[]): Promise<void> {
  const groupIds = (await getGroups(c.actor.workspaceId)).filter((g) => g.members.includes(c.actor.personId)).map((g) => g.id);
  const viewer = { id: c.actor.personId, role: c.actor.role, groupIds };
  for (const row of await openWorkflowRows(c.actor.workspaceId, list)) {
    const part = blank("workflow", row, String(row.name));
    const config = (row.config ?? {}) as Record<string, unknown> & { steps?: PeopleStep[] };
    const { steps, ...rest } = config;
    if (row.owner_id !== c.actor.personId) part.locked = "Only the Workflow's owner changes it.";
    // A key reads no other person's Workflow and no Send Snapshot step (api-workflows.ts, spec 0045).
    if (c.actor.viaKey && (row.owner_id !== c.actor.personId || (steps ?? []).some((s) => s.type === "send_snapshot"))) part.covers = true;
    // A Checklist Item's words go only to who may read them (spec 0045). One that may not be read covers the whole
    // Workflow, so it is neither compared nor overwritten, and its words are in no field.
    const readable = (steps ?? []).map((s) => {
      if (s.type !== "checklist" || mayReadItem(s as unknown as ChecklistItem, viewer, String(row.owner_id))) return s;
      part.covers = true;
      const { text: _text, ...wordless } = s;
      return wordless;
    });
    // That an item is read by a Group only is part of what it is; which Group stays in each Workspace.
    const marked = readable.map((s) => (s.type === "checklist" && s.readGroup !== undefined ? { ...stepDefinition(s), restricted: true } : stepDefinition(s)));
    part.stepIds = (steps ?? []).map((s) => (typeof s.id === "string" ? s.id : undefined));
    part.fields = { name: row.name, ...rest, steps: withRefs(marked, lookup(c, part)) };
    add(c, part);
  }
}

/** The Metric ids a widget draws, also those only named inside its text shapes. */
export function widgetIds(row: object & { settings?: unknown; metric_ids?: unknown }): number[] {
  const settings = (row.settings ?? {}) as WidgetSettings;
  const store = (settings.canvas?.document as { store?: Record<string, unknown> } | undefined)?.store ?? {};
  const written = Object.values(store).flatMap((s) => textMetricIds(s as Parameters<typeof textMetricIds>[0]));
  return [...widgetMetricIds((row.metric_ids as number[] | null)?.map(Number) ?? [], settings), ...written];
}

function widgetFields(c: Context, part: Part, row: Row): Record<string, unknown> {
  for (const id of widgetIds(row)) metricRef(c, part, id);
  const look = lookup(c, part);
  return {
    ...taken(row, ["title", "template", "saved", "x", "y", "w", "h"]),
    metrics: ((row.metric_ids as number[] | null) ?? []).map((id) => look.metric(Number(id))),
    settings: withRefs(row.settings ?? {}, look),
  };
}

async function addDashboards(c: Context, list: Row[], widgets: Row[]): Promise<void> {
  const ws = c.actor.workspaceId;
  const roles = new Map((await visibleDashboards(ws, c.actor.personId)).map((d) => [d.id, d.role]));
  const dashboards = await openRows("dashboards", ws, list);
  const tiles = await openRows("widgets", ws, widgets);
  for (const row of dashboards) {
    const part = blank("dashboard", row, String(row.name));
    const role = roles.get(Number(row.id));
    part.seen = Boolean(role);
    if (role === "viewer") part.locked = "You may only view this Dashboard.";
    if (part.seen) {
      part.fields = { ...taken(row, ["name", "kind", "intro", "font_set", "snapshot_every", "snapshot_wait_days"]), theme: needed(part, c.refs.themes, row.theme_id) };
      for (const w of tiles.filter((t) => Number(t.dashboard_id) === Number(row.id))) {
        part.items.set(w.lineage_id, String(w.title || w.template));
        for (const [field, value] of Object.entries(widgetFields(c, part, w))) part.fields[`${w.lineage_id}/${field}`] = value;
      }
    }
    add(c, part);
  }
  // A saved analysis is a saved Widget on no Dashboard, its owner's alone.
  for (const row of tiles.filter((t) => t.saved && t.dashboard_id === null)) {
    const part = blank("analysis", row, String(row.title || "Saved analysis"));
    part.seen = row.owner_id === c.actor.personId;
    if (part.seen) part.fields = widgetFields(c, part, row);
    add(c, part);
  }
}

/** A description without what people type on its slides (headlines and answers, which speak of their own Workspace's
 * numbers): neither compared, previewed nor promoted. The questions stay. */
function wordless(description: NonNullable<ReturnType<typeof describedDeck>>) {
  return { ...description, slides: description.slides.map((s) => ({ ...s, headline: null, answers: s.answers.map((a) => ({ question: a.question, text: "", writtenOn: null })) })) };
}

async function addDecks(c: Context, list: Row[]): Promise<void> {
  const roles = new Map((await visibleDecks(c.actor.workspaceId, c.actor.personId)).map((d) => [d.id, d.role]));
  for (const row of list) {
    // Only decks Ziffr made move; a deck of the old editor is copied as a Deck Template.
    const description = describedDeck(row.document, row.made);
    if (!description) continue;
    const part = blank("deck", row, String(row.name));
    const role = roles.get(Number(row.id));
    part.seen = Boolean(role);
    if (role === "viewer") part.locked = "You may only view this Deck.";
    if (part.seen) {
      // As reading the Deck (readDeck): a hidden slide goes only to its owner and Editors, and a Snapshot Part only to
      // who may open its Snapshot. Otherwise the whole Deck is neither compared nor shown.
      const readable = await readKeptSlides(c.actor, description.slides);
      part.covers = description.slides.some((s) => (role === "viewer" && s.hidden) || (s.type === "snapshot" && !readable.has(s.id)));
      part.fields = { ...taken(row, ["name", "footer", "font_set"]), theme: needed(part, c.refs.themes, row.theme_id), description: withRefs(wordless(description), lookup(c, part)) };
    }
    add(c, part);
  }
}

function addPlain(c: Context, kind: PromotionKind, list: Row[], keys: readonly string[]): void {
  for (const row of list) {
    const part = blank(kind, row, String(row.name));
    part.fields = withRefs(taken(row, keys), lookup(c, part)) as Record<string, unknown>;
    add(c, part);
  }
}

type Places = Record<string, unknown>[];

function itemFields(row: Row, places: Places, items: Map<string, string>): Record<string, unknown> {
  const own = places.filter((p) => String(p.item_id) === String(row.id))
    .map((p) => ({ parent: p.parent_id === null ? null : items.get(String(p.parent_id)) ?? null, from: p.from_month, last: p.last_month }))
    .sort((a, b) => String(a.from).localeCompare(String(b.from)));
  return { name: row.name, places: own };
}

const NUMBER_FIELDS = ["name", "rule", "kind", "scale", "period", "aggregation", "format", "unit", "unit_position", "polarity", "decimals", "tell_leads"] as const;

async function addHierarchies(c: Context, list: Row[], items: Row[], numbers: Row[]): Promise<void> {
  const ws = c.actor.workspaceId;
  const places = await related("hierarchy_memberships", "item_id, parent_id, from_month, last_month", ws);
  const [open, openItems, openNumbers] = await Promise.all([openRows("hierarchies", ws, list), openRows("hierarchy_items", ws, items), openRows("hierarchy_numbers", ws, numbers)]);
  const itemRefs = new Map(openItems.map((i) => [String(i.id), `${REF}item:${i.lineage_id}`]));
  for (const i of openItems) c.side.names.set(`${REF}item:${i.lineage_id}`, String(i.name));
  for (const row of open) {
    const part = blank("hierarchy", row, String(row.name));
    part.fields = { name: row.name };
    const put = (entry: Row, fields: Record<string, unknown>) => {
      part.items.set(entry.lineage_id, String(entry.name));
      for (const [field, value] of Object.entries(fields)) part.fields[`${entry.lineage_id}/${field}`] = value;
    };
    for (const i of openItems.filter((x) => x.hierarchy_id === row.id)) put(i, itemFields(i, places, itemRefs));
    for (const n of openNumbers.filter((x) => x.hierarchy_id === row.id && !x.removed_at)) put(n, taken(n, NUMBER_FIELDS));
    add(c, part);
  }
}

/** Hierarchy cells that widgets may show: a reference made of the item and the number, alike in both Workspaces. */
function cellRefs(metrics: Row[], items: Row[], numbers: Row[]): [string, string][] {
  const item = new Map(items.map((i) => [String(i.id), i.lineage_id]));
  const number = new Map(numbers.map((n) => [String(n.id), n.lineage_id]));
  return metrics.filter((m) => m.hierarchy_cell).map((m) => [String(m.id), `${REF}cell:${item.get(String(m.hierarchy_item_id))}:${number.get(String(m.hierarchy_number_id))}`]);
}

/** Offered Metrics are kept only where this person is served them here; a part that reads any other is covered. */
async function coverUnserved(actor: Actor, side: Side): Promise<void> {
  const parts = [...side.parts.values()].filter((p) => p.seen);
  // Read for a key, nothing another Workspace offers is served (spec 0100 decision 10): every part that reads one is covered.
  const ids = actor.viaKey ? [] : [...new Set(parts.flatMap((p) => [...p.offered.keys()]))];
  const served = new Set<number>();
  for (let from = 0; from < ids.length; from += 200) {
    const names = await readOfferedNames(actor, ids.slice(from, from + 200));
    for (const [id, found] of Object.entries(names)) {
      if (!found) continue;
      served.add(Number(id));
      side.names.set(`${REF}offered:${id}`, found.name);
    }
  }
  for (const part of parts) if ([...part.offered.keys()].some((id) => !served.has(id))) part.covers = true;
}

/** Every movable part of the actor's Workspace, as the actor may see it. The actor is an Owner of the Workspace. */
export async function readSide(actor: Actor): Promise<Side> {
  const ws = actor.workspaceId;
  const tables = Object.keys(COLUMNS) as Table[];
  const read = Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await rows(t, ws)]))) as Record<Table, Row[]>;
  const metrics = await getMetrics(ws);
  // Read for a key, a calculated Metric over offered numbers without Beyond members is hidden too (spec 0104 decision 4),
  // so whatever shows it is covered.
  const programs = actor.viaKey ? await visibleToPrograms(ws, actor.personId, metrics) : null;
  const seen = programs ? new Map(metrics.filter((m) => programs.has(m.id)).map((m) => [m.id, m])) : await seenMetrics(actor);
  const metricRows = new Map(read.metrics.map((r) => [String(r.id), refOf("metric", r.lineage_id)]));
  for (const [id, ref] of cellRefs(read.metrics, read.hierarchy_items, read.hierarchy_numbers)) metricRows.set(id, ref);
  const c: Context = {
    actor, seen, own: new Set(read.metrics.map((m) => Number(m.id))), side: { parts: new Map(), names: new Map() },
    refs: {
      metrics: metricRows, tags: refMap("tag", read.tags), workflows: refMap("workflow", read.workflows),
      dashboards: refMap("dashboard", read.dashboards), themes: refMap("theme", read.themes), view_designs: refMap("view_design", read.view_designs),
    },
  };
  for (const m of seen.values()) {
    const ref = metricRows.get(String(m.id));
    if (ref) c.side.names.set(ref, m.name);
  }
  await addMetrics(c, read.metrics, metrics, c.refs.workflows);
  await addTags(c, read.tags);
  await addHierarchies(c, read.hierarchies, read.hierarchy_items, read.hierarchy_numbers);
  await addWorkflows(c, read.workflows);
  await addDashboards(c, read.dashboards, read.widgets);
  await addDecks(c, read.decks);
  addTemplates(c, read.team_templates);
  addPlain(c, "theme", read.themes, ["name", "tokens", "slides"]);
  addPlain(c, "view_design", read.view_designs, ["name", "body"]);
  await coverUnserved(actor, c.side);
  return c.side;
}
