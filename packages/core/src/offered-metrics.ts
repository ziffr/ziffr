// Offered Metrics (GLOSSARY: Offer, Offered Metric, Accepts Offers; spec 0088 ticket 2, #1991): the ONE function that lets a
// person of a target Workspace read a Metric another Workspace of the same Organisation has offered to it.
//
// Why a path of its own: `visibleMetricIds` is the choke point about 60 features read, so widening it would hand an Offered
// Metric to all of them at once. This file adds nothing to it and no existing reader calls this one; each feature is switched
// on by name in a later ticket. Everything is decided here, on every call, against the live rows (never a cached answer):
//
//   1. the ids are whole numbers, at most MAX_OFFERED_METRICS of them, and the audience is named (`member` or `beyond`);
//   2. the caller is a person or an Access Key of Ziffr (never a Feed, Webhook or Recipient); a key reads as `beyond` (D1)
//      and needs the scope that reads Metrics;
//   3. the target Workspace accepts Offers and is not the demo, a Practice Workspace or a Trial Workspace;
//   4. the caller is a member of the target now: not a Guest for `member`; any role for `beyond`, which then also needs
//      the Offer's switch (a Contact or a Stand-in without membership is nobody);
//   5. an Offer of this Metric to this target exists and is not withdrawn; for `beyond` its `beyond_members` switch is on;
//   6. the source Workspace is in the same Organisation as the target, does not hold what goes out, and is not the demo,
//      Practice or Trial either;
//   7. the Metric still belongs to the Offer's source Workspace, is not archived, and is not a Total (a Total's numbers
//      depend on who reads, which an Offer cannot carry);
//   8. someone still stands behind the Offer (D3, see `standsBehind`);
//   9. only then the data is opened with the SOURCE Workspace's key and cut to what an Offer carries.
//
// Every refusal is the same `null`, whatever its reason (never offered, withdrawn, target not accepting, ended, refused), so
// a member cannot tell which ids were once offered. The reason is not returned; nothing keyed to the source reaches the caller
// (no slug, formula, input, Finding, Note, Share, Submitter, Workflow or Workspace Key).
import { carriedRange } from "./allowed-range-carry";
import { Forbidden, type Actor, type KeyActor } from "./actor";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { getBreakdowns, getMetrics, getSeriesOf, withInputs, getSeriesValues } from "./workspace-data";
import { NOT_FINAL_STATES } from "./value-state";
import { lastChanged } from "./export-changed";
import { offersAreOn } from "./accepts-offers";
import type { BreakdownRow, Format, Metric, Period, Point, Polarity, UnitPosition } from "./types";

/** Most Metric ids one call may name, as the other readers that take ids from a browser. */
export const MAX_OFFERED_METRICS = 200;

/** Who is asking: `member` is a person for themselves on a screen or an export in the target; `beyond` is every call made
 * on someone's behalf (View Links of every kind, Deck shares, Guests, Access Keys, API, MCP) and needs the Offer's switch. */
export type OfferAudience = "member" | "beyond";

/** What an Offer carries of a Metric, and nothing else (spec 0088, "What an Offer carries"): words, how to write its
 * numbers, its Target (range and Target Series), its final values and Breakdown labels, the Owner's name (`member` only) and the source's name. */
export type OfferedMetric = {
  /** The Metric's id in the source: the key the caller asked with, never a slug (slugs repeat across Workspaces). */
  id: number;
  name: string;
  description: string;
  unit: string;
  unit_position: UnitPosition;
  format: Format;
  decimals: number;
  period: Period;
  polarity: Polarity;
  target_min: number | null;
  target_max: number | null;
  /** The Target Series points of the periods in `series`, and of no other: a target for a period without a final value (a plan
   * ahead) never leaves the source. Absent when there is none; the range then applies (spec 0100, issue #2525). */
  target_series?: Point[];
  /** The source Metric's Allowed range, read-only (the receiver cannot change it): present only for `member` and only when the Metric has one; never for `beyond`, a Derived Metric or a Total (spec 0107). */
  allowed_min?: number | null;
  allowed_max?: number | null;
  /** The name of the source Workspace. */
  source_workspace_name: string;
  /** The Metric Owner's name for `member`; null for `beyond` (outsiders read "Someone" unless a link shows names). */
  owner_name: string | null;
  /** Final values only: a period waiting for Approval, sent back or still a running total is left out. */
  series: Point[];
  /** Breakdown labels and values per period, of final periods only; empty for a Derived Metric. */
  breakdowns: Record<string, BreakdownRow[]>;
};

