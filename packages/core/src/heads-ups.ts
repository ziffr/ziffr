// Heads-ups (GLOSSARY: Heads-up, Metric; spec 0041, tickets 13 and 15): the job that fills the pair table, and the one function that
// reads it for a person, which also looks at each Metric the person may see on its own (a change of direction, a Target out of reach,
// a value unusual for its season: methods/heads-up-single.ts).
//
// The job acts for no person. For each Workspace (never the demo) it looks at the 200 most recently updated Metrics that are in use,
// compares every pair that may be compared on its Common Period (methods/pair-scan.ts) and writes what it found into
// `heads_up_pairs`, once per Workspace and at most every six hours; rows it did not refresh and rows older than 90 days go. It
// answers counts only. The pair table is derived from values, so it is read by nobody but this file, with the service key.
//
// `listHeadsUps(actor)` is where visibility is decided: it takes the Actor first, reads the Metrics the person may see (the core's
// own rule: Shares, Groups, Tokens, Stand-ins) that are in use, reads ONLY the rows whose two Metrics are among them, and gives
// methods/heads-up.ts those rows and those Metrics' names. The correction for the number of pairs is worked out there, over those
// rows alone, so nothing a person receives (not a Heads-up, not a count, not the order, not the chance in Show the numbers)
// depends on a Metric they may not see.
//
// Where a Workspace has more Metrics in use than a scan looks at, every person's list is a scan of their own Metrics: up to 200
// Metrics' values per call (and the Heads-ups about one Metric each read the final values of every Metric the person sees, in every Workspace: they go the same way, see `singleHeads`). heads-up-budget.ts keeps that result for a few minutes for the same set of Metrics the person sees and
// counts the scans each person starts, so the list can be opened by a page or a script without scanning again each time (ticket #707).
// A Metric that is archived or hidden since is gone from the list at once, without a new scan, because the set is part of what a
// kept result is matched against and the filter is applied at every read.
import { listable } from "./hidden-filter";
import { totalParts } from "./total-parts";
import { createHash } from "node:crypto";
import type { Actor } from "./actor";
import { visibleMetricIds, visibleToPrograms } from "./access";
import { builtFrom } from "./correlation";
import { db } from "./db";
import { resolverFrom, seriesBy } from "./display-periods";
import { yearStartOf } from "./fiscal-year";
import { formulaInputs } from "./formula";
import { capMetrics, scanPairsCounted, type PairRow, type Window } from "./methods/pair-scan";
import { headsUpsFrom, type HeadsUp } from "./methods/heads-up";
import { singleHeadsUpsFrom, type SingleLook } from "./methods/heads-up-single";
import { deliverHeadsUps } from "./heads-up-delivery";
import { ScanBudget, limiter, signature } from "./heads-up-budget";
import { periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import { NOT_FINAL_STATES } from "./value-state";
import { DEMO_WORKSPACE_ID } from "./team";
import { allRows, buildSeries, getLatestObservations, formulaTargets, getOrdinaryMetrics, targetSeriesOf } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";
import type { NumberStyle } from "./number-style";
import type { Metric, Point } from "./types";
import { workspaceToday } from "./workspace-clock";
import { offeredNow, scanActor, type OfferedAudience, type OfferedNow } from "./heads-up-offered";
import type { OfferedMetric } from "./offered-metrics";

/** How long a Workspace's scan stands before the next may start, in hours. */
export const SCAN_EVERY_HOURS = 6;
/** How long a row of the pair table is kept without a scan refreshing it, in days. */
export const KEEP_DAYS = 90;
const CHUNK = 500;

/** The longest one call of the job starts new scans for, in milliseconds; the Workspaces not reached wait for the next call. */
export const MAX_CALL_MS = 8 * 60_000;

/** What one call of the job did, in counts. `left`: Workspaces not reached because the call ran out of time. */
export type HeadsUpJobResult = { workspaces: number; scanned: number; skipped: number; failed: number; pairs: number; expired: number; left: number; told: number };

/** What scanning one Workspace did, in counts. `capped`: it had more Metrics in use than a scan looks at. */
export type ScanResult = { metrics: number; pairs: number; capped: boolean };

// The finished Heads-ups of a person's own scan, kept for a few minutes (the key holds the Workspace and the person), and the one
// scan a person has under way, so two calls at once share it.
const budget = new ScanBudget<unknown>();
const pageLane = limiter();
const jobLane = limiter(1);
const underway = new Map<string, { sig: string; heads: Promise<unknown> }>();
// The windows (slots) a person has a kept What changed result for, oldest first: at most SLOTS_PER_PERSON, so a viewer cannot mint keys by asking for ever new windows.
const SLOTS_PER_PERSON = 4;
const slotsOf = new Map<string, string[]>();

/** Forgets what the budget kept (for tests). */
export function resetHeadsUpBudget(): void {
  budget.clear();
  underway.clear();
  slotsOf.clear();
}

const log = (what: string) => console.error(`Heads-ups: ${what}`);

// The pair table's row for a window: the columns of one window, with `prefix` ("" or "before_").
function windowColumns(w: Window, prefix: string): Record<string, unknown> {
  const cols = { lag: w.lag, r: w.r, n: w.n, n_eff: w.nEff, p_delays: w.pDelays, p: w.p, tries: w.tries, meets: w.meets, r_first: w.rFirst, n_first: w.nFirst, r_second: w.rSecond, n_second: w.nSecond };
  return Object.fromEntries(Object.entries(cols).map(([k, v]) => [`${prefix}${k}`, v]));
}

/** A pair of the scan as a row of the table. */
export function rowToDb(ws: string, row: PairRow, scannedAt: string, sources: ReadonlyMap<number, string> = new Map()): Record<string, unknown> {
  const { before } = row;
  return {
    workspace_id: ws,
    // Where an Offered Metric of the pair lives (null for a pair of the Workspace's own): the database refuses it without a live Offer, and purges it with the Offer.
    source_workspace_id: sources.get(row.a) ?? sources.get(row.b) ?? null, metric_a: row.a, metric_b: row.b, span: row.span, through: row.through, scanned_at: scannedAt,
    ...windowColumns(row.full, ""),
    ...(before ? windowColumns(before, "before_") : {}),
    recent_r: before?.recent?.r ?? null, recent_n: before?.recent?.n ?? null, recent_low: before?.recent?.low ?? null, recent_drop_p: before?.recent?.dropP ?? null,
  };
}

const num = (v: unknown) => (typeof v === "number" ? v : v === null || v === undefined ? null : Number(v));
const windowOf = (raw: Record<string, unknown>, prefix: string): Window => ({
  lag: num(raw[`${prefix}lag`])!, r: num(raw[`${prefix}r`])!, n: num(raw[`${prefix}n`])!, nEff: num(raw[`${prefix}n_eff`])!, pDelays: num(raw[`${prefix}p_delays`])!, p: num(raw[`${prefix}p`])!,
  tries: num(raw[`${prefix}tries`])!, meets: raw[`${prefix}meets`] as boolean, rFirst: num(raw[`${prefix}r_first`]), nFirst: num(raw[`${prefix}n_first`])!, rSecond: num(raw[`${prefix}r_second`]), nSecond: num(raw[`${prefix}n_second`])!,
});

/** A row of the table as a pair of the scan; the numbers are checked where they are used (headsUpsFrom leaves out a row that is not what a scan writes). */
export function rowFromDb(raw: Record<string, unknown>): PairRow {
  const recent = raw.recent_r === null || raw.recent_r === undefined ? null : { r: num(raw.recent_r)!, n: num(raw.recent_n)!, low: raw.recent_low as boolean, dropP: num(raw.recent_drop_p)! };
  return {
    a: num(raw.metric_a)!, b: num(raw.metric_b)!, span: raw.span as Span, through: String(raw.through),
    full: windowOf(raw, ""),
    before: raw.before_lag === null || raw.before_lag === undefined ? null : { ...windowOf(raw, "before_"), recent },
  };
}

/** The rows of `visible_heads_up_pairs_light`, lists of values in the order of `columns`, as pairs of the scan: what `rowFromDb` makes of
 * each, with the place of every column looked up once instead of per row (a Workspace of 100 Metrics has thousands of pairs). */
export function rowsFromLists(columns: readonly string[], rows: readonly (readonly unknown[])[]): PairRow[] {
  const at = (name: string) => columns.indexOf(name);
  const windowAt = (prefix: string) => {
    const [lag, r, n, nEff, pDelays, p, tries, meets, rFirst, nFirst, rSecond, nSecond] = ["lag", "r", "n", "n_eff", "p_delays", "p", "tries", "meets", "r_first", "n_first", "r_second", "n_second"].map((c) => at(`${prefix}${c}`));
    return (v: readonly unknown[]): Window => ({
      lag: num(v[lag])!, r: num(v[r])!, n: num(v[n])!, nEff: num(v[nEff])!, pDelays: num(v[pDelays])!, p: num(v[p])!, tries: num(v[tries])!, meets: v[meets] as boolean,
      rFirst: num(v[rFirst]), nFirst: num(v[nFirst])!, rSecond: num(v[rSecond]), nSecond: num(v[nSecond])!,
    });
  };
  const [full, before] = [windowAt(""), windowAt("before_")];
  const [a, b, span, through, beforeLag, recentR, recentN, recentLow, recentDropP] = ["metric_a", "metric_b", "span", "through", "before_lag", "recent_r", "recent_n", "recent_low", "recent_drop_p"].map(at);
  return rows.map((v) => ({
    a: num(v[a])!, b: num(v[b])!, span: v[span] as Span, through: String(v[through]), full: full(v),
    before: v[beforeLag] === null || v[beforeLag] === undefined ? null
      : { ...before(v), recent: v[recentR] === null || v[recentR] === undefined ? null : { r: num(v[recentR])!, n: num(v[recentN])!, low: v[recentLow] as boolean, dropP: num(v[recentDropP])! } },
  }));
}

// For each Metric in use the ids of every Metric it is worked out from, directly or through other Derived Metrics.
function ingredients(metrics: readonly Metric[]): Map<number, Set<number>> {
  const bySlug = new Map(metrics.map((m) => [m.slug, m]));
  const memo = new Map<number, Set<number>>();
  const of = (m: Metric, seen: Set<number>): Set<number> => {
    if (memo.has(m.id)) return memo.get(m.id)!;
    const out = new Set<number>();
    // A formula that reaches itself through others is cut at the repeat, not followed for ever.
    if (!seen.has(m.id) && m.formula) {
      const next = new Set(seen).add(m.id);
      for (const slug of formulaInputs(m.formula)) {
        const input = bySlug.get(slug);
        if (!input) continue;
        out.add(input.id);
        for (const deeper of of(input, next)) out.add(deeper);
      }
    }
    memo.set(m.id, out);
    return out;
  };
  return new Map(metrics.map((m) => [m.id, of(m, new Set())]));
}

/** What every Heads-up reads: the Metrics, the Workspace's Fiscal Year start and each Metric's final levels on a Period (`levels`: only periods that are over; null where
 * it cannot be combined to that Period), and which Metric was updated how recently. Only values of the last ten years are read: no series is longer than 120 periods, and
 * a yearly Metric has few values. A value that is not final (waiting for Approval, or sent back; value-state.ts, the rule Alerts read too) is not used: the period is left
 * out (a gap), so no Heads-up rests on a value not approved yet. */
async function finalValues(ws: string, day: string, sees?: (metricId: number) => boolean, only?: ReadonlySet<number>) {
  const [metrics, yearStart] = await Promise.all([getOrdinaryMetrics(ws, { ids: only ? [...only] : [] }), yearStartOf(ws)]);
  // With `only`, just those Metrics and what they are worked out from are read, so a few chosen Metrics do not load the whole Workspace.
  const inputsOf = only ? ingredients(metrics) : null;
  const wanted = inputsOf ? [...new Set([...only!].flatMap((id) => [id, ...(inputsOf.get(id) ?? [])]))] : undefined;
  const [all, waiting] = await Promise.all([
    getLatestObservations(ws, { from: shiftPeriod(day, "year", -10), metricIds: wanted }),
    // Page by page: a hosted database answers at most 1,000 rows a request, and a Workspace may have more periods waiting.
    allRows<{ metric_id: number; period_start: string }>((from, to) => db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("state", [...NOT_FINAL_STATES]).order("metric_id").order("period_start").range(from, to)),
  ]);
  const unapproved = new Set(waiting.map((w) => `${w.metric_id}:${w.period_start}`));
  const observations = all.filter((o) => !unapproved.has(`${o.metric_id}:${o.period_start}`));
  const targets = await formulaTargets(ws, metrics, metrics.map((m) => m.id));
  // A Total is worked out only for one person (`sees`), from values that are final: never for the scan all share.
  const series = buildSeries(metrics, observations, targets, sees && (await totalParts(ws, metrics, { sees })), yearStart, await workspaceToday(ws));
  const resolve = resolverFrom(metrics, series, { targets, yearStart });
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const levels = (id: number, span: Span): Point[] | null => {
    const s = seriesBy(byId.get(id)!, resolve, span, { yearStart, today: day });
    // Only periods that are over: in a Metric's own Period nothing is flagged to date, so the running period is cut here.
    return s.ok ? s.points.filter((p) => !p.toDate && p.period < periodStart(day, span, yearStart)).map((p) => ({ period: p.period, value: p.value })) : null;
  };
  // How recently a Metric was updated: when its latest value was recorded, a Derived Metric by its ingredients among `chosen`; this
  // decides which 200 Metrics a set with more is looked at for.
  const recorded = new Map<number, string>();
  for (const o of observations) if (!(recorded.get(o.metric_id)! >= o.created_at)) recorded.set(o.metric_id, o.created_at);
  const updatedAmong = (chosen: Metric[]) => {
    const inputs = ingredients(chosen);
    return (m: Metric) => [m.id, ...inputs.get(m.id)!].reduce((top, id) => ((recorded.get(id) ?? "") > top ? recorded.get(id)! : top), "");
  };
  return { metrics, yearStart, series, levels, updatedAmong };
}

/** Scans `subset` of a Workspace's Metrics (the ones in use) into pair rows, in memory: the 200 most recently updated of them, every
 * pair that may be compared. Nothing here looks at a Metric outside `subset`, except that a Derived Metric's values come from its
 * inputs (the values a person sees of it are those). `related` decides which pairs are left out. */
async function scanSubset(ws: string, day: string, pick: (all: Metric[]) => Metric[], relatedOver: (all: Metric[]) => (a: number, b: number) => boolean, offered: readonly OfferedMetric[] = []): Promise<{ rows: PairRow[]; metrics: number; capped: boolean; notScanned: [number, number][] }> {
  const { metrics, yearStart, series, levels, updatedAmong } = await finalValues(ws, day);
  const chosen = pick(metrics);
  const updated = updatedAmong(chosen);
  const withValues = chosen.filter((m) => (series[m.slug]?.length ?? 0) > 0).map((m) => ({ id: m.id, period: m.period as Span, latest: updated(m) }));
  // An Offered Metric is looked at like one of the Workspace's own and counts against the same 200 Metrics and the same work allowance
  // (the scan runs once per target, so an Offer costs its source nothing more). It has values on its own Period only: a pair on a
  // Common Period it cannot be laid out on is left out, and two Offered Metrics are never paired with each other.
  const offeredIn = offered.filter((o) => o.series.length > 0).map((o) => ({ id: o.id, period: o.period as Span, latest: o.series[o.series.length - 1].period, points: o.series }));
  const offeredBy = new Map(offeredIn.map((o) => [o.id, o]));
  const levelsOf = (id: number, span: Span): Point[] | null => {
    const o = offeredBy.get(id);
    if (!o) return levels(id, span);
    return o.period === span ? o.points.filter((p) => p.period < periodStart(day, span, yearStart)).map((p) => ({ period: p.period, value: p.value })) : null;
  };
  const related = relatedOver(chosen);
  const looked = capMetrics([...withValues, ...offeredIn.map(({ id, period, latest }) => ({ id, period, latest }))]);
  const { rows, skipped } = scanPairsCounted(looked, levelsOf, (a, b) => (offeredBy.has(a) && offeredBy.has(b)) || (!offeredBy.has(a) && !offeredBy.has(b) && related(a, b)), day, yearStart);
  // A scan that ran out of work has not looked at every pair, as one that was capped has not looked at every Metric: it is recorded as capped.
  return { rows, metrics: looked.length, capped: withValues.length + offeredIn.length > looked.length || skipped.length > 0, notScanned: skipped };
}

/** The Metrics `mine` (the ones a person may see, in use) as the Heads-ups about one Metric look at them: the 200 most recently updated that have values, each with
 * its final levels on its own Period. Nothing here reads a Metric outside `mine`, except that a Derived Metric's values come from its inputs. */
async function singleLooks(ws: string, day: string, mine: Metric[], sees?: ReadonlySet<number>, targets: Record<number, Point[]> = {}): Promise<SingleLook[]> {
  const seen = new Set(mine.map((m) => m.id));
  // `sees` is everything the person may see (a Total's parts count though they are not looked at); `seen` only narrows what is read.
  const { series, levels, updatedAmong } = await finalValues(ws, day, (id) => (sees ?? seen).has(id), seen);
  const updated = updatedAmong(mine);
  const withValues = mine.filter((m) => (series[m.slug]?.length ?? 0) > 0);
  const looked = capMetrics(withValues.map((m) => ({ m, id: m.id, latest: updated(m) })));
  return looked.flatMap(({ m }) => {
    const points = levels(m.id, m.period as Span);
    return points && points.length > 0 ? [{ metric: m, points, targets: targets[m.id] }] : [];
  });
}

/** The Metrics in use: not archived, not hidden from lists (a Heads-up would name it, spec 0119), not a Rating (spec 0122: Heads-ups do not run on Steps), and showing values (a Derived Metric whose inputs its owner may no longer share shows none). */
const inUse = (metrics: Metric[]) => listable(metrics.filter((m) => !m.archived_at && !m.inputs_withheld && m.kind !== "rating"));

/** Whether two of `chosen` are related: one is worked out from the other (directly or through others of `chosen`), or both from the
 * same Metric of `chosen`. A Metric outside `chosen` is not followed, so a person's pairs never depend on one they may not see. */
function relatedAmong(chosen: Metric[]): (a: number, b: number) => boolean {
  const inputs = ingredients(chosen);
  const byId = new Map(chosen.map((m) => [m.id, m]));
  const share = (x: Set<number>, y: Set<number>) => [...x].some((id) => y.has(id));
  // A viewer of a Derived Metric already sees its formula, so two of them that name the same Metric in their formulas (even one the
  // viewer may not see: its slug is in the formula text they read) are related. Only the formulas' own words are compared: no
  // chain through a Metric outside `chosen` is followed, and nothing about such a Metric is looked at.
  const named = new Map(chosen.map((m) => [m.id, new Set(m.formula ? formulaInputs(m.formula) : [])]));
  const sameWord = (a: number, b: number) => [...named.get(a)!].some((slug) => named.get(b)!.has(slug));
  return (a, b) => builtFrom(byId.get(a)!, byId.get(b)!) || inputs.get(a)!.has(b) || inputs.get(b)!.has(a) || share(inputs.get(a)!, inputs.get(b)!) || sameWord(a, b);
}

/** Scans one Workspace and replaces its rows of the pair table: the 200 most recently updated Metrics in use and every pair that
 * may be compared (the same Period, or one step apart). Which pairs are related is NOT decided here (it is decided per person, over
 * the Metrics they may see, when the rows are read), so the rows depend on no one's sight. `today` is for tests. The caller has
 * claimed the scan. Reads and writes only this Workspace. */
export async function scanWorkspace(ws: string, scannedAt: string, today?: string, steps: { afterFlag?: () => Promise<void>; afterRows?: () => Promise<void> } = {}): Promise<ScanResult> {
  const day = today ?? (await workspaceToday(ws));
  // The Offered Metrics this Workspace's members are served now, read through the one read function (a `member` read is the same for every non-Guest member).
  const actor = await scanActor(ws);
  const offered: OfferedNow = actor ? await offeredNow(actor, "member", { withHeld: true }) : await offeredNow({ personId: "", workspaceId: ws, role: "member" }, "none");
  const { rows, metrics, capped } = await scanSubset(ws, day, inUse, () => () => false, offered.served);
  const record = async (flag: boolean) => {
    const { error } = await db().from("heads_up_scans").upsert({ workspace_id: ws, metrics, pairs: rows.length, capped: flag }, { onConflict: "workspace_id" });
    if (error) throw new Error("The scan could not be recorded.");
  };
  // The flag only ever gets STRICTER while rows are being replaced: a reader takes the table path only where the flag says the rows
  // were not chosen by the cap, so while the flag and the rows can disagree it must say "capped" (the safe path, a scan of the
  // person's own Metrics). It is made stricter first (old OR new), and the final value, false included, is written only after the
  // rows are all written and the stale ones deleted.
  const { data: before, error: readError } = await db().from("heads_up_scans").select("capped").eq("workspace_id", ws).maybeSingle();
  if (readError) throw new Error("The scan could not be recorded.");
  await record(Boolean(before?.capped) || capped);
  await steps.afterFlag?.();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await db().from("heads_up_pairs").upsert(rows.slice(i, i + CHUNK).map((r) => rowToDb(ws, r, scannedAt, offered.sources)), { onConflict: "workspace_id,metric_a,metric_b" });
    if (error) throw new Error("The pair table could not be written.");
  }
  // What this scan did not refresh is gone: a pair that can no longer be compared, or a Metric no longer in use.
  const { error: staleError } = await db().from("heads_up_pairs").delete().eq("workspace_id", ws).is("source_workspace_id", null).lt("scanned_at", scannedAt);
  if (staleError) throw new Error("The pair table could not be cleaned.");
  // A pair with an Offered Metric not refreshed goes too, unless its Offer stands and is only held back for a reason that can pass
  // (archived, the maker without sight for now): every read hides it until then. An Offer that ended already took its pairs.
  let staleOffered = db().from("heads_up_pairs").delete().eq("workspace_id", ws).not("source_workspace_id", "is", null).lt("scanned_at", scannedAt);
  const held = [...offered.held].filter((id) => Number.isSafeInteger(id) && id > 0);
  if (held.length) staleOffered = staleOffered.not("metric_a", "in", `(${held.join(",")})`).not("metric_b", "in", `(${held.join(",")})`);
  const { error: staleOfferedError } = await staleOffered;
  if (staleOfferedError) throw new Error("The pair table could not be cleaned.");
  await steps.afterRows?.();
  await record(capped);
  return { metrics, pairs: rows.length, capped };
}

