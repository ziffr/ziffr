// The Metrics a person may pick for a Personal Webhook (GLOSSARY: Personal Webhook; spec 0037), read by Your Webhooks
// and by the Workspace's Webhooks page. Security: only Metrics this person sees now leave the server; the core checks
// again when one is picked, and at every send.
import { getMetrics } from "@/lib/data";
import { visibleMetricIds } from "@/lib/access";
import { viewerId } from "@/lib/viewer";

/** `metrics` may be picked; `names` also names the picks already made (archived ones too). */
export async function pickableMetrics() {
  const all = await getMetrics();
  const visible = await visibleMetricIds(await viewerId(), all);
  const names = all.filter((m) => visible.has(m.id)).map((m) => ({ id: m.id, name: m.name }));
  const metrics = all.filter((m) => visible.has(m.id) && !m.archived_at && !m.formula).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  return { names, metrics };
}
