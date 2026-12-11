// Peer standing on the Analysis Canvas (spec 0097, ticket 3; GLOSSARY: Peer standing, Analysis Canvas, Takeaway, Feature Access): the one
// entry the web action calls. It asks the gate first with the very ids the person picked, then has the core read the peers' final
// values (only Metrics the person may see, nothing waiting for Approval), then works out the standing and writes it. It returns the
// Takeaway and how the Workspace writes numbers; the Takeaway and its chart hold names, values and places only, never a Metric id, so
// nothing here has an id to hand to a Guest, a View Link or a Part B. A hidden Metric and one that does not exist get the same words.
import type { Actor } from "@ziffr/core/actor";
import { peerValues, readPeerRequest } from "@ziffr/core/peer-standing-peers";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import { gatePeerStanding, PeerStandingLimit, peerStandingAllowance } from "./gate";
import { peerPickerState } from "./peer-allowance";
import { peerStanding } from "./standing";
import { standingTakeaway } from "./takeaway";

/** The answer of one request: the Takeaway (with its chart) and how to write its numbers, or why there is none. */
export type StandingAnswer = { ok: true; takeaway: Takeaway; style: NumberStyle; yearStart: YearStart; /** True when a peer is an Offered Metric: whatever keeps this result must mark it so (spec 0088, D5). */ offered: boolean } | { ok: false; message: string };

/** Asks "Where does each stand?" of the Metrics a person picked, in a period (a day inside it, or the newest with 3 final values). */
export async function askStanding(actor: Actor, request: unknown): Promise<StandingAnswer> {
  const read = readPeerRequest(request);
  if (!read.ok) return read;
  try {
    // The gate counts what was picked, before anything is read: a request over the allowance learns nothing about any Metric.
    await gatePeerStanding(actor, read.request.ids.map(String));
    const got = await peerValues(actor, read.request);
    if (!got.ok) return got;
    const result = await peerStanding(actor, got.rows);
    const takeaway = standingTakeaway(result, got.measure, got.span, { style: got.style, yearStart: got.yearStart, charts: true });
    // "9 of 10 inputs used" and the window of offered values are said under the result, naming no peer (spec 0097, decision 7).
    const notes = got.offered ? [...got.notes, "Includes numbers offered by other Workspaces."] : got.notes;
    return { ok: true, takeaway: { ...takeaway, notes: [...takeaway.notes, ...notes] }, style: got.style, yearStart: got.yearStart, offered: got.offered };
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
