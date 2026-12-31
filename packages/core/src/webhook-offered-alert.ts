// A Personal Webhook hears an Alert on an Offered Metric (GLOSSARY: Personal Webhook, Alert, Offer, Offered Metric; spec 0088
// ticket 11, #2000). Sending the number to a Webhook is the ultimate "beyond members" audience: the value leaves Ziffr to an
// address Ziffr cannot see. SECURITY (AGENTS.md rule 3): it is judged here at every send, never taken from the queue row, and only
// through `readOfferedMetrics` with audience `beyond`, which asks the Offer's switch together with everything else that must stand
// (the maker's right, the Workspaces, the Metric). The message carries what a live tile shows (name, value, period) after the
// same outsider cut as a View Link (outsider-cut.ts) and nothing of the source: no description, Owner, formula, inputs or
// Workspace name, and a link to the person's Alerts, never to a Metric of the source.
import { offersAreOn } from "./accepts-offers";
import { alertConditionOf, alertContext, offeredViewAt, wordsOf } from "./alert-firing";
import { alertHolds } from "./alert-rules";
import { db } from "./db";
import { linkTo } from "./deliveries";
import { formatValue } from "./format";
import { readOfferedMetrics } from "./offered-metrics";
import { readServedOffer } from "./offered-served";
import { forOutsiders } from "./outsider-cut";
import { openRows } from "./sealed-columns";
import type { Metric } from "./types";
import { buildAlertFiredMessage, type MessageEnvelope, type WebhookMessage } from "./webhook-messages";

/** The word in a send's log when the Offer does not allow sending outside the members (the page shows it in plain words). */
export const OFFER_OUTSIDE = "offer_outside";

/** What an Offered Alert's send is: a message, `held` (the switch is off: nothing is sent and the log says why), or null (nothing
 * is sent and nothing is said: the Offer ended, the person is a Guest or gone, the Alert changed). */
export type OfferedHearing = { full: WebhookMessage; redacted: null } | { held: typeof OFFER_OUTSIDE } | null;

/** For an `alert.fired` send of a Personal Webhook: undefined when the Alert is not one on an Offered Metric (the ordinary path
 * goes on), otherwise what the Webhook may hear of it now. Fails closed: every doubt is null. */
export async function offeredAlertHearing(send: { workspace_id: string; webhook_id: string; alert_id: number | null; period_start: string | null }, env: Omit<MessageEnvelope, "replyText">, personId: string): Promise<OfferedHearing | undefined> {
  const ws = send.workspace_id;
  if (send.alert_id === null) return undefined;
  const { data } = await db().from("alerts").select("id, person_id, metric_id, kind, level, paused, paused_by_person, webhook_ids, state, fired_period, source_workspace_id").eq("id", send.alert_id).eq("workspace_id", ws).maybeSingle();
  if (!data || !data.source_workspace_id) return undefined;
  const period = send.period_start;
  if (data.person_id !== personId || data.paused !== null || data.paused_by_person || !period) return null;
  if (!((data.webhook_ids as string[] | null) ?? []).includes(send.webhook_id)) return null;
  // The crossing this send was queued for is still the Alert's own, as for an own Alert.
  if (data.state !== "fired" || data.fired_period !== period) return null;
  if (!(await offersAreOn())) return null;
  const { data: seat } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  if (!seat || !["owner", "admin", "member"].includes(String(seat.role))) return null;
  const [alert] = await openRows("alerts", ws, [data as Record<string, unknown>]);
  const c = alertConditionOf({ kind: alert.kind as never, level: (alert.level as string | null) ?? null });
  if (!c) return null;
  const metricId = Number(data.metric_id);
  // Served to the person as a member first: an Offer that ended, a maker who lost the right or a Workspace that stopped
  // accepting sends nothing and says nothing. Only a Metric served to the members but not beyond them is the switch.
  if ((await readServedOffer(ws, personId, metricId)).state !== "served") return null;
  const actor = { personId, workspaceId: ws, role: seat.role as "owner" | "admin" | "member" };
  const offered = (await readOfferedMetrics(actor, [metricId], "beyond"))[metricId];
  if (!offered) return { held: OFFER_OUTSIDE };
  const view = offeredViewAt(offered, period);
  // A missing-value Alert (spec 0148) says there is none: once a value arrived, nothing is sent.
  if (c.kind === "missing_after_due") {
    if (offered.series.some((p) => p.period === period)) return null;
    const tile = forOutsiders({ state: "available" as const, metric: { ...offered } });
    return { full: buildAlertFiredMessage({ metric: { id: offered.id, name: tile.metric.name }, period, value: "", target: null, condition: { kind: c.kind, level: null }, link: linkTo("/settings/alerts") }, env), redacted: null };
  }
  if (!view || view.value === null) return null;
  const words = wordsOf(offered) as Metric;
  const ctx = await alertContext(ws);
  if (!alertHolds(c, { metric: words, workspaceMethod: ctx.method, value: view.value, previous: view.previous, target: view.target })) return null;
  // The same cut as a View Link: what a tile shows, nothing inside-only.
  const tile = forOutsiders({ state: "available" as const, metric: { ...offered } });
  const value = formatValue(words, Number(view.value), ctx.style);
  const level = c.kind === "at_or_above" || c.kind === "below" ? c.value : c.share;
  return { full: buildAlertFiredMessage({ metric: { id: offered.id, name: tile.metric.name }, period, value, target: null, condition: { kind: c.kind, level: level ?? "" }, link: linkTo("/settings/alerts") }, env), redacted: null };
}
