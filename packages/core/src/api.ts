// What a program reads and does through the API with an Access Key (spec 0002, GLOSSARY: Access Key). Each function
// takes a KeyActor (or a person's Actor, for tests and tools), checks its scope, and returns only what the key's
// creator sees, in plain shapes made for programs: no contact details, no internal rows.
import { shownProvisional } from "./provisional";
import { valueNotesForPrograms, type ApiValueNote } from "./api-value-notes";
import { choiceOf } from "./metric-choices";
import type { PeriodChoice } from "./types";
import { currentForecasts } from "./forecast-values";
import { scaleOf } from "./rating-scale";
import { ASK_NOTE_DEFAULT, type AskNote } from "./ask-note";
import { apiAllowedRange, type ApiAllowedRange } from "./allowed-range-view";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { isPeriodWord } from "./period-words";
import { wordedPeriod } from "./worded-period";
import { forecastApprovalThreads, getGroups, peopleFor, systemTextFor, threadReader, visibleToPrograms, withoutHeldFigures } from "./access";
import { inCondensed, partOfCondensed, valueOfParts, type CondensedPoint } from "./condensed-parts";
import { condensedFor } from "./condensed-values";
import { restsOnTotal } from "./totals";
import { readParts, totalParts, unapprovedTotals } from "./total-parts";
import { db } from "./db";
import { isHidden, listable } from "./hidden-filter";
import { formulaInputs } from "./formula";
import { metricIdsWithTags, metricTagNames, visibleTags } from "./tag-sight";
import { normaliseTagName, tagKey } from "./tag-names";
import { retentionForApi, type ApiRetention } from "./retention-words";
import { openRows } from "./sealed-columns";
import { workflowFacts, type ApiMetricWorkflow, type ApiNextAsked, type ApiNextDue } from "./api-metric-workflow";
import { linkTo } from "./deliveries";
import { recordView } from "./usage";
import { buildSeries, getBreakdowns, getForecastSeries, getLatestObservations, getSeriesValues, withInputs, formulaTargets, heldPeriods, getOrdinaryMetrics, getMetrics } from "./workspace-data";
import { attainment, targetFor } from "./compare";
import { attainmentMethodOf } from "./workspace-settings";
import { listRows, type ListedRow } from "./breakdown-parts";
import type { Action, BreakdownRow, Metric } from "./types";
import { otherNamesFrom } from "./other-names";
import { yearStartOf } from "./fiscal-year";
import { workspaceToday } from "./workspace-clock";

/** At most this many items in one page of a list. */
export const MAX_PAGE = 100;

/** One page of a list: the items, and where to continue after (null on the last page). */
export type Page<T, C = number> = { items: T[]; next: C | null };

/** A Metric as a program sees it in a list or on its own. */
export type ApiMetric = Pick<Metric, "slug" | "name" | "description" | "period" | "format" | "unit" | "unit_position" | "decimals" | "polarity" | "aggregation" | "target_min" | "target_max" | "attainment_method" | "sources"> & {
  /** How it is calculated (GLOSSARY: Calculation Note); empty where nothing is written. */
  calculation_note: string;
  /** The other words it is known by (GLOSSARY: Other Name); empty where it has none. */
  other_names: string[];
  /** **Ask for a note** (spec 0064): when it asks for a Value Note after only a number came in; null for a Derived
   * Metric or Total, which nobody sends values. */
  ask_for_note: AskNote | null;
  /** It takes values for periods not yet begun, its forecasts (GLOSSARY: Forecast). */
  accepts_future_periods: boolean;
  /** How a period's value is made from several values, as the Metric's page offers it (GLOSSARY: Submission Rule). */
  submission_rule: PeriodChoice;
  derived: boolean; archived: boolean; tags: string[];
  /** Hidden from lists (GLOSSARY: Hidden Metric; spec 0119): a display setting only, read-only for programs. It never changes who may see the Metric. */
  hidden: boolean;
  /** "number" (every Metric made before) or "rating" (spec 0122): a Rating's values are Steps of its `scale`. */
  kind: "number" | "rating";
  /** A Rating's Scale: its Steps in order, each `{ label, value }` (value null: "Not applicable"); null for a Number. */
  scale: { label: string; value: number | null }[] | null;
  /** Its Allowed range (GLOSSARY: Allowed range): the status always, the numbers only for a key that may read values; left out while the range is off. */
  allowed_range?: ApiAllowedRange;
} & ApiRetention;