type Row = Record<string, unknown>;
const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const READ_FAILED = "Offered Metrics could not be read. Try again in a moment.";

/** The Metrics of the source Workspaces this person may read as Offered Metrics in the actor's Workspace, by the id asked
 * for: the offered data, or null (one answer for every kind of refusal). Throws Forbidden only for a malformed request. */
export async function readOfferedMetrics(actor: Actor | KeyActor, ids: unknown, audience: OfferAudience): Promise<Record<number, OfferedMetric | null>> {
  return readServed(actor, ids, audience, carry);
}

/** Only the names (and source Workspace names) of the Offered Metrics this person may read, as `member`: decided exactly as
 * `readOfferedMetrics` decides (one set of checks), without reading a value. For lists to pick from, drawn on every pick (#2838). */
export async function readOfferedNames(actor: Actor, ids: unknown): Promise<Record<number, { name: string; source: string } | null>> {
  return readServed(actor, ids, "member", async (_id, source, _all, served) => new Map(served.map((m) => [m.id, { name: m.name, source }])));
}

/** The checks of an Offer, with `open` to say what is taken from the Metrics that pass them. */
async function readServed<T>(actor: Actor | KeyActor, ids: unknown, audience: OfferAudience, open: (sourceId: string, sourceName: string, all: Metric[], served: Metric[], withOwner: boolean) => Promise<Map<number, T>>): Promise<Record<number, T | null>> {
  if (!Array.isArray(ids) || ids.length > MAX_OFFERED_METRICS || !ids.every(isId)) throw new Forbidden("Ask for at most 200 Metrics by id.");
  if (audience !== "member" && audience !== "beyond") throw new Forbidden("Say who is asking.");
  const wanted = [...new Set(ids as number[])];
  const out: Record<number, T | null> = Object.fromEntries(wanted.map((id) => [id, null]));
  if (!wanted.length) return out;
  // A Feed, a Webhook or a Recipient is nobody here, whatever the type says (they have no person).
  const who = actor as unknown as Record<string, unknown>;
  if (typeof who.personId !== "string" || typeof who.workspaceId !== "string" || who.feed || who.webhook || who.recipient) return out;
  // An Access Key's value leaves to a program Ziffr cannot see: always `beyond` (D1), and only with the scope that reads Metrics.
  // `key: null` or `undefined` is a person; both must answer alike (a null must not throw).
  const key = (who.key ?? undefined) as KeyActor["key"] | undefined;
  const personId = who.personId;
  if (key != null && (!Array.isArray(key.scopes) || !key.scopes.includes("metrics:read"))) return out;
  const beyond = audience === "beyond" || key != null;
  const target = who.workspaceId as string;

  // 3. The target: accepts Offers, an ordinary Workspace. Read live, as a Workspace's kind can change.
  const targetRow = await workspaceRow(target);
  if (!targetRow || targetRow.accepts_offers !== true || !ordinary(targetRow)) return out;

  // 4. The caller is a member of the target now (the role they carry is not trusted: it is read again).
  const mine = await db().from("memberships").select("role").eq("workspace_id", target).eq("user_id", personId as string).maybeSingle();
  if (mine.error) throw new Error(READ_FAILED);
  const role = mine.data?.role as string | undefined;
  if (!role || !["owner", "admin", "member", "guest"].includes(role)) return out;
  if (!beyond && role === "guest") return out;

  return serve(target, targetRow, wanted, beyond, out, open);
}

