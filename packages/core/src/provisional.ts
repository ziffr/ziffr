// Provisional values (GLOSSARY: Provisional value, Update Request; spec 0149). A value given for the running period in
// answer to an Update Request is kept in `provisional_values`, never among the Observations, so nothing that reads
// Observations counts it. The first ordinary value of the period replaces it; a newer provisional one replaces an older.
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { openRows, sealRow } from "./sealed-columns";
import { announceJourney } from "./webhook-announce";
import { closePrompt } from "./prompt-ways";
import { workspaceToday } from "./workspace-clock";
import { finishUpdateRequests } from "./update-request-notice";
import type { SourceId } from "./types";

/** The Provisional value a period currently shows. Visibility is the caller's: ask only for Metrics the person sees. */
export type Provisional = { metricId: number; period: string; asOf: string; value: number; submitterId: string | null };

/** The one helper that says whether a shown value is provisional: for each Metric and period with a Provisional value
 * newer than every Observation of that period, the value. Anything not listed is an ordinary value. */
export async function provisionalValues(ws: string, metricIds: number[]): Promise<Provisional[]> {
  if (!metricIds.length) return [];
  const { data, error } = await db().from("provisional_values").select("id, metric_id, period_start, as_of, value, value_sealed, submitter_id, created_at").eq("workspace_id", ws).in("metric_id", metricIds).order("created_at", { ascending: false }).limit(1000);
  if (error) throw new Error("The provisional values could not be read.", { cause: error });
  const latest = new Map<string, Record<string, unknown>>();
  for (const r of data ?? []) if (!latest.has(`${r.metric_id}:${r.period_start}`)) latest.set(`${r.metric_id}:${r.period_start}`, r);
  const rows = [...latest.values()];
  if (!rows.length) return [];
  const { data: firm } = await db().from("observations").select("metric_id, period_start, created_at").eq("workspace_id", ws).in("metric_id", metricIds).in("period_start", [...new Set(rows.map((r) => r.period_start as string))]);
  const shown = rows.filter((r) => !(firm ?? []).some((o) => o.metric_id === r.metric_id && o.period_start === r.period_start && new Date(String(o.created_at)) >= new Date(String(r.created_at))));
  const opened = (await openRows("provisional_values", ws, shown)) as Record<string, unknown>[];
  return opened.flatMap((r) => typeof r.value === "number" ? [{ metricId: Number(r.metric_id), period: String(r.period_start), asOf: String(r.as_of), value: r.value, submitterId: (r.submitter_id as string | null) ?? null }] : []);
}

/** The Update Request a value from this sender answers, or null when the value is an ordinary one: it came by a Prompt
 * of one, or the sender has one open for this Metric and period and was not also asked the ordinary way. */
export async function updateAskAnswered(ws: string, metricId: number, period: string, senderId: string | null, promptId: number | null): Promise<{ requestId: number } | null> {
  const { data, error } = await db().from("prompts").select("id, submitter_id, answered_at, update_request_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period);
  // Unreadable must not pass for "not asked": an early number would then stand as the final one.
  if (error) throw new Error("The value could not be recorded. Try again in a moment.", { cause: error });
  const all = data ?? [];
  const replied = promptId === null ? undefined : all.find((p) => Number(p.id) === promptId);
  if (replied) return replied.update_request_id === null ? null : { requestId: Number(replied.update_request_id) };
  const mine = all.filter((p) => p.submitter_id === senderId && p.answered_at === null);
  if (mine.some((p) => p.update_request_id === null)) return null;
  const ids = mine.map((p) => Number(p.update_request_id));
  if (!ids.length) return null;
  const { data: open } = await db().from("update_requests").select("id").eq("workspace_id", ws).in("id", ids).is("cancelled_at", null).gte("expires_on", await workspaceToday(ws)).limit(1);
  return open?.[0] ? { requestId: Number(open[0].id) } : null;
}

/** Keeps a Provisional value, closes the Update Request asks for it and tells Webhooks, marked `provisional`. The
 * ordinary asking of the period is not touched. */
export async function recordProvisional(i: { ws: string; metricId: number; period: string; value: number; submitterId: string | null; source: SourceId; requestId: number; said: string }): Promise<void> {
  const asOf = await workspaceToday(i.ws);
  const row = await sealRow("provisional_values", i.ws, { id: randomUUID(), workspace_id: i.ws, metric_id: i.metricId, period_start: i.period, as_of: asOf, value: i.value, submitter_id: i.submitterId, source: i.source, request_id: i.requestId });
  const { error } = await db().from("provisional_values").insert(row);
  if (error) throw new Error("The value could not be recorded. Try again in a moment.", { cause: error });
  const { data: open } = await db().from("prompts").select("id").eq("workspace_id", i.ws).eq("metric_id", i.metricId).eq("period_start", i.period).not("update_request_id", "is", null).is("answered_at", null);
  for (const p of open ?? []) await closePrompt(i.ws, Number(p.id), i.source, i.said);
  await markAnswered(i.ws, i.metricId, i.period);
  for (const type of ["value.submitted", "value.recorded"] as const) await announceJourney(type, i.metricId, i.period, { personId: i.submitterId, provisional: true });
}

/** A number for this Metric and period came in: the Update Requests waiting for it have it, and a requester whose
 * request is now complete is told. */
export async function markAnswered(ws: string, metricId: number, period: string): Promise<void> {
  const { data } = await db().from("update_request_metrics").update({ answered_at: new Date().toISOString() }).eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).is("answered_at", null).select("request_id");
  if (data?.length) await finishUpdateRequests(ws);
}