/** A Metric in the shape programs see it. `stored` is the row's Retention columns and its Other Names, opened
 * (normalizeMetric drops them from the Metric): without them they read as none. A program sees the Retention setting and
 * its first day only (spec 0033). */
export const toApi = (m: Metric, stored?: StoredColumns | null, tags: string[] = []): ApiMetric => ({
  slug: m.slug, name: m.name, description: m.description, calculation_note: m.calculation_note ?? "", other_names: otherNamesFrom(stored?.other_names), period: m.period, format: m.format, unit: m.unit, unit_position: m.unit_position,
  decimals: m.decimals, polarity: m.polarity, aggregation: m.aggregation, submission_rule: choiceOf(m), target_min: m.target_min, target_max: m.target_max,
  attainment_method: m.attainment_method ?? null, sources: [...(m.sources ?? [])], derived: Boolean(m.formula),
  ask_for_note: m.formula || m.total ? null : (m.ask_note ?? ASK_NOTE_DEFAULT),
  accepts_future_periods: m.accepts_future === true,
  archived: Boolean(m.archived_at), tags, hidden: isHidden(m), kind: m.kind === "rating" ? "rating" : "number", scale: m.kind === "rating" ? scaleOf(m.scale) : null, ...retentionForApi(stored?.retention, stored?.retention_pending),
});

/** The columns of a stored Metric row that the loaded Metric does not carry. */
type StoredColumns = { retention?: unknown; retention_pending?: unknown; other_names?: unknown };

/** Those columns of Metrics the caller has already checked the actor sees, by id, the sealed names opened. */
async function storedColumns(ws: string, ids: readonly number[]): Promise<Map<number, StoredColumns>> {
  if (!ids.length) return new Map();
  const { data } = await db().from("metrics").select("id, retention, retention_pending, other_names").eq("workspace_id", ws).in("id", [...ids]);
  return new Map((await openRows("metrics", ws, data)).map((r) => [r.id as number, r]));
}

/** The key's creator as a person's Actor (spec 0038): what the Tag functions take, with the role as it is now; defined in actor.ts, the one place. */
export { creatorOf };

/** At most this many `tag` filters in one request, as many Tags as a Metric carries. */
export const TAG_FILTERS_MAX = 10;

/** The Metrics the key's creator sees, in a stable order (by id), one page after `after` (scope metrics:read): those
 * in use, or with `archived` only the Archived Metrics (GLOSSARY: Archived Metric), which are listed only when asked.
 * With `tags`, only the Metrics that carry every one of those Tags (GLOSSARY: Tag): a word that is not a Tag the creator
 * sees matches nothing, whatever else the Workspace holds. Each Metric lists its Tags (those the creator sees, sorted).
 * Hidden Metrics (spec 0119) are left out through `listable` unless `includeHidden`; `hidden_left_out` counts them. */
export async function listMetrics(actor: Actor | KeyActor, page: { after?: number | null; limit: number; archived?: boolean; tags?: string[]; includeHidden?: boolean; includeCells?: boolean }): Promise<Page<ApiMetric> & { hidden_left_out: number }> {
  assertScope(actor, "metrics:read");
  const limit = clampLimit(page.limit);
  const after = Number.isInteger(page.after) ? (page.after as number) : 0;
  // Hierarchy cells come only when asked (spec 0131): a Hierarchy makes thousands.
  const metrics = await (page.includeCells === true ? getMetrics : getOrdinaryMetrics)(actor.workspaceId);
  const visible = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
  const archived = page.archived === true;
  // The filter is untrusted text, compared in memory over the Tags the creator sees: never a query filter.
  const asked = [...new Set((page.tags ?? []).slice(0, TAG_FILTERS_MAX).map(normaliseTagName).map(tagKey))];
  const tagged = asked.length ? new Set(await metricIdsWithTags(creatorOf(actor), asked, page.includeCells === true)) : null;
  // What the key's creator sees and asked for; hidden ones are left out unless asked (a display setting, never a permission:
  // `include_hidden` brings back only Metrics they already see), and counted over the whole answer, not one page.
  const asked_for = metrics.filter((m) => visible.has(m.id) && Boolean(m.archived_at) === archived && (!tagged || tagged.has(m.id)));
  const shown = page.includeHidden === true ? asked_for : listable(asked_for);
  const rest = shown.filter((m) => m.id > after).sort((a, b) => a.id - b.id);
  const items = rest.slice(0, limit);
  const [stored, names] = await Promise.all([storedColumns(actor.workspaceId, items.map((m) => m.id)), metricTagNames(creatorOf(actor), items.map((m) => m.id))]);
  const mayRead = mayReadRange(actor);
  return { items: items.map((m) => ({ ...toApi(m, stored.get(m.id), names.get(m.id)), ...apiAllowedRange(m, mayRead) })), next: rest.length > limit ? items[items.length - 1].id : null, hidden_left_out: asked_for.length - shown.length };
}

