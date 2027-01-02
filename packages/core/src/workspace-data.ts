// Data of one Workspace (GLOSSARY: Metric, Observation, Action, Target Series, Projection, Breakdown). Every loader
// takes the workspace and reads nothing outside it; what a person may see is decided in access.ts.
import { holdsForecast } from "./forecasts";
import { currentForecasts, forecastObservation } from "./forecast-values";
import { withoutLocked } from "./kit-lock";
import { db } from "./db";
import { fillersIn } from "./feed-people";
import { withoutRound } from "./approval-takers";
import { openRow, openRows } from "./sealed-columns";
import { workspaceCipher } from "./workspace-keys";
import { memoised } from "./workspace-row";
import { formulaInputs, targetInputs } from "./formula";
import { buildSeries, widenedWindow } from "./series";
import { yearStartOf } from "./fiscal-year";
import { workspaceToday } from "./workspace-clock";
import { withheldDerived } from "./derived-owner";
import { asTotals, readParts, totalParts } from "./total-parts";
import type { TotalsRead, TotalsReader } from "./totals";
import { normalizeMetric } from "./metric-row";
import { nestRows } from "./breakdown-parts";
import type { YearStart } from "./periods";
import type { Action, BreakdownRow, Metric, Observation, Point } from "./types";

/** Plotted series per Metric, computed from observations (series.ts). */
export { buildSeries } from "./series";

/** Rows a hosted database returns at most for one request (its API "Max Rows", 1000 by default). */
export const PAGE_ROWS = 1000;

/** Every row of a query, read page by page, so the database's row limit drops nothing. The query must be ordered by
 * something unique (end with the id), or a page could repeat or skip a row. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data } = await page(from, from + PAGE_ROWS - 1);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE_ROWS) return out;
  }
}

/** A page for allRows that must not pass for empty when it failed: it throws `words` instead. For reads whose answer
 * must be whole, such as a file handed to a person. */
export async function mustRead<T>(page: PromiseLike<{ data: T[] | null; error: unknown }>, words: string): Promise<{ data: T[] | null }> {
  const read = await page;
  if (read.error) throw new Error(words);
  return read;
}

/** Every Metric of a workspace, Hierarchy cells too: for records, jobs and writes. A list a person or program reads
 * takes getOrdinaryMetrics. Read page by page: with cells a Workspace passes the database's row limit. */
export async function getMetrics(ws: string): Promise<Metric[]> {
  // Each caller gets rows of its own, so one that changes what it was given changes no other's.
  return (await allMetricsOnce(ws)).map((m) => ({ ...m }));
}

// One render asks for every Metric many times over (the Metric page eleven times), five pages of rows each with 4,000
// cells. Kept per request and per Workspace, never across requests; it is what the Workspace holds, not what a person
// may see, which every caller still decides with visibleMetricIds.
const allMetricsOnce = memoised("metrics", async (ws: string): Promise<Metric[]> =>
  loadedMetrics(ws, await allRows<MetricRow>((from, to) => mustRead(db().from("metrics").select("*").eq("workspace_id", ws).order("id").range(from, to), UNREAD))));

// The same for the Metrics without Hierarchy cells, which most lists, chips and counts of a page start from: the rows as
// stored, and the finished Metrics where a caller asks for nothing beyond them. What a person may see is not in here.
const ordinaryRowsOnce = memoised("ordinary-metric-rows", (ws: string) =>
  allRows<MetricRow>((from, to) => mustRead(db().from("metrics").select("*").eq("workspace_id", ws).eq("hierarchy_cell", false).order("id").range(from, to), UNREAD)));
const ordinaryMetricsOnce = memoised("ordinary-metrics", async (ws: string) => loadedMetrics(ws, await ordinaryRowsOnce(ws)));
// What a formula or a Total names beyond those (a cell, or a slug no Metric has any more) is asked for by every caller of a
// page alike: the same question is asked once. `wanted` is the sorted list as JSON, so it can be part of the key.
const namedRowsOnce = memoised("metric-rows-named", async (ws: string, column: string, wanted: string) =>
  (await mustRead(db().from("metrics").select("*").eq("workspace_id", ws).in(column, JSON.parse(wanted)), UNREAD)).data as MetricRow[] | null);

