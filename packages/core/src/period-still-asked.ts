// Prompt (GLOSSARY): the one rule for "is this number still worth asking for". A person is never asked for a number that
// is already in: the period holds a value (one that waits for Approval or an allowed-range hold counts as in, so nobody is
// asked again while it waits), unless it was rejected or sent back, which asks for a new one.
import { db } from "./db";
import { openRows } from "./sealed-columns";

/** How a period's note begins when its value was sent back: the one stored sign of a send-back (a Correction, a Self-check
 * correction and a publish write the state `submitted` too, so the state alone does not tell). */
const SENT_BACK = "Sent back by ";
/** The note of a period whose value `by` sent back with `comment`; period-still-asked.ts reads it as "ask again". */
export const sentBackNote = (by: string, comment: string) => `${SENT_BACK}${by}: ${comment}`;

/** What is read of a period: whether it holds a value, and its state row if it has one (`rejected`: the Allowed range's
 * rejection; `note`: opened). */
export type PeriodRead = { hasValue: boolean; state: { state: string; so_far: boolean; rejected?: boolean; unapproved?: boolean; note?: string | null } | null };
/** Reads a period; throws when either read fails. Injectable so a read error can be tested. */
export type PeriodReader = (ws: string, metricId: number, period: string) => Promise<PeriodRead>;

const readPeriod: PeriodReader = async (ws, metricId, period) => {
  const [values, state] = await Promise.all([
    db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).limit(1),
    db().from("period_states").select("row_key, state, so_far, rejected, unapproved, note").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
  ]);
  if (values.error || state.error) throw new Error("The period could not be read.");
  const [opened] = state.data ? await openRows("period_states", ws, [state.data]) : [];
  return { hasValue: !!values.data?.length, state: opened ?? null };
};

/** A value sent back or rejected stays in the period but asks for a new one. Only those two signs count: the Allowed range's
 * rejection (`rejected`) and the note a send-back writes. A value that is merely `submitted` (just corrected, or restored by
 * an Undo, waiting to be judged) is in. A Correction clears the note, so an older send-back does not outlive it. Known limit,
 * on the safe side: an Undo restores the state but not the note, so a sent-back value it brings back reads as in. */
/** Whether a period in this state is asked for once more: sent back or rejected. */
export const askedAgain = (s: PeriodRead["state"]) => s?.state === "submitted" && !s.so_far && !s.unapproved && (s.rejected === true || (s.note ?? "").startsWith(SENT_BACK));

/** Whether the period's number is in: a value is there (also one waiting for Approval) and it was not sent back or rejected.
 * Fails closed: a read error counts as in, because not asking is the safe side. */
export async function numberIsIn(ws: string, metricId: number, period: string, read: PeriodReader = readPeriod): Promise<boolean> {
  try {
    const r = await read(ws, metricId, period);
    return r.hasValue && !askedAgain(r.state);
  } catch {
    return true;
  }
}

/** Whether a Metric's period still needs a value from a person for a reminder: its number is not in and its state is none,
 * "asked" or sent back. A period locked or waiting without a value is skipped by reminders (not by Ask me now). A read error
 * answers false: not asking is the safe side. */
export async function periodStillAsked(ws: string, metricId: number, period: string, read: PeriodReader = readPeriod): Promise<boolean> {
  try {
    const r = await read(ws, metricId, period);
    return !(r.hasValue && !askedAgain(r.state)) && (!r.state || r.state.state === "asked" || askedAgain(r.state));
  } catch {
    return false;
  }
}