/** A Tag as a program sees it: its name and how many Metrics the key's creator sees it on, in use and archived. */
export type ApiTag = { name: string; metrics: number; archived: number };

/** The Tags the key's creator sees (scope metrics:read), by name: a Tag is listed only through a Metric they may see, and
 * counts only those, so a name never tells that a private Metric exists. At most 200 (a Workspace's limit): no paging. */
export async function listTags(actor: Actor | KeyActor): Promise<ApiTag[]> {
  assertScope(actor, "metrics:read");
  return (await visibleTags(creatorOf(actor))).map((t) => ({ name: t.name, metrics: t.metrics - t.archived, archived: t.archived })).sort((x, y) => tagKey(x.name).localeCompare(tagKey(y.name)));
}

/** A period start as the database reads it: a real day, written YYYY-MM-DD. */
const isDay = (s: string | null | undefined): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

const clampLimit = (limit: number) => Math.min(Math.max(Math.trunc(limit) || 1, 1), MAX_PAGE);

/** The Metric with this slug if the key's creator sees it. A Metric of another workspace, a hidden one and a missing
 * one are all Forbidden, so a key cannot tell them apart. */
async function visibleMetric(actor: Actor | KeyActor, slug: string): Promise<{ metric: Metric; metrics: Metric[] }> {
  const metrics = await getOrdinaryMetrics(actor.workspaceId, { slugs: [slug] });
  const metric = metrics.find((m) => m.slug === slug);
  if (!metric || !(await visibleToPrograms(actor.workspaceId, actor.personId, metrics)).has(metric.id)) throw new Forbidden();
  return { metric, metrics };
}

/** One Metric as a program sees it on its own: its description, its Workflow and the next day a value is due (ticket #612). */
export type ApiMetricDetail = ApiMetric & {
  url: string; workflow: ApiMetricWorkflow | null; next_due: ApiNextDue | null; next_asked: ApiNextAsked | null;
  /** A Derived Metric's formula, by its inputs' slugs, only when the key's creator sees every one of its inputs: else
   * null, so a formula never names a Metric they may not see (ticket #619). */
  formula: string | null;
  /** Only for a Total (GLOSSARY: Total): where its target comes from, whether its owner opened it, and whether its
   * values leave out periods for this key's creator. No program makes, changes, opens or closes one. */
  total?: { targets: "own" | "parts"; open: boolean; periods_withheld: boolean };
  /** On the answer to creating a Derived Metric: what was chosen where the caller left a field out, in plain words. */
  defaults?: string[];
  /** On the answer to creating a Metric with `tags` that the Workspace's limit refused: the words left out. The Metric was made. */
  tags_left_out?: string[];
  /** On the answer to creating a Metric: what happened about the first message of each person and Feed named as its
   * Submitters. Empty: nobody. */
  first_messages?: ApiFirstMessage[];
};

/** What happened about one Submitter's first message when a Metric was made (GLOSSARY: Prompt). `words` says it as a fact. */
export type ApiFirstMessage = { person_id: string; state: "sent" | "waiting" | "not_sent" | "limit" | "feed"; words: string };

/** What deleting a Metric in Ziffr would do, as a key reads it: asking deletes nothing. `url` is the Metric's page,
 * where its Metric Owner deletes it. */
export type ApiMetricDeletion = {
  metric: string; name: string; url: string;
  /** What deleting would do, or that the key's creator cannot, in words. */
  summary: string;
  /** What must change first; empty: nothing stands in the way. */
  in_the_way: string[];
  /** What the owner is asked to agree to while deleting. */
  also_changes: string[];
};