// The cells a person submits to, or stands in for: several loaders of one page ask it about the same person.
const linkedCellsOnce = memoised("linked-cells", (ws: string, column: string, person: string) =>
  allRows<{ metric_id: number }>((from, to) =>
    mustRead(db().from("tokens").select("metric_id, metrics!inner(workspace_id, hierarchy_cell)").eq(column, person).eq("metrics.workspace_id", ws).eq("metrics.hierarchy_cell", true).order("code").range(from, to), UNREAD)));

/** Which Hierarchy cells a read of ordinary Metrics brings as well (spec 0131): those with these ids or slugs, and
 * those a person submits to or stands in for (their own values due, asked and recorded) and those a person owns. */
export type CellAsk = { ids?: readonly number[]; slugs?: readonly string[]; submits?: string; owns?: string };

type MetricRow = { id: number; slug: string; total_targets?: string | null; formula?: string | null } & Record<string, unknown>;

// A slug comes from an address: one holding what a filter could read as syntax names no Metric and is dropped.
const PLAIN_SLUG = /^[^",()\\]{1,200}$/;
const CHUNK = 200;
// A read that failed must not pass for a Workspace without Metrics or a person with nothing due.
const UNREAD = "The Metrics could not be read.";

/** The Metrics of a workspace without Hierarchy cells, plus the cells asked for. A cell not asked for is neither
 * loaded nor opened (spec 0131). What a loaded Total counts or a loaded formula names comes with it, cell or not, so
 * no number is worked out from part of its inputs. This narrows what is read, never what a person may see: that stays
 * with visibleMetricIds. */
export async function getOrdinaryMetrics(ws: string, ask: CellAsk = {}): Promise<Metric[]> {
  const rows = new Map<number, MetricRow>();
  const keep = (found: MetricRow[] | null) => { for (const m of found ?? []) rows.set(m.id, m); };
  keep(await ordinaryRowsOnce(ws));
  const ordinary = rows.size;
  const add = async (column: "id" | "slug", wanted: readonly (number | string)[]) => {
    const have = new Set([...rows.values()].map((m) => m[column]));
    const missing = [...new Set(wanted)].filter((v) => !have.has(v));
    missing.sort();
    for (let i = 0; i < missing.length; i += CHUNK) keep(await namedRowsOnce(ws, column, JSON.stringify(missing.slice(i, i + CHUNK))));
  };
  // The person's own links on cells, and those of others that name them as Stand-in: two reads, so no filter is built from a string.
  const linked = async (column: "submitter_id" | "stand_in_id") => ask.submits === undefined ? [] : linkedCellsOnce(ws, column, ask.submits);
  const [submitted, standing, owned] = await Promise.all([linked("submitter_id"), linked("stand_in_id"),
    ask.owns === undefined ? [] : allRows<{ id: number }>((from, to) =>
      mustRead(db().from("metrics").select("id").eq("workspace_id", ws).eq("owner_id", ask.owns!).eq("hierarchy_cell", true).order("id").range(from, to), UNREAD))]);
  await add("id", [...(ask.ids ?? []).filter((id) => Number.isSafeInteger(id)), ...[...submitted, ...standing].map((t) => t.metric_id), ...owned.map((m) => m.id)]);
  await add("slug", (ask.slugs ?? []).filter((s) => PLAIN_SLUG.test(s)));
  // Inputs can have inputs: go round until nothing new is named. Each round only asks for what is not loaded.
  for (let size = -1; size !== rows.size; ) {
    size = rows.size;
    const loaded = [...rows.values()];
    const totals = loaded.filter((m) => m.total_targets);
    if (totals.length) {
      const parts = await readParts(ws);
      await add("id", totals.flatMap((t) => (parts[t.id] ?? []).map((p) => p.part)));
    }
    await add("slug", loaded.flatMap((m) => (m.formula ? formulaInputs(m.formula) : [])).filter((s) => PLAIN_SLUG.test(s)));
  }
  // Nothing came on top: the finished Metrics are the same for every such caller, each given rows of its own.
  if (rows.size === ordinary) return (await ordinaryMetricsOnce(ws)).map((m) => ({ ...m }));
  return loadedMetrics(ws, [...rows.values()].sort((a, b) => a.id - b.id));
}

// A description is sealed with the Workspace Key (spec 0028) and read opened. A Total is given a formula that names its
// parts, so every rule for a calculated Metric holds for it too.
async function loadedMetrics(ws: string, data: MetricRow[]): Promise<Metric[]> {
  const rows = await asTotals(ws, (await openRows("metrics", ws, data)) as unknown as Parameters<typeof asTotals>[1]);
  const withheld = await withheldDerived(ws, rows as unknown as Parameters<typeof withheldDerived>[1]);
  return (rows as unknown as Parameters<typeof normalizeMetric>[0][]).map((m) => (withheld.has((m as unknown as Metric).id) ? { ...normalizeMetric(m), inputs_withheld: true } : normalizeMetric(m)));
}

/** A stored value with its numbers as numbers (the database sends numeric columns as text or JSON numbers). Values are
 * sealed with the Workspace Key (spec 0028): they are opened by openObservations first. */
const toObservation = ({ value_source, ...o }: Record<string, unknown>, names = false): Observation =>
  ({ ...(names ? o : { ...o, submitted_by_name: undefined, entered_by_name: undefined }), source: value_source ?? o.source, value: Number(o.value), original_value: o.original_value === null || o.original_value === undefined ? null : Number(o.original_value) }) as Observation;

/** Observations as stored, their values opened and read as numbers. A value that does not open (changed in the database,
 * or under a destroyed key) is left out: a missing value, never its ciphertext or a made-up number. */
export async function openObservations(ws: string, rows: Record<string, unknown>[] | null | undefined, names = false, keepLocked = false): Promise<Observation[]> {
  const opened = await openRows("observations", ws, rows ?? [], keepLocked ? "complete" : "display");
  // The name of an imported value's submitter is personal data that only the Metric page shows (to everyone but Guests): it stays off every other read.
  return opened.filter((o) => typeof o.value === "number" && Number.isFinite(o.value)).map((o) => toObservation(o, names));
}

/** Every value of a workspace, optionally of some Metrics only, oldest period first: all of them when the Submission
 * Rule keeps both. Charts need only the latest of each period (getLatestObservations). This reads EVERY value, those
 * waiting for approval too: for records and checks only, never for a number a person is shown (held-readers.test.ts). */
export async function getObservations(ws: string, metricIds?: number[], submitterId?: string, opts: { forExport?: boolean } = {}): Promise<Observation[]> {
  const rows = await allRows<Record<string, unknown>>((from, to) => {
    let q = db().from("observations").select("*, value_source").eq("workspace_id", ws);
    if (metricIds) q = q.in("metric_id", metricIds);
    if (submitterId) q = q.eq("submitter_id", submitterId);
    return q.order("period_start").order("created_at").order("id").range(from, to);
  });
  return openObservations(ws, rows, false, opts.forExport);
}

// The values a database function answered. On an error, the database's words stay in the server log and a person
// gets a sentence of Ziffr's own.
async function valuesRead(ws: string, { data, error }: { data: unknown; error: { message: string } | null }, keepLocked = false): Promise<Observation[]> {
  if (error) {
    console.error("Values could not be read:", error.message);
    throw new Error("Values could not be read. Try again in a moment.");
  }
  // Each value comes as a list in this order: no name on every value to send and read.
  const rows = ((data ?? []) as unknown[][]).map((v) => Object.fromEntries(OBSERVATION_COLUMNS.map((c, i) => [c, v[i]])));
  return openObservations(ws, rows, false, keepLocked);
}

// The order latest_observation_rows and recent_observation_rows answer in (migration observation_rows).
const OBSERVATION_COLUMNS = ["id", "metric_id", "period_start", "value", "value_sealed", "submitter_id", "source", "original_value", "original_value_sealed", "access_key_id", "created_at"] as const;

/** The latest value of each period (what a chart plots), optionally of some Metrics and periods only (period starts,
 * both included), ordered by Metric, then period. One answer from the database, so no row limit cuts it.
 * SECURITY (AGENTS.md rule 3, spec 0107): a period waiting for approval, or rejected, has NO number here, so no chart,
 * Derived Metric, Total, Method, Snapshot, export, API or MCP answer can carry a value nobody has vouched for. `withHeld`
 * is for the few readers that must see it (listed in held-readers.test.ts), each saying why at its call. */
export async function getLatestObservations(ws: string, filter: { metricIds?: number[]; from?: string | null; to?: string | null; withHeld?: boolean; forExport?: boolean } = {}): Promise<Observation[]> {
  return valuesRead(ws, await db().rpc("latest_observation_rows", { p_workspace: ws, p_metric_ids: filter.metricIds ?? null, p_from: filter.from ?? null, p_to: filter.to ?? null, p_with_held: filter.withHeld === true }), filter.forExport);
}

/** The latest value of each of a Metric's last `points` periods, for lists with a trend line. A period waiting for
 * approval or rejected has no number here (see getLatestObservations); `withHeld` is for readers that show no number. */
export async function getRecentObservations(ws: string, points: number, metricIds?: number[], opts: { withHeld?: boolean } = {}): Promise<Observation[]> {
  return valuesRead(ws, await db().rpc("recent_observation_rows", { p_workspace: ws, p_points: Math.max(0, Math.trunc(points)), p_metric_ids: metricIds ?? null, p_with_held: opts.withHeld === true }), opts.withHeld);
}

/** One value of a workspace by id, or null. */
export async function getObservation(ws: string, id: number | null | undefined): Promise<Observation | null> {
  if (!Number.isInteger(id)) return null;
  const { data } = await db().from("observations").select("*, value_source").eq("workspace_id", ws).eq("id", id).maybeSingle();
  return data ? (await openObservations(ws, [data]))[0] ?? null : null;
}

/** The last `n` values of one Metric, oldest first: every one of them when the rule keeps both. This is the History:
 * a value waiting for approval is in it. `forGuest` leaves out those of periods waiting for approval or rejected: a Guest is
 * never shown a value nobody has vouched for (AGENTS.md rule 3). */
export async function getLastValues(ws: string, metricId: number, n: number, opts: { forGuest?: boolean } = {}): Promise<Observation[]> {
  const held = opts.forGuest ? await heldPeriods(ws, metricId) : null;
  const { data } = await db().from("observations").select("*, value_source").eq("workspace_id", ws).eq("metric_id", metricId)
    .order("period_start", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(n);
  return (await openObservations(ws, data, true)).filter((o) => !held?.has(o.period_start)).reverse();
}

/** The periods of one Metric that wait for approval or were rejected: their values stay in the record, and in no number.
 * The one gate for who is told a held figure, a forecast's too (spec 0131): a period with no value yet that has a held
 * forecast, or had an Approval asked (sent back and replaced forecasts leave only that), is held. Fails closed. */
export async function heldPeriods(ws: string, metricId: number): Promise<Set<string>> {
  const read = async (table: "period_states" | "forecasts" | "actions" | "observations", only?: string[]) => {
    const out: string[] = [];
    for (let from = 0; ; from += 1000) {
      let q = db().from(table).select("period_start").eq("workspace_id", ws).eq("metric_id", metricId);
      if (table === "period_states") q = q.or("state.eq.approval,rejected.eq.true");
      if (table === "forecasts") q = q.eq("held", true);
      if (table === "actions") q = q.eq("purpose", "approval");
      if (only) q = q.in("period_start", only);
      const { data, error } = await q.order("period_start").range(from, from + 999);
      if (error) throw new Error("The periods could not be read. Try again in a moment.");
      out.push(...(data ?? []).map((r) => String(r.period_start)));
      if ((data ?? []).length < 1000) return out;
    }
  };
  const [states, ahead, asked] = await Promise.all([read("period_states"), read("forecasts"), read("actions")]);
  const open = [...new Set([...ahead, ...asked])];
  const valued = new Set(open.length ? await read("observations", open) : []);
  return new Set([...states, ...open.filter((p) => !valued.has(p))]);
}

/** These Metrics and what their series are computed from: the inputs of the Derived Metrics among them, and the parts
 * of the Totals among either. */
export function withInputs(metrics: readonly Metric[], ids: Iterable<number>): number[] {
  const bySlug = new Map(metrics.map((m) => [m.slug, m.id]));
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const out = new Set<number>();
  // A formula may read a Total, whose parts are then needed too: followed until nothing is new.
  const next = [...ids];
  for (let at = 0; at < next.length; at++) {
    const id = next[at];
    if (out.has(id)) continue;
    out.add(id);
    for (const slug of formulaInputs(byId.get(id)?.formula ?? "")) {
      const input = bySlug.get(slug);
      if (input !== undefined) next.push(input);
    }
  }
  return [...out];
}

/** The Target Series of those among `ids` that a formula reads with target() (spec 0062), by Metric id; nothing is read
 * when none is. A read that fails throws, and a value that does not open stays as no number: either way a formula
 * never takes the Target Range where a Target Series value stands. */
export async function formulaTargets(ws: string, metrics: Metric[], ids: number[]): Promise<Record<number, Point[]>> {
  // Those a formula reads the target of, and the parts of a Total whose target is theirs added up.
  const read = new Set(metrics.flatMap((m) => (m.total?.targets === "parts" ? formulaInputs(m.formula!) : m.formula ? targetInputs(m.formula) : [])));
  return targetSeriesOf(ws, metrics.filter((m) => read.has(m.slug) && ids.includes(m.id)).map((m) => m.id));
}

/** The Target Series of these Metrics, by Metric id. The caller has already checked that they may be read. */
export async function targetSeriesOf(ws: string, wanted: number[]): Promise<Record<number, Point[]>> {
  const out: Record<number, Point[]> = {};
  if (!wanted.length) return out;
  const rows = await allRows<Record<string, unknown>>((from, to) =>
    mustRead(db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", ws).eq("kind", "target").in("metric_id", wanted).order("period_start").order("id").range(from, to), TARGETS_UNREAD),
  );
  for (const r of (await openRows("series_values", ws, rows, "display")) as { metric_id: number; period_start: string; value: unknown }[]) {
    (out[r.metric_id] ??= []).push({ period: r.period_start, value: typeof r.value === "number" ? r.value : NaN });
  }
  return out;
}

const TARGETS_UNREAD = "Targets could not be read. Try again in a moment.";

/** A workspace's Metrics and their plotted series, with the Target Series and Condensed Values of the Metrics a formula
 * reads the target of (what resolverFrom needs besides). With `points`, each series holds only its last periods, for
 * lists; the inputs of Derived Metrics are then still read in full, so a derived series ends as it would otherwise.
 * With `slugs`, every Metric still comes back but only those named and what they are computed from have a series (and
 * targets and Condensed Values), so one Metric's page does not read the values of all the others. */
export async function getAllSeries(ws: string, opts: { points?: number; reader?: TotalsReader; slugs?: readonly string[]; ids?: readonly number[] } = {}) {
  const metrics = await getOrdinaryMetrics(ws, { slugs: opts.slugs, ids: opts.ids });
  // Slugs come from an address: they are only matched against the Metrics read here, never put in a filter.
  const only = opts.slugs && withInputs(metrics, metrics.filter((m) => opts.slugs!.includes(m.slug)).map((m) => m.id));
  const targets = await formulaTargets(ws, metrics, only ?? metrics.map((m) => m.id));
  const aimed = Object.keys(targets).map(Number);
  // A function-level import: condensed-values.ts reads through this module.
  const condensed = aimed.length ? await (await import("./condensed-values")).condensedFor(ws, aimed, "display") : {};
  const totals = opts.reader && (await totalParts(ws, metrics, opts.reader));
  const yearStart = await yearStartOf(ws);
  const today = await workspaceToday(ws);
  if (only) return { metrics, series: await seriesOnly(ws, metrics, only, targets, yearStart, today, totals), targets, condensed };
  if (!opts.points) return { metrics, series: buildSeries(metrics, await getLatestObservations(ws, { metricIds: metrics.map((m) => m.id) }), targets, totals, yearStart, today), targets, condensed };
  const inputs = new Set(withInputs(metrics, metrics.filter((m) => m.formula).map((m) => m.id)));
  const rest = metrics.filter((m) => !m.formula && !inputs.has(m.id)).map((m) => m.id);
  const [recent, full] = await Promise.all([
    rest.length ? getRecentObservations(ws, opts.points, rest) : Promise.resolve([]),
    inputs.size ? getLatestObservations(ws, { metricIds: [...inputs] }) : Promise.resolve([]),
  ]);
  const series = buildSeries(metrics, [...recent, ...full], targets, totals, yearStart, today);
  for (const slug of Object.keys(series)) series[slug] = series[slug].slice(-opts.points);
  return { metrics, series, targets, condensed };
}

// The series of the Metrics `ids` (already with their inputs) and of no other. A formula or Total outside them would be
// worked out from part of its inputs, so its series and added-up targets are taken out again.
async function seriesOnly(ws: string, metrics: Metric[], ids: number[], targets: Record<number, Point[]>, yearStart: YearStart, today: string, totals?: TotalsRead) {
  const series = buildSeries(metrics, ids.length ? await getLatestObservations(ws, { metricIds: ids }) : [], targets, totals, yearStart, today);
  for (const m of metrics.filter((x) => !ids.includes(x.id))) {
    delete series[m.slug];
    delete totals?.aims?.[m.id];
  }
  return series;
}

/** The plotted series of some Metrics only, read with what the Derived ones among them are computed from; optionally
 * of some periods only (period starts, both included). `reader` says what the reader of these series sees: without it
 * no Total has a value, nor a formula that reads one. */
export async function getSeriesOf(ws: string, metrics: Metric[], ids: number[], window: { from?: string | null; to?: string | null } = {}, reader?: TotalsReader, opts: { withHeld?: boolean; forExport?: boolean } = {}) {
  const wanted = withInputs(metrics, ids);
  if (!wanted.length) return buildSeries(metrics, []);
  const yearStart = await yearStartOf(ws);
  // A Derived Metric over a longer period than its inputs (spec 0108) combines them over its whole period: a window that cuts one
  // would give its edge periods a value from part of their inputs, so the inputs are read from the start of the period the window
  // begins in to the end of the one it ends in (a week may begin three days before its month), and the series cut to the window after.
  const reach = widenedWindow(metrics.filter((m) => wanted.includes(m.id)), window, yearStart);
  const [values, targets, totals] = await Promise.all([getLatestObservations(ws, { metricIds: wanted, ...reach, withHeld: opts.withHeld, forExport: opts.forExport }), formulaTargets(ws, metrics, wanted), reader ? totalParts(ws, metrics, reader) : undefined]);
  const series = buildSeries(metrics, values, targets, totals, yearStart, await workspaceToday(ws));
  if (reach === window) return series;
  for (const slug of Object.keys(series)) series[slug] = series[slug].filter((p) => (!window.from || p.period >= window.from) && (!window.to || p.period <= window.to));
  return series;
}

/** A workspace's Actions, newest first; who may read them is decided in access.ts. */
/** One Metric's stored row (sealed columns still sealed), Workspace checked. A page render reads it once (memoised: never kept
 * across requests, nor in a server action). The row is not for a browser: a caller takes only what it may show. */
export async function metricRow(ws: string, metricId: number) {
  const { data } = await metricRowOnce(ws, String(metricId));
  if (!data) return { data: null };
  // Whose spreadsheets fill it is read along with the row, and handed out only by `metricFillers`.
  const row = { ...data } as Record<string, unknown>;
  delete row.spreadsheet_places;
  return { data: row as typeof data };
}

/** The people whose own spreadsheet has a place for the Metric, from `metricRow`'s one read. Person ids: for the core to
 * decide who is asked, never to be sent on. */
export async function metricFillers(ws: string, metricId: number): Promise<Set<string>> {
  const { data } = await metricRowOnce(ws, String(metricId));
  return new Set(fillersIn((data as { spreadsheet_places?: unknown } | null)?.spreadsheet_places));
}

const metricRowOnce = memoised("metric-row", async (ws: string, metricId: string) =>
  db().from("metrics").select("*, spreadsheet_places(spreadsheet_sources(person_id))").eq("id", Number(metricId)).eq("workspace_id", ws).maybeSingle());

/** Every Action of a Workspace (see below); the newest closed ones only. */
export async function getActions(ws: string, filter?: { metricId?: number }): Promise<Action[]> {
  // The frame and the page both list them: read once per render, rows of its own for each caller.
  return (await actionsOnce(ws, filter?.metricId ? String(filter.metricId) : "")).map((a) => ({ ...a }));
}

const actionsOnce = memoised("actions", async (ws: string, metricId: string): Promise<Action[]> => {
  const base = () => {
    const q = db().from("actions").select("*").eq("workspace_id", ws);
    return metricId ? q.eq("metric_id", Number(metricId)) : q;
  };
  // Open and answered ones are what people work on: all of them, page by page, so the row limit drops none. Closed
  // ones are history: the newest CLOSED_ACTIONS_SHOWN, so a long-lived workspace does not read years of them.
  const [live, { data: closed }] = await Promise.all([
    allRows<Action>((from, to) => base().neq("status", "closed").order("updated_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
    base().eq("status", "closed").order("updated_at", { ascending: false }).order("id", { ascending: false }).limit(CLOSED_ACTIONS_SHOWN),
  ]);
  return (await openRows("actions", ws, [...live, ...((closed ?? []) as Action[])])).map(withoutRound).sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id);
});

/** How many closed Actions a list reads at most: the newest ones. */
export const CLOSED_ACTIONS_SHOWN = 500;

/** How many Actions wait for the person in this workspace: open ones assigned to them, answered ones they asked. */
export async function openActionCount(ws: string, viewer: string) {
  // Two plain filters, never one built from a string.
  const [{ count: assigned }, { count: answered }] = await Promise.all([
    db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("assignee_id", viewer).eq("status", "open"),
    db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("asker_id", viewer).eq("status", "answered"),
  ]);
  return (assigned ?? 0) + (answered ?? 0);
}

/** Target Series and Projections per metric. */
export async function getSeriesValues(ws: string, metricIds: number[]) {
  // The read must be whole: with targets silently missing, a formula would take the Target Range instead (spec 0062).
  const read = await allRows<Record<string, unknown>>((from, to) =>
    mustRead(db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", ws).in("metric_id", metricIds).order("period_start").order("id").range(from, to), TARGETS_UNREAD),
  );
  // Values are sealed with the Workspace Key (spec 0028); a point that does not open is left out.
  const data = (await openRows("series_values", ws, read, "display")) as { metric_id: number; kind: string; period_start: string; value: unknown }[];
  const targets: Record<number, Point[]> = {};
  const projections: Record<number, Point[]> = {};
  for (const r of data) if (typeof r.value === "number") ((r.kind === "target" ? targets : projections)[r.metric_id] ??= []).push({ period: r.period_start, value: r.value });
  return { targets, projections };
}

/** Breakdowns per metric and period, optionally of some periods only (period starts, both included). When a period
 * has several values (keep both), the latest one with rows wins. */
export async function getBreakdowns(ws: string, metricIds: number[], window: { from?: string | null; to?: string | null; forExport?: boolean } = {}): Promise<Record<number, Record<string, BreakdownRow[]>>> {
  const whole = metricIds.filter(Number.isInteger);
  const ids = window.forExport ? whole : await withoutLocked(ws, whole, (id) => id);
  if (!ids.length) return {};
  const { data, error } = await db().rpc("latest_breakdowns", { p_workspace: ws, p_metric_ids: ids, p_from: window.from ?? null, p_to: window.to ?? null });
  if (error) {
    // The database's words stay in the server log; a person gets a sentence of Ziffr's own.
    console.error("Breakdowns could not be read:", error.message);
    throw new Error("Breakdowns could not be read. Try again in a moment.");
  }
  const out: Record<number, Record<string, BreakdownRow[]>> = {};
  // Labels are sealed with the Workspace Key and open here; one that does not open reads as a dash, never as ciphertext.
  const cipher = await workspaceCipher(ws);
  for (const r of (data ?? []) as { metric_id: number; period_start: string; rows: { id: number; parent_id: number | null; label: string; value: unknown; value_sealed: unknown }[] }[]) {
    // The top-level rows, each with its parts (breakdown-parts.ts); a Breakdown without parents is the flat list it always was.
    (out[r.metric_id] ??= {})[r.period_start] = nestRows(r.rows.map((b) => openRow(cipher, "breakdown_rows", b)).filter((b) => typeof b.value === "number").map((b) => ({ id: b.id, parent_id: b.parent_id ?? null, label: b.label || "–", value: b.value as number })));
  }
  return out;
}

/** What a strict read of who sees what says when it fails. */
export const STRICT_WORDS = "What a person sees could not be read.";

/** Every membership of a Workspace. One query text for every reader, so a page render reads it once (spec: speed); each
 * caller still picks out only what its own person may know, and nothing is kept between requests. */
export async function memberRows(ws: string, strict = false): Promise<MemberRow[]> {
  // Each caller gets rows of its own. A strict read, which decides a write, is never kept.
  return strict ? readMemberRows(ws, true) : (await memberRowsOnce(ws)).map((m) => ({ ...m }));
}

type MemberRow = { user_id: string; role: string; workspace_id: string };
const memberRowsOnce = memoised("member-rows", (ws: string) => readMemberRows(ws, false));

function readMemberRows(ws: string, strict: boolean): Promise<MemberRow[]> {
  return allRows<MemberRow>((from, to) => {
    const q = db().from("memberships").select("user_id, role, workspace_id").eq("workspace_id", ws).order("user_id").range(from, to);
    return strict ? mustRead(q, STRICT_WORDS) : q;
  });
}

/** The forecasts (GLOSSARY: Forecast, spec 0131) among these Metrics' series: the periods a forecast goes into, their own
 * or, for a Derived Metric or Total, one it is worked out from, with the value they make, each point marked. Kept apart
 * from `getSeriesOf`, so nothing takes one for an actual. `reader` as there. */
export async function getForecastSeries(ws: string, metrics: Metric[], ids: number[], reader?: TotalsReader): Promise<Record<string, Point[]>> {
  const wanted = withInputs(metrics, ids);
  const accepting = metrics.filter((m) => wanted.includes(m.id) && m.accepts_future).map((m) => m.id);
  const forecasts = await currentForecasts(ws, accepting);
  if (!forecasts.length) return {};
  const values = [...(await getLatestObservations(ws, { metricIds: wanted })), ...forecasts.map(forecastObservation)]
    .sort((a, b) => a.metric_id - b.metric_id || a.period_start.localeCompare(b.period_start));
  const periods = forecasts.map((f) => f.period);
  const [targets, totals, yearStart, today] = await Promise.all([formulaTargets(ws, metrics, wanted), reader ? totalParts(ws, metrics, reader) : undefined, yearStartOf(ws), workspaceToday(ws)]);
  const series = buildSeries(metrics, values, targets, totals, yearStart, today);
  const asked = metrics.filter((m) => ids.includes(m.id));
  return Object.fromEntries(asked.map((m) => [m.slug, (series[m.slug] ?? []).filter((p) => holdsForecast(p.period, m.period, periods)).map((p) => ({ ...p, forecast: true }))]));
}

/** The forecasts of one Metric as rows for its list of values, latest period first, each marked. The caller has checked
 * that the person sees the Metric. */
export async function getForecastRows(ws: string, metricId: number): Promise<Observation[]> {
  return (await currentForecasts(ws, [metricId])).reverse().map((f) => ({ ...forecastObservation(f), id: -f.seq }));
}
