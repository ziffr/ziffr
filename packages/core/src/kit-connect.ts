// "Connect n8n" for a flow of an accepted Starter Kit (spec 0142; GLOSSARY: Starter Kit, Feed, Feed Key): on an Owner's or
// Admin's click it makes the Feed and its key and hands back the flow filled in. The key is returned this once, inside the
// file and beside it; Ziffr keeps only its hash, and it is never written to a log, an audit event or a URL.
import { randomUUID } from "node:crypto";
import type { Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { assertManagesFeeds, listFeeds } from "./feeds";
import { feedSetupMetricChoices } from "./feed-setup";
import { assertSiteAddress, checkedMetrics, feedFor } from "./feed-template-download";
import { fillKitFlow, metricSlots, type KitFlowFile, type Todo } from "./kit-connect-fill";
import { downloadFlow, listAcceptedFlows } from "./kit-flows";

/** What the "Connect n8n" step asks before the click. */
export type KitConnectPlan = {
  /** The names under which the flow waits for a Metric. */
  slots: string[];
  /** The Metrics the person may choose, the Starter Kit's own first. */
  metrics: { id: number; name: string; fromKit: boolean }[];
  feeds: { id: string; name: string }[];
};

/** The Metrics an install of this kit made or took up, in this Workspace; ids only, filtered by what the person may choose. */
async function kitMetricIds(workspaceId: string, packId: string): Promise<Set<number>> {
  const installs = ((await db().from("pack_installs").select("id").eq("workspace_id", workspaceId).eq("pack_id", packId).throwOnError()).data ?? []).map((i) => Number(i.id));
  if (!installs.length) return new Set();
  const [catalog, setups] = await Promise.all([
    db().from("catalog_metrics").select("id").eq("workspace_id", workspaceId).in("pack_install_id", installs).throwOnError(),
    db().from("pack_setups").select("id").eq("workspace_id", workspaceId).in("install_id", installs).throwOnError(),
  ]);
  const out = new Set<number>();
  const fromCatalog = (catalog.data ?? []).map((c) => c.id);
  if (fromCatalog.length) for (const m of (await db().from("metrics").select("id").eq("workspace_id", workspaceId).in("from_catalog_id", fromCatalog).throwOnError()).data ?? []) out.add(Number(m.id));
  const runs = (setups.data ?? []).map((s) => s.id);
  if (runs.length) for (const i of (await db().from("pack_setup_items").select("object_id").eq("workspace_id", workspaceId).eq("kind", "metric").in("setup_id", runs).throwOnError()).data ?? []) out.add(Number(i.object_id));
  return out;
}

/** The accepted flow's kit and parsed text; `downloadFlow` refuses anyone who may not have it. */
async function acceptedFlow(actor: Actor, offerId: string, file: string) {
  const { text } = await downloadFlow(actor, offerId, file);
  const kit = (await listAcceptedFlows(actor)).find((k) => k.offerId === offerId);
  const flow = JSON.parse(text) as KitFlowFile;
  if (!kit || !Array.isArray(flow?.nodes) || flow.nodes.some((n) => !n || typeof n !== "object")) throw new Error("That flow cannot be connected.");
  return { kit, flow };
}

/** What connecting one accepted flow would ask (Owners and Admins); nothing is made. */
export async function planKitConnect(actor: Actor, offerId: string, file: string): Promise<KitConnectPlan> {
  assertManagesFeeds(actor);
  const { kit, flow } = await acceptedFlow(actor, offerId, file);
  const [choices, own, feeds] = await Promise.all([feedSetupMetricChoices(actor), kitMetricIds(actor.workspaceId, kit.packId), listFeeds(actor)]);
  const metrics = choices.map((m) => ({ ...m, fromKit: own.has(m.id) })).sort((a, b) => Number(b.fromKit) - Number(a.fromKit));
  return { slots: metricSlots(flow), metrics, feeds: feeds.map((f) => ({ id: f.id, name: f.name })) };
}

/**
 * Makes the Feed (or takes an existing one), a new Feed Key and the filled flow (Owners and Admins). Everything is checked
 * before anything is made. `n8nReaches` is where n8n finds this Ziffr. `metrics` holds a Metric id for each slot.
 */
export async function connectKitFlow(actor: Actor, siteUrl: string, input: { offerId: string; file: string; metrics: Record<string, number>; feedId?: string | null; feedName?: string }, n8nReaches: string = siteUrl): Promise<{ file: string; text: string; key: { secret: string; expiresOn: string }; feed: { id: string; name: string }; todo: Todo[]; credential: { name: string; host: string } }> {
  assertManagesFeeds(actor);
  assertSiteAddress(siteUrl);
  assertSiteAddress(n8nReaches);
  const { kit, flow } = await acceptedFlow(actor, input.offerId, input.file);
  const slots = metricSlots(flow);
  const chosen = slots.map((s) => Number(input.metrics && Object.hasOwn(input.metrics, s) ? input.metrics[s] : NaN));
  const metrics = await checkedMetrics(actor, [...new Set(chosen)]);
  const name = String(flow.name ?? kit.name).trim().slice(0, 100) || "Starter Kit";
  const made = await feedFor(actor, siteUrl, { metrics: metrics.map((m) => m.id), feed: input.feedId ? { id: String(input.feedId) } : { name: String(input.feedName ?? "") }, makeKey: true }, name, `n8n: ${name}`.slice(0, 120), null, metrics);
  const slugs = Object.fromEntries(slots.map((s, i) => [s, metrics.find((m) => m.id === chosen[i])!.slug]));
  // A new name each time, so no login that already exists is picked up by it.
  const credential = `Ziffr key ${made.feed.name.slice(0, 60)} ${randomUUID().slice(0, 8)}`;
  const filled = fillKitFlow(flow, { address: n8nReaches, slugs, credential, path: () => randomUUID() });
  await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: made.feed.id, name: made.feed.name }, details: { template: `kit:${kit.packId}`, tool: "n8n", metrics: metrics.length, key: true } });
  return { file: input.file, text: JSON.stringify(filled.flow, null, 2) + "\n", key: made.key!, feed: made.feed, todo: filled.todo, credential: { name: credential, host: new URL(n8nReaches).hostname } };
}
