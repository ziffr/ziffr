// Prompt (GLOSSARY): the one rule for "is this number still worth asking for". A person is never asked for a number that
// is already in: the period holds a value (one that waits for Approval or an allowed-range hold counts as in, so nobody is
// asked again while it waits), unless it was rejected or sent back, which asks for a new one.
import { db } from "./db";

/** What is read of a period: whether it holds a value, and its state row if it has one. */
export type PeriodRead = { hasValue: boolean; state: { state: string; so_far: boolean } | null };
/** Reads a period; throws when either read fails. Injectable so a read error can be tested. */
export type PeriodReader = (ws: string, metricId: number, period: string) => Promise<PeriodRead>;

const readPeriod: PeriodReader = async (ws, metricId, period) => {
  const [values, state] = await Promise.all([
    db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).limit(1),
    db().from("period_states").select("state, so_far").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
  ]);
  if (values.error || state.error) throw new Error("The period could not be read.");
  return { hasValue: !!values.data?.length, state: state.data };
};

/** A value sent back or rejected stays in the period but asks for a new one: the same test the Workflow uses for "sent back". */
const askedAgain = (s: PeriodRead["state"]) => s?.state === "submitted" && !s.so_far;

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