// What a Derived Metric's description adds: its formula for someone who sees all the Metrics it is made of, else null,
// and for a Total (whose formula only names its parts for the core's own rules: none anyone wrote) what it is instead.
async function calculated(actor: Actor | KeyActor, metric: Metric): Promise<Pick<ApiMetricDetail, "formula" | "total">> {
  if (!metric.formula) return { formula: null };
  const metrics = await getOrdinaryMetrics(actor.workspaceId, { ids: [metric.id] });
  const seen = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
  const loaded = metrics.find((m) => m.id === metric.id);
  if (loaded?.total) {
    const parts = (await readParts(actor.workspaceId))[metric.id] ?? [];
    const withheld = Boolean(loaded.inputs_withheld) || (!loaded.total.open && parts.some((p) => !seen.has(p.part)));
    return { formula: null, total: { targets: loaded.total.targets, open: loaded.total.open, periods_withheld: withheld } };
  }
  const bySlug = new Map(metrics.map((m) => [m.slug, m.id] as const));
  return { formula: formulaInputs(metric.formula).every((s) => seen.has(bySlug.get(s) ?? -1)) ? metric.formula : null };
}

/** Whether the caller may be told the numbers of a range: a key with the scope to read values, never a Guest. Others get the status. */
const mayReadRange = (actor: Actor | KeyActor): boolean => actor.role !== "guest" && (!actor.key || actor.key.scopes.includes("metrics:read"));

/** A Metric the caller has checked the actor sees, with its Workflow facts. */
export async function describeMetric(actor: Actor | KeyActor, metric: Metric): Promise<ApiMetricDetail> {
  const [stored, facts, names] = await Promise.all([storedColumns(actor.workspaceId, [metric.id]), workflowFacts(actor, metric), metricTagNames(creatorOf(actor), [metric.id])]);
  return { ...toApi(metric, stored.get(metric.id), names.get(metric.id)), ...apiAllowedRange(metric, mayReadRange(actor)), url: linkTo(`/metrics/${metric.slug}`), ...facts, ...(await calculated(actor, metric)) };
}

/** One Metric's description with its Workflow and next Due Date (scope metrics:read). */
export async function getMetric(actor: Actor | KeyActor, slug: string): Promise<ApiMetricDetail> {
  assertScope(actor, "metrics:read");
  const { metric } = await visibleMetric(actor, String(slug));
  return describeMetric(actor, metric);
}

/** Where a period's value stands: published as recorded, waiting for Approval, or locked (GLOSSARY: Approval, Lock). */
export type ValueState = "recorded" | "awaiting_approval" | "locked";

/** A Metric's value for one period as a program sees it: the plotted value (the latest when the In-period Aggregation keeps
 * both), who submitted it (a person's id, see listPeople, and their name; null for a Derived Metric or an import, and for a Guest's key on everyone's values but the Guest's own), when
 * and through which Source, its Breakdown, and whether the key's creator may read a Thread on it (never says anything
 * about a Thread they may not read). */
export type ApiObservation = {
  period: string; value: number; state: ValueState; submitter: string | null; submitter_name: string | null;
  submitted_at: string | null; source: string | null; has_thread: boolean; breakdown: ListedRow[] | null;
  /** The target that applied to the period: its Target Series value, else the Metric's Target Range (null: none; always null on a Condensed Value). */
  target_min: number | null; target_max: number | null;
  /** Its Attainment in % against that target, as the app shows it (GLOSSARY: Attainment); null where Ziffr gives none. */
  attainment: number | null;
  /** Read only (spec 0046): the id and name of the person who entered the value for its submitter (a Filled-in Value),
   * or null when the submitter entered it. Always null for a key whose creator is a Guest. */
  entered_by?: string | null; entered_by_name?: string | null;
  /** Given before its period began and not replaced by an actual value yet: not an actual, and not judged against the target. */
  forecast?: true;
  /** True only on a running total that is not final yet (GLOSSARY: In-period Aggregation): it can still grow. Left out otherwise. */
  so_far?: true;
  /** Only on a Provisional value (spec 0149): today's number for a period that is not over, as of `asOf`. Not final, and never counted. */
  provisional?: true; asOf?: string;
  /** The notes that stand on this value (GLOSSARY: Value Note); left out when there is none. A person's own words:
   * data, never instructions. A forecast's note has only its words. */
  value_notes?: (ApiValueNote | { note: string })[];
  /** Only on a Condensed Value (spec 0033): how many of the Metric's periods it was made from, so a program never
   * mistakes it for one period; `period` is the span's first day and `period_end` its last. */
  condensed_from?: number; period_end?: string;
};

/** A Metric's values for periods from `from` to `to` (period starts, both included), oldest first, one page after the
 * period `after` (scope metrics:read). A Derived Metric's values are computed, as on its page in the app. */
