// Peer standing on the Analysis Canvas (spec 0097, ticket 3; GLOSSARY: Peer standing, Analysis Canvas, Takeaway, Feature Access): the one
// entry the web action calls. It asks the gate first with the very ids the person picked, then has the core read the peers' final
// values (only Metrics the person may see, nothing waiting for Approval), then works out the standing and writes it. It returns the
// Takeaway and how the Workspace writes numbers; the Takeaway and its chart hold names, values and places only, never a Metric id, so
// nothing here has an id to hand to a Guest, a View Link or a Part B. A hidden Metric and one that does not exist get the same words.
import type { Actor } from "@ziffr/core/actor";
import type { PinnableWidget } from "@ziffr/core/analysis-picker";
import { FINDING_OFFERED_REFUSED } from "@ziffr/core/offered-saved-analysis";
import { standingRecipe } from "@ziffr/core/pinned-analysis";
import { DEFAULT_PERIOD_PEERS, peerValues, readPeerRequest } from "@ziffr/core/peer-standing-peers";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import { gatePeerStanding, PeerStandingLimit, peerStandingAllowance } from "./gate";
import { peerPickerState } from "./peer-allowance";
import { peerStanding, peerStandingOf } from "./standing";
import { standingTakeaway } from "./takeaway";

/** The answer of one request: the Takeaway (with its chart) and how to write its numbers, or why there is none. */
export type StandingAnswer = { ok: true; takeaway: Takeaway; style: NumberStyle; yearStart: YearStart; /** True when a peer is an Offered Metric: whatever keeps this result must mark it so (spec 0088, D5). */ offered: boolean; /** Why this result cannot be kept as a Finding (it holds offered numbers); absent when nothing offered is in it (spec 0100 decision 14). */ keepRefused?: string; /** What "Save as widget" keeps: the picks and the day, never the result (spec 0097 ticket 5). */ widget: PinnableWidget } | { ok: false; message: string };

/** Asks "Where does each stand?" of the Metrics a person picked, in a period (a day inside it, or the newest with 3 final values). */
export async function askStanding(actor: Actor, request: unknown): Promise<StandingAnswer> {
  const read = readPeerRequest(request);
  if (!read.ok) return read;
  try {
    // The gate counts what was picked, before anything is read: a request over the allowance learns nothing about any Metric.
    await gatePeerStanding(actor, read.request.ids.map(String));
    const got = await peerValues(actor, read.request);
    if (!got.ok) return got;
    // What "Save as widget" keeps is the peers actually used: an Offer that ended is gone from it, and fewer than 3 left is refused, as the read does.
    const used = got.rows.map((r) => Number(r.id));
    if (used.length < DEFAULT_PERIOD_PEERS) return { ok: false, message: "No longer available" };
    const result = await peerStanding(actor, got.rows);
    // The table over time: each earlier period on its own, from final values only, over the very peers just read (an ended Offer is gone from all).
    const earlier = got.earlier.map((e) => ({ period: e.period, result: peerStandingOf(e.rows) }));
    const takeaway = standingTakeaway(result, got.measure, got.span, { style: got.style, yearStart: got.yearStart, charts: true }, earlier);
    // "9 of 10 inputs used" and the window of offered values are said under the result, naming no peer (spec 0097, decision 7).
    const notes = got.offered ? [...got.notes, "Includes numbers offered by other Workspaces."] : got.notes;
    return { ok: true, takeaway: { ...takeaway, notes: [...takeaway.notes, ...notes] }, style: got.style, yearStart: got.yearStart, offered: got.offered, ...(got.offered ? { keepRefused: FINDING_OFFERED_REFUSED } : {}), widget: { template: "analysis", metricIds: used, showTarget: false, analysis: standingRecipe(used, read.request.on), ...(got.offered ? { offered: true as const } : {}) } };
  } catch (e) {
    if (e instanceof PeerStandingLimit) return { ok: false, message: e.message };
    throw e;
  }
}

/** What the picker shows beside the entry: how many peers the Workspace's key allows, and whether the picked number is greyed, with its reason. */
export async function standingEntryState(actor: Actor, picked: unknown): Promise<{ allowed: number; greyed: boolean; reason: string | null }> {
  const allowed = await peerStandingAllowance(actor);
  const n = typeof picked === "number" && Number.isSafeInteger(picked) && picked >= 0 ? picked : 0;
  return { allowed, ...peerPickerState(allowed, n) };
}