/** The Heads-up job (the route is the job secret's): for every Workspace but the demo and those still being imported whose scan is not recent, scans it; then
 * drops pair-table rows older than 90 days. Answers counts only; a Workspace whose scan fails is counted and the rest go on. */
export async function headsUpJob(opts: { today?: string; budgetMs?: number } = {}): Promise<HeadsUpJobResult> {
  const result: HeadsUpJobResult = { workspaces: 0, scanned: 0, skipped: 0, failed: 0, pairs: 0, expired: 0, left: 0, told: 0 };
  const ids = await allRows<{ id: string }>((from, to) => db().from("workspaces").select("id").neq("id", DEMO_WORKSPACE_ID).is("closed_by_admin_at", null).is("importing_at", null).order("id").range(from, to));
  const started = Date.now();
  for (const [i, { id }] of ids.entries()) {
    if (Date.now() - started > (opts.budgetMs ?? MAX_CALL_MS)) { result.left = ids.length - i; break; }
    result.workspaces++;
    try {
      const { data, error } = await db().rpc("claim_heads_up_scan", { p_ws: id, p_every: `${SCAN_EVERY_HOURS} hours` });
      if (error) throw new Error("The scan could not be claimed.");
      if (!data) { result.skipped++; continue; }
      const scan = await scanWorkspace(id, data as string, opts.today);
      result.scanned++;
      result.pairs += scan.pairs;
      // Whoever asked for Heads-ups by message is told of what the new scan found (their own, within their week's cap).
      try {
        result.told += (await deliverHeadsUps(id, { budgetMs: Math.max(0, (opts.budgetMs ?? MAX_CALL_MS) - (Date.now() - started)) })).sent;
      } catch {
        log("a Workspace's messages failed");
      }
    } catch {
      // The words stay out of the log: a Workspace's own text may be in a database error.
      log("a Workspace's scan failed");
      result.failed++;
    }
  }
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  const { count } = await db().from("heads_up_pairs").delete({ count: "exact" }).lt("scanned_at", cutoff).neq("workspace_id", DEMO_WORKSPACE_ID);
  result.expired = count ?? 0;
  // Ended "told" rows older than 30 days are forgotten, also those of people who no longer ask for messages.
  await db().from("heads_up_told").delete().not("ended_at", "is", null).lt("told_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  return result;
}

// A person's own Heads-ups over a Workspace that is over the cap: from what is kept for exactly this signature, or one scan started
// within their budget (a few at once in this process, the job in a lane of its own so it cannot starve a page; the others wait
// their turn, a few at most). Over their own budget with nothing kept for exactly this signature, it says so and tells nothing: it
// never answers from a result worked out over other Metrics. The job reads what is kept but keeps nothing, so it cannot push a
// page's result out.
// `slot` (the What changed window) only names where the kept result and the scan under way are held; the count of scans and the lane are the person's, whatever the slot.
async function ownHeads<T>(ws: string, person: string, sig: string, now: number, lane: "page" | "job", compute: () => Promise<T>, slot = ""): Promise<T> {
  const who = `${ws}:${person}`;
  const at = slot ? `${who}#${slot}` : who;
  const kept = budget.fresh(at, sig, now) as T | undefined;
  if (kept) return kept;
  const running = underway.get(at);
  if (running && running.sig === sig) return running.heads as Promise<T>;
  if (!budget.mayScan(who, now)) {
    const old = budget.stale(at, sig, now) as T | undefined;
    if (old) return old;
    throw new Error("Heads-ups could not be read. Try again in a moment.");
  }
  // Counted only when the lane admits it (a refused call used no scan), and by the person across all their Workspaces for the line.
  const heads = (lane === "job" ? jobLane : pageLane)(async () => { budget.scanned(who, now); return compute(); }, person).then((r) => {
    if (lane === "page") {
      budget.keep(at, sig, r, now);
      if (slot) {
        const slots = (slotsOf.get(who) ?? []).filter((k) => k !== at).concat(at);
        while (slots.length > SLOTS_PER_PERSON) budget.drop(slots.shift()!);
        slotsOf.set(who, slots);
      }
    }
    return r;
  });
  underway.set(at, { sig, heads });
  // Whatever happens, the scan is no longer under way when it is over, so the next call starts its own.
  const done = () => { if (underway.get(at)?.heads === heads) underway.delete(at); };
  heads.then(done, done);
  return heads;
}

/** The Heads-ups a person may be told, strongest first: only about Metrics they may see that are in use, from pair rows for those
 * Metrics alone, and nothing that depends on a Metric they may not see: the cap of 200 Metrics, the pairs left out as related and
 * the count of pairs for the correction are all worked out over the Metrics they see. Where the Workspace's own scan was capped
 * (it has more than 200 Metrics in use, which a person may not see), their pairs are scanned now over their own Metrics, so the
 * cap cannot have left out a pair of theirs for the sake of one of someone else's. A person who sees fewer than two Metrics gets
 * none about two; the ones about one Metric (final values only, the correction over their own Metrics alone) need one. Takes the
 * Actor first; an Access Key is not an Actor here. */
export async function listHeadsUps(actor: Actor, opts: { now?: number; lane?: "page" | "job"; audience?: OfferedAudience } = {}): Promise<HeadsUp[]> {
  return (await listHeadsUpsWith(actor, opts)).heads;
}

/** The Metric a Heads-up is about, as its person may be shown it. */
export type HeadsUpMetric = { id: number; name: string; slug: string };

/** `listHeadsUps` and, with it, the name and slug of every Metric the person sees and that is in use (what a list needs to name
 * the Metrics of a Heads-up without reading them twice). Only Metrics the person may see are in `metrics`. */
export async function listHeadsUpsWith(actor: Actor, opts: { now?: number; lane?: "page" | "job"; audience?: OfferedAudience } = {}): Promise<{ heads: HeadsUp[]; metrics: Map<number, HeadsUpMetric> }> {
  const ws = actor.workspaceId;
  const metrics = await getOrdinaryMetrics(ws);
  // A key (audience "beyond") is outside the members: calculated Metrics over offered numbers not opened beyond members are not its to read (spec 0104).
  const seen = opts.audience === "beyond" ? await visibleToPrograms(ws, actor.personId, metrics) : await visibleMetricIds(ws, actor.personId, metrics);
  const mine = inUse(metrics.filter((m) => seen.has(m.id)));
  if (mine.length === 0) return { heads: [], metrics: new Map() };
  // Offered Metrics only for who is told what they are: a non-Guest member for `member`, a key for `beyond` with the Offer's switch.
  // No audience (a message, a caller that did not say) means none, and a Guest never gets one.
  const offered = await offeredNow(actor, actor.role === "guest" ? "none" : opts.audience ?? "none");
  const names = new Map([...mine.map((m) => [m.id, m.name] as const), ...offered.served.map((o) => [o.id, o.name] as const)]);
  const [style, yearStart, day] = await Promise.all([numberStyleOf(ws), yearStartOf(ws), workspaceToday(ws)]);
  const ctx = { style, yearStart };
  // The Heads-ups about two Metrics: a person who sees fewer than two has none.
  const pairs = mine.length + offered.served.length < 2 ? [] : await pairHeadsUps(actor, mine, names, ctx, day, opts, offered);
  const singles = await singleHeads(actor, metrics, mine, ctx, day, opts);
  // An Offered Metric is named by its id and name alone (no slug: it is not a Metric of this Workspace to open).
  const named = new Map<number, HeadsUpMetric>([...mine.map((m) => [m.id, { id: m.id, name: m.name, slug: m.slug }] as const), ...offered.served.map((o) => [o.id, { id: o.id, name: o.name, slug: "" }] as const)]);
  return { heads: [...pairs, ...singles], metrics: named };
}

// What a kept result is matched against, besides which Metrics: names, slugs and formulas (the rule for related pairs) and the number style.
const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// The Heads-ups about two Metrics among `mine`; see listHeadsUps.
async function pairHeadsUps(actor: Actor, mine: Metric[], names: Map<number, string>, ctx: { style: NumberStyle; yearStart: YearStart }, day: string, opts: { now?: number; lane?: "page" | "job" }, offered: OfferedNow): Promise<HeadsUp[]> {
  const ws = actor.workspaceId;
  // One statement answers both whether the table's rows were chosen by the cap and, only if not, the rows: they are read from one
  // snapshot, so a scan running meanwhile cannot make them disagree (and while it runs the flag only gets stricter).
  const { data: answer, error: readError } = await db().// p_ids holds the Offered Metrics served NOW: a stored pair of one that is not (ended, archived, not allowed to this audience) is not returned, whatever the table holds.
  rpc("visible_heads_up_pairs_light", { p_ws: ws, p_ids: [...mine.map((m) => m.id), ...offered.served.map((o) => o.id)] });
  // Fail closed: without the answer, nothing is told.
  if (readError || !answer) throw new Error("Heads-ups could not be read. Try again in a moment.");
  const { capped, columns, rows: stored } = answer as { capped: boolean; columns: string[]; rows: unknown[][] };
  // Pairs one of whose Metrics is worked out from the other, or both from the same, are left out: over the Metrics they see.
  const make = (rows: PairRow[], notScanned: readonly (readonly [number, number])[] = []) => {
    const related = relatedAmong(mine);
    const own = new Set(mine.map((m) => m.id));
    // Two Offered Metrics are never a pair; one of the person's own with an Offered one is related to nothing (no formula of ours names it).
    const unrelated = (a: number, b: number) => names.has(a) && names.has(b) && (own.has(a) || own.has(b)) && (!own.has(a) || !own.has(b) || !related(a, b));
    // Only the pairs this person could have been told about count as not scanned: not one with a Metric they may not see, nor a related pair.
    return headsUpsFrom(rows.filter((r) => unrelated(r.a, r.b)), names, ctx, notScanned.filter(([a, b]) => unrelated(a, b)).length);
  };
  const extra = hashOf([ctx, mine.map((m) => [m.id, m.name, m.slug, m.formula ?? null]), offered.served.map((o) => [o.id, o.name, o.period, o.series.length, o.series.at(-1)?.period ?? null, o.series.at(-1)?.value ?? null])]);
  return capped
    ? await ownHeads(ws, actor.personId, signature([...mine.map((m) => m.id), ...offered.served.map((o) => o.id)], extra), opts.now ?? Date.now(), opts.lane ?? "page", async () => {
        const alone = await scanSubset(ws, day, () => mine, () => () => false, offered.served);
        return make(alone.rows, alone.notScanned);
      })
    : make(rowsFromLists(columns, stored));
}

/** How long the Heads-ups about one Metric each stand once worked out (the budget's KEEP_MS), unless something they rest on changed. */
export const SINGLE_KEEP = "10 minutes";

// What the values of `mine` (and of the Metrics a Derived one is worked out from) are right now, as one hash: how many values there
// are and when the latest was recorded, how many periods wait for Approval or are sent back, per chunk of Metrics. A value added,
// corrected, approved, sent back or removed changes it, so a kept result is never shown for values that are no longer there. It
// holds nothing a person receives: it is only compared.
async function valuesFingerprint(ws: string, all: Metric[], mine: Metric[]): Promise<string> {
  const inputs = ingredients(all);
  const ids = [...new Set(mine.flatMap((m) => [m.id, ...(inputs.get(m.id) ?? [])]))].sort((a, b) => a - b);
  const parts: unknown[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    const [obs, states] = await Promise.all([
      db().from("observations").select("created_at", { count: "exact" }).eq("workspace_id", ws).in("metric_id", chunk).order("created_at", { ascending: false }).limit(1),
      db().from("period_states").select("period_start, state", { count: "exact" }).eq("workspace_id", ws).in("metric_id", chunk).in("state", [...NOT_FINAL_STATES]).order("period_start", { ascending: false }).limit(1),
    ]);
    if (obs.error || states.error) throw new Error("Heads-ups could not be read. Try again in a moment.");
    parts.push([obs.count, obs.data?.[0]?.created_at ?? null, states.count, states.data?.[0]?.period_start ?? null]);
  }
  return hashOf(parts);
}

// The Heads-ups about one Metric each, from the final values of the Metrics the person sees, with the correction over those alone.
// Reading the values is the costly part, so the finished Heads-ups are kept (the budget's lane and counts, as for a capped Workspace's
// pairs) for SINGLE_KEEP, matched against exactly what they rest on: the Metrics the person sees and each one's name, Period, Polarity,
// Target Range and unit, the number style and today's period (a Heads-up is only about periods near today), and a fingerprint of the
// values. Over their own budget with nothing kept for exactly that, these kinds are left out (the rest of the list stands).
async function singleHeads(actor: Actor, all: Metric[], mine: Metric[], ctx: { style: NumberStyle; yearStart: YearStart }, day: string, opts: { now?: number; lane?: "page" | "job" }): Promise<HeadsUp[]> {
  const ws = actor.workspaceId;
  try {
    // A target for one period is judged instead of the Target Range, so the kept result rests on these too.
    const targets = await targetSeriesOf(ws, mine.map((m) => m.id));
    const make = async () => singleHeadsUpsFrom(await singleLooks(ws, day, mine, undefined, targets), { ...ctx, today: day });
    const rests = hashOf([ctx, day, targets, mine.map((m) => [m.id, m.name, m.slug, m.formula ?? null, m.total?.open ?? null, m.period, m.polarity, m.target_min, m.target_max, m.unit, m.unit_position, m.decimals, m.aggregation])]);
    const sig = signature(mine.map((m) => m.id), `${rests}|${await valuesFingerprint(ws, all, mine)}`);
    return await ownHeads(ws, `${actor.personId}~single`, sig, opts.now ?? Date.now(), opts.lane ?? "page", make);
  } catch {
    return [];
  }
}

/** The What changed widget's reading (spec 0126), through the same budget as the Heads-ups about one Metric: `rank` works the final values of `mine` into the small finished answer, and only that is kept
 * (a few minutes, for exactly the same Metrics, values and `extra`: the window and what was told), never the values themselves. A scan runs only within the person's own budget and lane.
 * Returns null (the widget says "too many to rank now") when the budget is used up with nothing kept. */
export async function budgetedRank<T>(actor: Actor, all: Metric[], mine: Metric[], visible: ReadonlySet<number>, day: string, extra: string, rank: (looks: SingleLook[]) => T, opts: { now?: number } = {}): Promise<T | null> {
  const ws = actor.workspaceId;
  try {
    const rests = hashOf([day, extra, [...visible].sort((a, b) => a - b), mine.map((m) => [m.id, m.slug, m.name, m.formula ?? null, m.total?.open ?? null, m.period, m.polarity, m.unit, m.unit_position, m.decimals, m.aggregation])]);
    const sig = signature(mine.map((m) => m.id), `${rests}|${await valuesFingerprint(ws, all, mine)}`);
    return await ownHeads(ws, `${actor.personId}~changed`, sig, opts.now ?? Date.now(), "page", async () => rank(await singleLooks(ws, day, mine, visible)), hashOf(extra).slice(0, 12));
  } catch {
    return null;
  }
}
