// Prompt (GLOSSARY): the one rule for "is this number still worth asking for". A person is never asked for a number that
// is already in: the period holds a value, or its state is no longer "asked" (waiting for approval, locked, and so on).
import { db } from "./db";

/** Whether a Metric's period still needs a value from a person: it holds none and its state is none or "asked". Read
 * when a Prompt is made and again when it is sent, so a value that came in between (a Feed's, say) stops the message. */
export async function periodStillAsked(ws: string, metricId: number, period: string): Promise<boolean> {
  const [{ data: values }, { data: state }] = await Promise.all([
    db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).limit(1),
    db().from("period_states").select("state").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
  ]);
  return !values?.length && (!state || state.state === "asked");
}