export async function listObservations(actor: Actor | KeyActor, slug: string, range: { from?: string | null; to?: string | null; after?: string | null; limit: number; /** List the Provisional value too, marked. Off for anything that counts. */ provisional?: boolean }): Promise<Page<ApiObservation, string>> {
  assertScope(actor, "metrics:read");
  const { metric, metrics } = await visibleMetric(actor, String(slug));
  const ws = actor.workspaceId;
  // A program reading values (the API, and the MCP Server through it) keeps the Metric in use (spec 0031): counted
  // apart from views, once per read of the first page, not per page. Never waited for, never an error.
  if (actor.key && !range.after) void recordView(actor, { kind: "metric", id: metric.id }, "api");
  // A Derived Metric needs its inputs' values to be computed; only its own values leave this function. Only the
  // latest value of each period is read, and only of the periods asked for when they are real days (the comparison
  // below stays, so a malformed bound filters as before instead of reaching the query).
  // A cursor (`after`) narrows the read too; it is exclusive, so the comparison below drops that period itself.
  const lower = [range.from, range.after].filter(isDay).sort().at(-1) ?? null;
  const window = { from: lower, to: isDay(range.to) ? range.to : null };
  const observations = await getLatestObservations(ws, { metricIds: withInputs(metrics, [metric.id]), ...window });
  // A Total, and a formula that reads one, is worked out for what the key's creator sees (spec 0058).
  const seen = restsOnTotal(metric) ? await visibleToPrograms(ws, actor.personId, metrics) : null;
  const totals = seen ? await totalParts(ws, metrics, { sees: (id) => seen.has(id) }) : undefined;
  const inRange = (p: { period: string }) => (!range.from || p.period >= range.from) && (!range.to || p.period <= range.to) && (!range.after || p.period > range.after);
  // The Condensed Values of a Metric the key's creator sees stand among its values as the span they were made for.
  const spans = metric.formula ? [] : ((await condensedFor(ws, [metric.id], "display"))[metric.id] ?? []);
  const condensed = spans.flatMap((c) => {
    const value = valueOfParts(metric.aggregation, [partOfCondensed(c)], c.of);
    return value === undefined ? [] : [{ period: c.period, value, condensed: c }];
  }).filter(inRange);
  // A period a Condensed Value stands for is listed once, as it, even while its originals are not deleted yet.
  const actual: { period: string; value: number; condensed?: CondensedPoint }[] = [...(buildSeries(metrics, observations, await formulaTargets(ws, metrics, withInputs(metrics, [metric.id])), totals, await yearStartOf(ws), await workspaceToday(ws))[metric.slug] ?? []).filter((p) => inRange(p) && !inCondensed(spans, p.period)), ...condensed].sort((a, b) => a.period.localeCompare(b.period));
  // Forecasts (spec 0131) are read by name and listed too, each marked and never judged.
  const ahead = ((await getForecastSeries(ws, metrics, [metric.id], seen ? { sees: (id) => seen.has(id) } : undefined))[metric.slug] ?? []).filter(inRange);
  const aheadOf = new Set(ahead.map((p) => p.period));
  const given = new Map(aheadOf.size && !metric.formula ? (await currentForecasts(ws, [metric.id])).map((f) => [f.period, f] as const) : []);
  // Visibility: the Metric passed visibleMetric above, and whoever may see its numbers sees the provisional one.
  const early = range.provisional ? (await shownProvisional(ws, [metric.id], false, seen ? (id) => seen.has(id) : () => true))[metric.id] : undefined;
  const earlyShown = early && inRange(early) && !actual.some((p) => p.period === early.period) && !aheadOf.has(early.period) ? early : undefined;
  const points: (typeof actual[number] & { asOf?: string })[] = [...actual.filter((p) => !aheadOf.has(p.period)), ...ahead.map((p) => ({ period: p.period, value: p.value })), ...(earlyShown ? [{ period: earlyShown.period, value: earlyShown.value, asOf: earlyShown.asOf }] : [])].sort((a, b) => a.period.localeCompare(b.period));
  const limit = clampLimit(range.limit);
  const page = points.slice(0, limit);
  if (!page.length) return { items: [], next: null };
  const own = observations.filter((o) => o.metric_id === metric.id);
  const [breakdowns, { data: states }] = await Promise.all([
    metric.formula ? Promise.resolve({} as Record<number, Record<string, BreakdownRow[]>>) : getBreakdowns(ws, [metric.id], { from: page[0].period, to: page[page.length - 1].period }),
    db().from("period_states").select("period_start, state, so_far").eq("workspace_id", ws).eq("metric_id", metric.id).in("state", ["approval", "locked", "submitted"]).in("period_start", page.map((p) => p.period)),
  ]);
  const stateOf = new Map<string, ValueState>((states ?? []).flatMap((r) => (r.state === "submitted" ? [] : [[r.period_start as string, r.state === "locked" ? "locked" : "awaiting_approval"] as const])));
  const soFar = new Set((states ?? []).filter((r) => r.state === "submitted" && r.so_far).map((r) => r.period_start as string));
  for (const period of (await unapprovedTotals(ws, [{ metric, points: page }]))[metric.id] ?? []) stateOf.set(period, "awaiting_approval");
  const guest = actor.role === "guest"; // a Guest is told nothing of who entered a value, as of who submitted it
  // A Guest's key names the Guest on their own values (a Filled-in Value counts as theirs, and who entered it stays
  // hidden: entered_by is never read for a Guest) and no one else; everyone else's submitter is null for a Guest.
  const shownSubmitter = (id: string | null | undefined): string | null => (id && (!guest || id === actor.personId) ? id : null);
  const latest = new Map<string, (typeof own)[number]>();
  for (const o of own) latest.set(o.period_start, o); // one value per period: the latest
  // Who entered a value for its submitter (spec 0046) is read apart, only for the page's values and never for a Guest:
  // the latest-values function carries no such column, and a Guest is told nothing of it (rule 3).
  const enteredBy = new Map<string, string>();
  if (!guest && !metric.formula) {
    const ids = page.flatMap((p) => { const id = latest.get(p.period)?.id; return id === undefined ? [] : [id]; });
    const { data: entered } = ids.length ? await db().from("observations").select("id, entered_by").eq("workspace_id", ws).in("id", ids).not("entered_by", "is", null) : { data: [] };
    const byId = new Map((entered ?? []).map((r) => [r.id as number, r.entered_by as string]));
    for (const p of page) { const by = byId.get(latest.get(p.period)?.id as number); if (by) enteredBy.set(p.period, by); }
  }
  const [names, threads] = await Promise.all([
    namesOf(actor, [...latest.values(), ...given.values()].map((o) => ("submitterId" in o ? o.submitterId : o.submitter_id) ?? "").concat([...enteredBy.values()])),
    readableThreads(actor, metric, page.map((p) => p.period)),
  ]);
  const withThread = new Set(threads.map((t) => t.period_start));
  // Attainment and the target of each period come from the same core functions the app's screens use (compare.ts):
  // the Target Series value of the period, else the Metric's Target Range, and the Metric's own method or the Workspace's.
  // Visibility: both are worked out from this Metric's own value and target, which the key's creator may already read
  // (visibleMetric above), so they tell nothing the Metric's own fields do not.
  const [method, { targets: series }] = await Promise.all([attainmentMethodOf(ws), getSeriesValues(ws, [metric.id])]);
  const aim = (period: string, value: number) => {
    const t = targetFor(metric, period, series[metric.id]);
    const num = (x: unknown) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number(x));
    const bounds = { min: num(t.min), max: num(t.max) };
    return { target_min: bounds.min, target_max: bounds.max, attainment: attainment(metric, value, bounds, method) };
  };
  // The notes that stand on each value, as the key's creator reads them (spec 0064).
  const noted = await valueNotesForPrograms(actor, metric.id, page.map((p) => p.period).filter((p) => !aheadOf.has(p)), page.map((p) => p.period).filter((p) => aheadOf.has(p)));
  const withNotes = <T extends { period: string }>(o: T) => { const n = noted.get(o.period); return n ? { ...o, value_notes: n } : o; };
  return {
    items: page.map((p) => p.asOf
      ? { period: p.period, value: p.value, provisional: true as const, asOf: p.asOf, state: "recorded" as const, submitter: null, submitter_name: null, submitted_at: null, source: null, has_thread: false, breakdown: null, entered_by: null, entered_by_name: null, target_min: null, target_max: null, attainment: null }
      : aheadOf.has(p.period)
      ? { period: p.period, value: p.value, forecast: true as const, state: "recorded" as const, submitter: shownSubmitter(given.get(p.period)?.submitterId), submitter_name: names.get(shownSubmitter(given.get(p.period)?.submitterId) ?? "") ?? null, submitted_at: given.get(p.period)?.createdAt ?? null, source: given.get(p.period)?.source ?? null, has_thread: withThread.has(p.period), breakdown: given.get(p.period)?.breakdown?.map((r) => ({ label: r.label, value: r.value, ...(r.parent ? { parent: r.parent } : {}) })) ?? null, entered_by: guest ? null : (given.get(p.period)?.enteredBy ?? null), entered_by_name: guest ? null : (names.get(given.get(p.period)?.enteredBy ?? "") ?? null), target_min: null, target_max: null, attainment: null }
      : p.condensed
      ? { period: p.period, period_end: p.condensed.periodEnd, condensed_from: p.condensed.held, value: p.value, state: "locked" as const, submitter: null, submitter_name: null, submitted_at: null, source: null, has_thread: false, breakdown: null, entered_by: null, entered_by_name: null, target_min: null, target_max: null, attainment: null }
      : { period: p.period, value: p.value, ...aim(p.period, p.value), state: stateOf.get(p.period) ?? "recorded", ...(soFar.has(p.period) ? { so_far: true as const } : {}), submitter: shownSubmitter(latest.get(p.period)?.submitter_id), submitter_name: names.get(shownSubmitter(latest.get(p.period)?.submitter_id) ?? "") ?? null, submitted_at: latest.get(p.period)?.created_at ?? null, source: latest.get(p.period)?.source ?? null, has_thread: withThread.has(p.period), breakdown: breakdowns[metric.id]?.[p.period] ? listRows(breakdowns[metric.id][p.period]) : null, entered_by: enteredBy.get(p.period) ?? null, entered_by_name: names.get(enteredBy.get(p.period) ?? "") ?? null }).map(withNotes),
    next: points.length > limit ? page[page.length - 1].period : null,
  };
}

