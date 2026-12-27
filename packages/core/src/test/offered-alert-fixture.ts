// An Alert on an Offered Metric in a given target Workspace, for the tests of the Delivery senders (spec 0088 ticket 8): a
// source Workspace of the same Organisation with a Metric and a live Offer, the Alert of one member, and what fires it.
import { createOfferedAlert } from "../alerts";
import { checkAlerts } from "../alert-firing";
import type { AlertDelivery } from "../alerts";
import { db } from "../db";
import { organisationIdOf, workspace } from "./db-fixtures";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

/** Makes `target` (a fixture Workspace) accept Offers and join a new source's Organisation, offers the source's Metric (values
 * 10 and 20) to it, and lets `member` set an Alert for a level of 15 delivered `via`. The Installation switch is turned on;
 * `done` turns it off again and removes the source (call it from the test's cleanups). */
export async function offeredAlertIn(target: { id: string }, member: string, via: AlertDelivery) {
  // The source is made in the target's Organisation: a Workspace never moves, and on a hosted Installation a source of its own
  // would get another one.
  const src = await workspace("Offer source", { organisation: await organisationIdOf(target.id) });
  const owner = await src.person("owner");
  const metric = await src.metric(owner, { name: "Pipeline", formula: null });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", target.id));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
  await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target.id, metric_id: metric.id, created_by: owner }));
  const alertId = await createOfferedAlert({ personId: member, workspaceId: target.id, role: "member" }, { metricId: metric.id, condition: { kind: "at_or_above", value: "15" }, delivery: "usual" });
  // The way is set straight in the table: the core refuses a chat app the person is not linked to, and these tests are about sending.
  await must(db().from("alerts").update({ delivery: via }).eq("id", alertId));
  return {
    alertId, metricId: metric.id,
    fire: () => checkAlerts(metric.id),
    withdraw: async () => { await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", metric.id)); },
    done: async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); await src.cleanup(); },
  };
}