/** The Workspace columns that decide, as stored; null when it is gone. */
async function workspaceRow(id: string): Promise<Row | null> {
  return (await workspaceRows([id])).get(id) ?? null;
}
/** The Workspace columns that decide, as stored, for several ids at once. */
export async function workspaceRows(ids: string[]): Promise<Map<string, Row>> {
  const { data, error } = await db().from("workspaces").select("id, name, organisation_id, accepts_offers, practice_for, trial_ends_at, hold_sending, kit_demo_data_at").in("id", ids);
  if (error) throw new Error(READ_FAILED);
  return new Map((data ?? []).map((w) => [w.id as string, w as Row]));
}
/** Whether a source Workspace serves none of its Offers: it holds what goes out, or holds Demo Data (spec 0136). */
export const sourceHeld = (src: Row) => src.hold_sending === true || Boolean(src.kit_demo_data_at);
/** Steps 6 and 7 as one pure rule, so a stale state the database refuses to build can still be tested: the source is an ordinary
 * Workspace of the target's Organisation, and the Metric still belongs to it and is not archived. Exported for tests only. */
export function offerHolds(sourceId: string, src: Row | undefined, target: Row, metric: Row | undefined): boolean {
  return Boolean(src && ordinary(src) && !sourceHeld(src) && src.organisation_id !== null && src.organisation_id === target.organisation_id
    && metric && metric.workspace_id === sourceId && metric.archived_at === null);
}
/** Whether a Workspace row is an ordinary one for an Offer. Exported for tests only. */
export const isOrdinaryWorkspace = (w: Row) => ordinary(w);
/** Neither the demo, nor a Practice Workspace, nor a Trial Workspace (spec 0088 open question 5; the pool uses the same marks). */
const ordinary = (w: Row) => w.id !== DEMO_WORKSPACE_ID && w.practice_for === null && w.trial_ends_at === null;

/** The Workspace Role of each of these people in one Workspace now (absent: not a member). */
export async function memberRoles(ws: string, people: (string | null)[]): Promise<Map<string, string>> {
  const list = [...new Set(people.filter((p): p is string => typeof p === "string"))];
  if (!list.length) return new Map();
  const { data, error } = await db().from("memberships").select("user_id, role").eq("workspace_id", ws).in("user_id", list);
  if (error) throw new Error(READ_FAILED);
  return new Map((data ?? []).map((r) => [r.user_id as string, r.role as string]));
}

/** Whether a Metric's numbers can be carried by an Offer at all: not a Total (its numbers depend on who reads), not a Derived Metric
 * that reads a Total or shows no values because its owner may no longer share an input. Archived is separate: an archived Metric's
 * Offer only pauses. One rule for the read function and for making an Offer (offers.ts). */
export function carriesInOffer(m: Pick<Metric, "total" | "reads_total" | "inputs_withheld"> & { uses_offered_inputs?: boolean | null; kind?: string | null }): boolean {
  // A Rating (spec 0122) is not offered: its Steps mean something only with their Scale, and the receiving side (Alerts, calculations, Analyses) takes figures.
  // Said here so that no read serves one, even an Offer that exists from before; makeOffer also says it in words.
  // Spec 0104 D3, no chains: a calculated Metric over offered inputs is never offered on (the column arrives with ticket 2; an Offered
  // Metric itself is not a Metric of the target at all, so `offerable` never finds one). Checked here on every read and at making.
  return !(m.kind === "rating" || m.total || m.reads_total || m.inputs_withheld || m.uses_offered_inputs);
}

/** Who may offer a Metric: a Workspace Owner, or its current Metric Owner (an Admin only for a Metric they own). Pure; exported for tests. */
export function mayOffer(role: string | undefined, maker: string, metricOwner: string): boolean {
  return role !== undefined && (role === "owner" || maker === metricOwner);
}

/** D3 (spec 0088, decided 2026-12-04, as for Release Lists): an Offer is served only while its MAKER (`created_by`) still is a
 * member of the source with the right to offer this Metric and still sees it. The current Metric Owner does not keep it alive;
 * an erased maker (null) means not served. Checked live on every read; fails closed. */