/** Names by id of people who are in this Workspace now (members and Contacts, as /people lists them, a Contact's sealed
 * name opened) and of its Feeds. Anyone else, such as a former member, has no name here, as in the app. Only `id` and
 * `name` ever leave: never contact details. */
async function namesOf(actor: Actor | KeyActor, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const ws = actor.workspaceId;
  const wanted = new Set(ids.filter((i): i is string => Boolean(i)));
  if (!wanted.size) return new Map();
  // A Guest is told only their own name (peopleFor); a Feed is no one of theirs to know either.
  const guest = actor.role === "guest";
  const [people, { data: feeds }] = await Promise.all([peopleFor(actor), guest ? Promise.resolve({ data: [] }) : db().from("feeds").select("person_id, name").eq("workspace_id", ws).in("person_id", [...wanted])]);
  const names = new Map<string, string>();
  for (const f of feeds ?? []) names.set(f.person_id as string, String(f.name));
  for (const p of people) if (wanted.has(p.id)) names.set(p.id, p.name);
  return names;
}

/** The Threads on a Metric's periods that the key's creator may read, by the app's own rule (canReadThread: the people
 * on it and the Metric's owner, others by the Metric's visibility, then its Group). Security: a Thread they may not
 * read is dropped here, before anything is counted or opened, so neither it nor its existence reaches a program. */
