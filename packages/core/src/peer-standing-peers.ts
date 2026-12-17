// The peers of a standing, for a person (GLOSSARY: Peer standing, Peers, Metric, Period, Approval; spec 0097, ticket 3). The Analysis
// itself (the gate, the arithmetic, the words) is the paid feature in ee/peer-standing and cannot be imported from here; this is the
// open core's half: which Metrics the person may use as peers, and each peer's final value in one period, read once, for them only.
//
// Visibility (AGENTS.md rule 3): the Actor comes first and only Metrics they see (visibleMetricIds: Shares, Groups, Tokens, Stand-ins)
// are read. A Metric they may not see gets the very words a Metric that does not exist gets (NOT_AVAILABLE), so neither its existence
// nor its name can be learnt by asking. What goes back is a name, a value and the Metric's own unit, direction and period; the id is the
// caller's handle, as a text, and must not leave the server.
// Offered peers (spec 0097 ticket 4, spec 0100): a Metric another Workspace offers to this one is read ONLY through the analysis
// adapter `offeredForPicker` (audience member, a person for themselves, the Offer's final values cut to the window), never by a read of
// its own, so a Guest, a key, a link or a sent message gets none and the one NOT_AVAILABLE. What an Offer does not show is not here.
// A peer whose Offer has ended drops out on the next read, through `reduceSlots` (the one reduced result), only when it is on the
// person's own canvas and not an own Metric; the result then says "n of m inputs used" with no name. Offered values are final by
// construction, so they need no Approval filter.
// Values waiting for Approval do not count: a period is dropped when the peer, or any Metric its number is worked out from, has that
// period still waiting or sent back (value-state.ts, the rule Heads-ups follow), so no standing rests on a number nobody approved.
// Only whole periods count (a period still running, or one with a part of its shorter periods missing, has no value), and every
// reduction to a longer period goes through seriesBy, the one place that combines periods; an Aggregation of none is refused there.
// What the browser sends (ids, a day) is untrusted: read with limits, refused in words.
import { RATING_NOT_ANALYSED } from "./rating-scale";
import type { Actor } from "./actor";
import { seriesFor, visibleMetricIds } from "./access";
import { NOT_AVAILABLE } from "./analysis-picker";
import { NO_LONGER_AVAILABLE, cutOffered, offeredForPicker, offeredOnMyCanvas, windowNotes } from "./offered-canvas";
import { inputsUsedNote, reduceSlots } from "./offered-saved-analysis";
import type { SlotDef } from "./method-picker";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { commonPeriod } from "./correlation";
import { resolverFrom, seriesBy } from "./display-periods";
import type { NumberStyle } from "./number-style";
import { periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import type { ChartUnit } from "./result-chart";
import { unapprovedTotals } from "./total-parts";
import type { Format, Metric, Point, Polarity } from "./types";
import { NOT_FINAL_STATES } from "./value-state";
import { allRows, getMetrics, mustRead, withInputs } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";
import { workspaceToday } from "./workspace-clock";

/** The most peers one request may name (spec 0097, the top of every allowance). */
export const MOST_PEERS = 50;
/** The fewest peers with a final value for a period to be the default (spec 0097, decision 2). */
export const DEFAULT_PERIOD_PEERS = 3;

/** One peer for one period, as the Method takes it: the id is a text and is the caller's own handle, never sent on. */
export type PeerRow = { id: string; name: string; value: number | null; unit: string; format: Format; polarity: Polarity; period: string };

/** A request as the browser sends it, read with limits: whole positive ids, each once, and a day inside the period wanted. */
export type PeerRequest = { ids: number[]; on: string | null };

// The one Slot of the standing, as `reduceSlots` takes it: 3 to 50 Metrics (spec 0097, decision 1).
const PEERS_SLOT: SlotDef = { id: "peers", question: "Which Metrics measure the same thing?", many: { min: DEFAULT_PERIOD_PEERS, max: MOST_PEERS } };

/** How many periods "Show the numbers" goes back, the chosen one included (spec 0097, ticket 5). */
export const PERIODS_SHOWN = 4;

/** What a standing needs of the peers: their values for one period, what they measure, and how this Workspace writes numbers. */
export type PeerValues =
  | { ok: true; span: Span; period: string; rows: PeerRow[]; /** The periods before it, newest first, for the table over time: the same peers and the same final-value rules, each period on its own. */ earlier: { period: string; rows: PeerRow[] }[]; measure: ChartUnit; style: NumberStyle; yearStart: YearStart; /** Words for under the result: how many picked peers were used, the window of offered values; they name no peer. */ notes: string[]; /** True when a peer is an Offered Metric: the result is as outward as that. */ offered: boolean }
  | { ok: false; message: string };

/** Reads what the browser sent: `peers` a list of ids, `on` an optional day (yyyy-mm-dd) in the period wanted. Null with the words if it is not usable. */
export function readPeerRequest(raw: unknown): { ok: true; request: PeerRequest } | { ok: false; message: string } {
  const r = (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {}) as { peers?: unknown; on?: unknown };
  if (!Array.isArray(r.peers) || r.peers.length > MOST_PEERS || !r.peers.every((i) => Number.isSafeInteger(i) && i > 0)) return { ok: false, message: "Pick the Metrics to compare." };
  let on: string | null = null;
  if (r.on !== undefined && r.on !== null && r.on !== "") {
    if (typeof r.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.on) || Number.isNaN(Date.parse(`${r.on}T00:00:00Z`)) || new Date(`${r.on}T00:00:00Z`).toISOString().slice(0, 10) !== r.on) return { ok: false, message: "Give the day as year-month-day." };
    on = r.on;
  }
  return { ok: true, request: { ids: [...new Set(r.peers as number[])], on } };
}