export async function standsBehind(m: Metric, maker: string | null, members: Map<string, string>, sees: (person: string) => Promise<Set<number>>): Promise<boolean> {
  if (maker === null || !mayOffer(members.get(maker), maker, m.owner_id)) return false;
  return (await sees(maker)).has(m.id);
}

/** Opens what an Offer carries for the served Metrics of one source: final values only, cut to the fields of OfferedMetric. */
async function carry(sourceId: string, sourceName: string, all: Metric[], served: Metric[], withOwner: boolean): Promise<Map<number, OfferedMetric>> {
  const ids = served.map((m) => m.id);
  // A Derived Metric is computed from inputs that may wait for Approval too, so their periods are left out as well.
  const inputs = withInputs(all, ids);
  const waiting = await db().from("period_states").select("metric_id, period_start").eq("workspace_id", sourceId).in("state", [...NOT_FINAL_STATES]).in("metric_id", inputs);
  if (waiting.error) throw new Error(READ_FAILED);
  const notFinal = (metricId: number, period: string) => (waiting.data ?? []).some((r) => r.metric_id === metricId && r.period_start === period);
  const derived = (m: Metric) => Boolean(m.formula);
  const wiring = (m: Metric) => (derived(m) ? withInputs(all, [m.id]) : [m.id]);
  const [series, { targets }, breakdowns] = await Promise.all([getSeriesOf(sourceId, all, ids), getSeriesValues(sourceId, ids), getBreakdowns(sourceId, ids.filter((id) => !derived(all.find((m) => m.id === id)!)))]);
  const names = withOwner ? await ownerNames(served.map((m) => m.owner_id)) : new Map<string, string>();
  return new Map(served.map((m) => {
    const final = (period: string) => !wiring(m).some((id) => notFinal(id, period));
    const values = (series[m.slug] ?? []).filter((p) => final(p.period)).map((p) => ({ period: p.period, value: p.value }));
    // Cut to the periods that are carried (AGENTS rule 3): visibility of a target follows visibility of its value.
    const shown = new Set(values.map((p) => p.period));
    const aimed = (targets[m.id] ?? []).filter((p) => shown.has(p.period));
    const data: OfferedMetric = {
      id: m.id, name: m.name, description: m.description ?? "", unit: m.unit, unit_position: m.unit_position, format: m.format, decimals: m.decimals,
      period: m.period, polarity: m.polarity, target_min: m.target_min, target_max: m.target_max,
      // The range is for people inside the receiving Workspace only (AGENTS rule 3): outsiders (`beyond`, no owner name) get none.
      ...(withOwner ? carriedRange(m) : {}),
      source_workspace_name: sourceName,
      owner_name: withOwner ? names.get(m.owner_id) ?? null : null,
      series: values,
      ...(aimed.length ? { target_series: aimed } : {}),
      breakdowns: Object.fromEntries(Object.entries(breakdowns[m.id] ?? {}).filter(([period]) => final(period))),
    };
    return [m.id, data] as const;
  }));
}

/** Names of members (never sealed). */
async function ownerNames(people: string[]): Promise<Map<string, string>> {
  const { data, error } = await db().from("profiles").select("id, name").in("id", [...new Set(people)]);
  if (error) throw new Error(READ_FAILED);
  return new Map((data ?? []).map((p) => [p.id as string, String(p.name)]));
}