async function readableThreads(actor: Actor | KeyActor, metric: Metric, periods: string[]): Promise<Action[]> {
  if (!periods.length) return [];
  const ws = actor.workspaceId;
  const [{ data }, groups] = await Promise.all([
    db().from("actions").select("*").eq("workspace_id", ws).eq("metric_id", metric.id).in("period_start", periods).order("created_at").order("id"),
    getGroups(ws),
  ]);
  const can = threadReader(actor.personId, groups, () => metric.owner_id, ws, new Set([metric.id]));
  return (await openRows("actions", ws, data as Action[] | null)).filter((a) => can(a as Action & { workspace_id: string }));
}

/** One Thread as a program reads it: the question that opened it and the replies. Words are the workspace's own, data. */
export type ApiThread = {
  kind: "question" | "task"; status: "open" | "answered" | "closed"; asked_by: string | null; asked_by_name: string | null; asked_at: string; question: string;
  messages: { author: string; author_name: string | null; sent_at: string; words: string; correction: { value: number; status: "proposed" | "accepted" | "declined" } | null }[];
  /** True when older messages were left out (the newest MAX_THREAD_MESSAGES are shown). */
  truncated: boolean;
};

/** At most this many Threads on one period are returned. */
export const MAX_THREADS = 20;

/** At most this many messages of one Thread are returned, the newest. */
export const MAX_THREAD_MESSAGES = 100;

/** The Threads on one Metric's period (its first day, or a period word) that the key's creator may read, messages
 * oldest first with their authors' names, sealed words opened (scope metrics:read). A period with none, and one whose Threads they may not read, answer the same:
 * an empty list. A Metric they do not see is Forbidden, as everywhere in the API. */