// The words every peer's name has in common at the end ("Acme NRR", "Beta NRR" share "NRR"), else at the start, else a plain one.
function measureName(names: string[]): string {
  const words = names.map((n) => n.trim().split(/\s+/));
  const shared = (from: "end" | "start") => {
    const out: string[] = [];
    for (let i = 0; i < Math.min(...words.map((w) => w.length)); i++) {
      const at = (w: string[]) => (from === "end" ? w[w.length - 1 - i] : w[i]);
      if (!words.every((w) => at(w) === at(words[0]))) break;
      out.push(at(words[0]));
    }
    return from === "end" ? out.reverse() : out;
  };
  const tail = shared("end");
  const head = shared("start");
  const common = tail.length > 0 ? tail : head;
  // Peers that differ only in a name before or after a shared word are not told apart by that word alone: all names equal means one name.
  return common.length > 0 && common.length < words[0].length ? common.join(" ") : "The value";
}

// The periods waiting for Approval of every Metric a number is worked out from, by Metric id. A Total is the Total's to say.
async function waitingFor(ws: string, all: Metric[], shown: Metric[], series: Record<string, Point[]>): Promise<{ forPeer: Map<number, string[]>; own: Map<number, string[]> }> {
  const upToTotals = all.map((m) => (m.total ? { ...m, formula: null } : m));
  const inputs = new Map(shown.map((m) => [m.id, withInputs(upToTotals, [m.id])]));
  const reached = [...new Set([...inputs.values()].flat())];
  const byId = new Map(all.map((m) => [m.id, m]));
  const totals = new Set(reached.filter((id) => byId.get(id)?.total));
  const plain = reached.filter((id) => !totals.has(id));
  // The read must be whole: with a row missing, a value nobody approved would be counted.
  const rows = plain.length
    ? await allRows<{ metric_id: number; period_start: string }>((from, to) =>
        mustRead(db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("state", [...NOT_FINAL_STATES]).in("metric_id", plain).order("metric_id").order("period_start").range(from, to), "Approvals could not be read. Try again in a moment."),
      )
    : [];
  const hidden = await unapprovedTotals(ws, [...totals].map((id) => ({
    metric: byId.get(id)!,
    points: shown.filter((m) => inputs.get(m.id)!.includes(id)).flatMap((m) => series[m.slug] ?? []),
  })));
  // Each reached Metric's own waiting periods: a Derived peer over another period is worked out from its inputs' series, so those must be cleaned one by one.
  const own = new Map(reached.map((i) => [i, totals.has(i) ? hidden[i] ?? [] : rows.filter((r) => r.metric_id === i).map((r) => r.period_start)]));
  return { own, forPeer: new Map(shown.map((m) => [m.id, inputs.get(m.id)!.flatMap((i) => own.get(i) ?? [])])) };
}

/**
 * The peers' final values for one period: the period asked for (`on`, any day inside it) or else the newest in which at least
 * three peers have a value. Refuses, in words, a Metric the person may not use, peers that do not measure the same thing, and a
 * period nobody can be counted in. Reads nothing of a Metric outside the person's sight.
 */