/** Steps 5 to 9 of the checks: the live Offers of these Metrics to a target that takes them, and what still stands behind each. */
async function serve<T>(target: string, targetRow: Row, wanted: number[], beyond: boolean, out: Record<number, T | null>, open: (sourceId: string, sourceName: string, all: Metric[], served: Metric[], withOwner: boolean) => Promise<Map<number, T>>): Promise<Record<number, T | null>> {
  // 5. Live Offers of these Metrics to this target.
  const offers = await db().from("offers").select("metric_id, source_workspace_id, beyond_members, created_by").eq("target_workspace_id", target).in("metric_id", wanted).is("withdrawn_at", null);
  if (offers.error) throw new Error(READ_FAILED);
  const live = (offers.data ?? []).filter((o) => !beyond || o.beyond_members === true);
  if (!live.length) return out;

  // 6. and 7. The source Workspaces and the Metrics as stored (raw columns that decide; nothing is opened yet).
  const sources = await workspaceRows([...new Set(live.map((o) => o.source_workspace_id as string))]);
  const metricRows = await db().from("metrics").select("id, workspace_id, owner_id, archived_at").in("id", live.map((o) => o.metric_id as number));
  if (metricRows.error) throw new Error(READ_FAILED);
  const stored = new Map((metricRows.data ?? []).map((m) => [m.id as number, m as Row]));
  const standing = live.filter((o) => offerHolds(o.source_workspace_id as string, sources.get(o.source_workspace_id as string), targetRow, stored.get(o.metric_id as number)));

  // 8. and 9. Per source Workspace: whether its maker still stands behind each Offer, then the data, opened with that Workspace's key.
  for (const sourceId of [...new Set(standing.map((o) => o.source_workspace_id as string))]) {
    const offered = standing.filter((o) => o.source_workspace_id === sourceId);
    const metrics = await getMetrics(sourceId); // opened with the source Workspace's key
    const seen = new Map<string, Promise<Set<number>>>();
    const sees = (person: string) => seen.get(person) ?? seen.set(person, visibleMetricIds(sourceId, person, metrics)).get(person)!;
    const members = await memberRoles(sourceId, offered.map((o) => o.created_by as string | null));
    const served: Metric[] = [];
    for (const o of offered) {
      const m = metrics.find((x) => x.id === o.metric_id);
      // A Total's numbers depend on who reads; a Derived Metric whose owner may no longer share an input, or that reads a
      // Total, shows no values: none of them can be carried by an Offer.
      if (!m || !carriesInOffer(m) || m.archived_at) continue;
      if (await standsBehind(m, o.created_by as string | null, members, sees)) served.push(m);
    }
    if (!served.length) continue;
    const opened = await open(sourceId, sources.get(sourceId)!.name as string, metrics, served, !beyond);
    for (const [id, data] of opened) out[id] = data;
  }
  return out;
}

/** An Offered Metric as an Export Run writes it (spec 0132), with when each period's value last changed. */
export type ExportedOffer = OfferedMetric & { changed: Record<string, string> };

/** For an Export Run, which no person asks for (spec 0132): the Offers to this Workspace that reach beyond its members, judged
 * with every check `readOfferedMetrics` makes for that audience and nobody's rights. Without `values` only names are read. */
export async function offeredBeyondMembers(targetWorkspaceId: string, ids: number[], values: boolean): Promise<Record<number, ExportedOffer | { name: string } | null>> {
  const wanted = [...new Set(ids.filter(isId))];
  const out: Record<number, ExportedOffer | { name: string } | null> = Object.fromEntries(wanted.map((id) => [id, null]));
  if (!wanted.length || !(await offersAreOn())) return out;
  const targetRow = await workspaceRow(targetWorkspaceId);
  if (!targetRow || targetRow.accepts_offers !== true || !ordinary(targetRow)) return out;
  for (let at = 0; at < wanted.length; at += MAX_OFFERED_METRICS) {
    await serve<ExportedOffer | { name: string }>(targetWorkspaceId, targetRow, wanted.slice(at, at + MAX_OFFERED_METRICS), true, out, async (sourceId, sourceName, all, served) => {
      if (!values) return new Map(served.map((m) => [m.id, { name: m.name }]));
      const [carried, changed] = await Promise.all([carry(sourceId, sourceName, all, served, false), lastChanged(sourceId, withInputs(all, served.map((m) => m.id)))]);
      return new Map([...carried].map(([id, m]) => {
        const times: Record<string, string> = {};
        for (const input of withInputs(all, [id])) for (const [period, at] of Object.entries(changed[input] ?? {})) if (!times[period] || at > times[period]) times[period] = at;
        return [id, { ...m, changed: times }];
      }));
    });
  }
  return out;
}