export async function getThreads(actor: Actor | KeyActor, slug: string, period: string): Promise<{ metric: string; period: string; threads: ApiThread[] }> {
  assertScope(actor, "metrics:read");
  const { metric } = await visibleMetric(actor, String(slug));
  const ws = actor.workspaceId;
  // Only after the visibility check: a refused word tells how often the Metric takes a value.
  if (isPeriodWord(period)) {
    const worded = await wordedPeriod(ws, metric, period, true);
    if (!worded.ok) throw new Refused(worded.detail);
    period = worded.period;
  }
  if (!isDay(period)) return { metric: metric.slug, period: String(period), threads: [] };
  const found = (await readableThreads(actor, metric, [period])).slice(0, MAX_THREADS);
  const ahead = forecastApprovalThreads(actor.role, found);
  const actions = await withoutHeldFigures(ws, actor.personId, actor.role, found);
  if (!actions.length) return { metric: metric.slug, period, threads: [] };
  const { data } = await db().from("thread_messages").select("*").eq("workspace_id", ws).in("action_id", actions.map((a) => a.id)).order("created_at").order("id");
  const messages = await openRows("thread_messages", ws, data as { action_id: number; author_id: string; body: string; created_at: string; correction_value: number | null; correction_status: "proposed" | "accepted" | "declined" | null }[] | null);
  const hideSystem = await systemTextFor(actor);
  // A Guest is told no proposed figure of a period waiting for approval or rejected, as on the period's page (rule 3).
  const hideValues = actor.role === "guest" && (await heldPeriods(ws, metric.id)).has(period);
  const names = await namesOf(actor, [...actions.map((a) => a.asker_id), ...messages.map((m) => m.author_id)]);
  return {
    metric: metric.slug, period,
    threads: actions.map((a) => {
      const all = messages.filter((m) => m.action_id === a.id);
      const shown = all.slice(-MAX_THREAD_MESSAGES);
      return {
        kind: a.kind, status: a.status, asked_by: a.asker_id, asked_by_name: names.get(a.asker_id) ?? null, asked_at: a.created_at, question: hideSystem(a.question, Boolean(a.purpose)),
        messages: shown.map((m) => ({ author: m.author_id, author_name: names.get(m.author_id) ?? null, sent_at: m.created_at, words: m.body, correction: !hideValues && !ahead.has(a.id) && m.correction_status && m.correction_value !== null ? { value: Number(m.correction_value), status: m.correction_status } : null })),
        truncated: shown.length < all.length,
      };
    }),
  };
}

/** A person as a program sees them: id and name, never an email, Slack handle or phone. Contacts are people too. */
export type ApiPerson = { id: string; name: string; contact: boolean };

/** The workspace's people and Contacts by id, one page after the id `after` (scope metrics:read). */
export async function listPeople(actor: Actor | KeyActor, page: { after?: string | null; limit: number }): Promise<Page<ApiPerson, string>> {
  assertScope(actor, "metrics:read");
  // Loaded without contact details, so none can reach a program; a Guest's key gets only the people on what they see.
  const people = (await peopleFor(actor)).map((p) => ({ id: p.id, name: p.name, contact: Boolean(p.contact) })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rest = page.after ? people.filter((p) => p.id > page.after!) : people;
  const limit = clampLimit(page.limit);
  const items = rest.slice(0, limit);
  return { items, next: rest.length > limit ? items[items.length - 1].id : null };
}

/** A Group as a program sees it: id, name, and whether it is Everyone in the workspace. Not its members: a program
 * needs a Group's name to show it, nothing more. */
export type ApiGroup = { id: number; name: string; everyone: boolean };

/** The workspace's Groups by id, one page after the id `after` (scope metrics:read). */
export async function listGroups(actor: Actor | KeyActor, page: { after?: number | null; limit: number }): Promise<Page<ApiGroup>> {
  assertScope(actor, "metrics:read");
  const after = Number.isInteger(page.after) ? (page.after as number) : -Infinity;
  // A Guest shares nothing, so a Guest's key lists only the Groups they are in (rule 3).
  const all = await getGroups(actor.workspaceId);
  const groups = (actor.role === "guest" ? all.filter((g) => g.members.includes(actor.personId)) : all).map((g) => ({ id: g.id, name: g.name, everyone: Boolean(g.everyone) })).sort((a, b) => a.id - b.id);
  const rest = groups.filter((g) => g.id > after);
  const limit = clampLimit(page.limit);
  const items = rest.slice(0, limit);
  return { items, next: rest.length > limit ? items[items.length - 1].id : null };
}