export async function peerValues(actor: Actor, request: PeerRequest): Promise<PeerValues> {
  const ws = actor.workspaceId;
  const all = await getMetrics(ws);
  const seen = await visibleMetricIds(ws, actor.personId, all);
  const visible = new Map(all.filter((m) => seen.has(m.id) && !m.archived_at).map((m) => [m.id, m]));
  // Offered peers: what is not an own visible Metric is asked of the adapter, which answers a person for themselves and nobody else.
  const offered = await offeredForPicker(actor, request.ids.filter((i) => !visible.has(i)));
  const served = new Map(offered.metrics.map((m) => [m.id, m]));
  const missing = request.ids.filter((i) => !visible.has(i) && !served.has(i));
  let ids = request.ids;
  let note: string[] = [];
  if (missing.length) {
    // A Metric that is hidden, archived or not there gets one answer. Only an Offered Metric on the person's own canvas whose Offer
    // has ended may drop out; an own Metric never does.
    const mine = await offeredOnMyCanvas(actor, missing);
    const own = new Set(all.map((m) => m.id));
    if (!missing.every((i) => mine.has(i) && !own.has(i))) return { ok: false, message: NOT_AVAILABLE };
    const reduced = reduceSlots([PEERS_SLOT], { peers: ids }, new Set(missing));
    if (!reduced) return { ok: false, message: NO_LONGER_AVAILABLE };
    ids = reduced.peers;
    note = [inputsUsedNote(ids.length, request.ids.length)];
  }
  const peers = ids.map((i) => visible.get(i) ?? served.get(i)!);
  const ownPeers = peers.filter((m) => visible.has(m.id));
  // Only visible own Metrics and offered ones the person may read are in `peers`, so this names nothing hidden. A Rating's values are Steps, which are not ranked (spec 0122).
  if (peers.some((m) => m.kind === "rating")) return { ok: false, message: RATING_NOT_ANALYSED };
  if (peers.length < DEFAULT_PERIOD_PEERS) return { ok: false, message: "Pick at least 3 Metrics to compare." };

  const first = peers[0];
  const same = (get: (m: Metric) => unknown) => peers.every((m) => get(m) === get(first));
  if (!same((m) => m.unit) || !same((m) => m.unit_position) || !same((m) => m.format)) return { ok: false, message: "These Metrics are not in the same unit, so they cannot be set beside each other. Ziffr does not convert." };
  if (peers.some((m) => m.polarity === "target")) return { ok: false, message: "A Metric that aims for a range has no best side, so it cannot be ranked." };
  if (!same((m) => m.polarity)) return { ok: false, message: "These Metrics do not agree on which side is better, so they cannot be ranked." };
  const span = peers.map((m) => m.period as Span).reduce((a, b) => commonPeriod(a, b));

  const [data, style, yearStart, today] = await Promise.all([seriesFor(ws, all, seen, ownPeers.map((m) => m.id)), numberStyleOf(ws), yearStartOf(ws), workspaceToday(ws)]);
  const waiting = await waitingFor(ws, all, ownPeers, data.series);
  // Only the visible Metrics are in the world, so a lookup never finds another; a Derived Metric's series was worked out for this person.
  const world = [...visible.values(), ...offered.metrics];
  const without = (m: Metric, starts: string[]): Point[] =>
    (data.series[m.slug] ?? []).filter((p) => !starts.some((st) => st === p.period || periodStart(st, m.period as Span, yearStart) === p.period));
  // Every Metric a peer is worked out from is cleaned of its own waiting periods, so a Derived peer over another period never counts one. The peer itself also loses any period one of its inputs waits in.
  // A Condensed Value cannot hold an unapproved value (condensed-values.ts and the retention job refuse waiting periods), so those need no filter here.
  const cleaned = Object.fromEntries(world.map((m) => [m.slug, served.has(m.id) ? offered.series[m.slug] ?? [] : ownPeers.includes(m) ? without(m, waiting.forPeer.get(m.id) ?? []) : waiting.own.has(m.id) ? without(m, waiting.own.get(m.id)!) : data.series[m.slug] ?? []]));
  const resolve = resolverFrom(world, cleaned, { targets: data.targets, yearStart, condensed: data.condensed });
  const levels = new Map<number, Map<string, number>>();
  for (const m of peers) {
    const s = seriesBy(m, resolve, span, { yearStart, today, condensed: data.condensed?.[m.id] });
    if (!s.ok) return { ok: false, message: `${m.name}: ${s.reason}` };
    // A whole period only: not one still running, and not one with a shorter period missing.
    levels.set(m.id, new Map(s.points.filter((p) => !p.toDate && p.held === p.length).map((p) => [p.period, p.value])));
  }
  const counted = (start: string) => peers.filter((m) => levels.get(m.id)!.has(start)).length;
  let period: string;
  if (request.on !== null) period = periodStart(request.on, span, yearStart);
  else {
    const starts = [...new Set(peers.flatMap((m) => [...levels.get(m.id)!.keys()]))].sort().reverse();
    const found = starts.find((s) => counted(s) >= DEFAULT_PERIOD_PEERS);
    if (found === undefined) return { ok: false, message: "No period has a final value for at least 3 of these Metrics." };
    period = found;
  }
  // One reading serves every period: the same peers (an ended Offer is gone from all of them) and the same final values only.
  const rowsOf = (at: string): PeerRow[] => peers.map((m) => ({ id: String(m.id), name: m.name, value: levels.get(m.id)!.get(at) ?? null, unit: m.unit, format: m.format, polarity: m.polarity, period: at }));
  return {
    ok: true,
    span,
    period,
    rows: rowsOf(period),
    earlier: Array.from({ length: PERIODS_SHOWN - 1 }, (_, i) => shiftPeriod(period, span, -(i + 1))).map((at) => ({ period: at, rows: rowsOf(at) })),
    measure: { name: measureName(peers.map((m) => m.name)), unit: first.unit, unit_position: first.unit_position, decimals: Math.max(...peers.map((m) => m.decimals)) },
    style,
    yearStart,
    notes: [...note, ...windowNotes(cutOffered(peers, offered.lengths))],
    offered: peers.some((m) => served.has(m.id)),
  };
}
