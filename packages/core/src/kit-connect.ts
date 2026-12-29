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
import { createMetric } from "./metrics";
import { metricCatalog } from "./page-data";
import type { CatalogMetric } from "./types";

/** What the "Connect n8n" step asks before the click. */
export type KitConnectPlan = {
  /** The names under which the flow waits for a Metric. */
  slots: string[];
  /** The Metrics the person may choose, the Starter Kit's own first. A negative id is a Metric of the kit that is not made
   * yet (its Metric Catalog entry): connecting makes it. */
  metrics: { id: number; name: string; fromKit: boolean; isNew?: boolean }[];
  feeds: { id: string; name: string }[];
};

/**
 * What this kit brought to this Workspace: the Metrics an install made or took up (ids only, filtered by what the person may
 * choose), and the Metric Catalog entries no Metric was made from yet. Accepting a kit adds only the entries.
 */
async function kitMetrics(actor: Actor, packId: string): Promise<{ made: Set<number>; unmade: CatalogMetric[] }> {
  const workspaceId = actor.workspaceId;
  const installs = ((await db().from("pack_installs").select("id").eq("workspace_id", workspaceId).eq("pack_id", packId).throwOnError()).data ?? []).map((i) => Number(i.id));
  const made = new Set<number>();
  if (!installs.length) return { made, unmade: [] };
  const [catalog, setups] = await Promise.all([
    metricCatalog(actor) as unknown as Promise<(CatalogMetric & { pack_install_id: number | null })[]>,
    db().from("pack_setups").select("id").eq("workspace_id", workspaceId).in("install_id", installs).throwOnError(),
  ]);
  const entries = catalog.filter((c) => c.pack_install_id != null && installs.includes(Number(c.pack_install_id)));
  const used = new Set<number>();
  if (entries.length) {
    for (const m of (await db().from("metrics").select("id, from_catalog_id, archived_at").eq("workspace_id", workspaceId).in("from_catalog_id", entries.map((c) => c.id)).throwOnError()).data ?? []) {
      made.add(Number(m.id));
      if (!m.archived_at) used.add(Number(m.from_catalog_id));
    }
  }
  const runs = (setups.data ?? []).map((s) => s.id);
  if (runs.length) for (const i of (await db().from("pack_setup_items").select("object_id").eq("workspace_id", workspaceId).eq("kind", "metric").in("setup_id", runs).throwOnError()).data ?? []) made.add(Number(i.object_id));
  // A set-up may have made a Metric under another entry's name, so an entry is offered only while the kit has no Metric here.
  return { made, unmade: made.size && runs.length ? [] : entries.filter((c) => !used.has(Number(c.id))) };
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
  const [choices, own, feeds] = await Promise.all([feedSetupMetricChoices(actor), kitMetrics(actor, kit.packId), listFeeds(actor)]);
  const metrics = [
    ...choices.map((m) => ({ ...m, fromKit: own.made.has(m.id) })),
    ...own.unmade.map((c) => ({ id: -Number(c.id), name: c.name, fromKit: true, isNew: true })),
  ].sort((a, b) => Number(b.fromKit) - Number(a.fromKit));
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
  // A negative choice is one of the kit's Metrics that is not made yet. Everything is checked before the first is made.
  const unmade = chosen.some((id) => id < 0) ? (await kitMetrics(actor, kit.packId)).unmade : [];
  const entries = [...new Set(chosen.filter((id) => id < 0))].map((id) => {
    const entry = unmade.find((c) => Number(c.id) === -id);
    if (!entry) throw new Error("That Metric is not available. Open \u201cConnect n8n\u201d again.");
    return entry;
  });
  const existing = [...new Set(chosen.filter((id) => !(id < 0)))];
  if (existing.length || !entries.length) await checkedMetrics(actor, existing);
  const fresh = new Map<number, number>();
  for (const e of entries) {
    // Only the Feed records into it: nobody is asked, and it is the clicking person's to change.
    const m = await createMetric(actor, {
      name: e.name, description: e.description, calculationNote: e.calculation_note, askNote: e.ask_note ?? undefined, format: e.format, decimals: e.decimals, period: e.period,
      submissionRule: e.submission_rule, polarity: e.polarity, aggregation: e.aggregation, sources: ["api"], fromCatalogId: e.id,
      ...(e.format === "currency" ? {} : { unit: e.unit, unitPosition: e.unit_position }),
    });
    fresh.set(-Number(e.id), Number(m.id));
  }
  const picked = chosen.map((id) => fresh.get(id) ?? id);
  const metrics = await checkedMetrics(actor, [...new Set(picked)]);
  const name = String(flow.name ?? kit.name).trim().slice(0, 100) || "Starter Kit";
  const made = await feedFor(actor, siteUrl, { metrics: metrics.map((m) => m.id), feed: input.feedId ? { id: String(input.feedId) } : { name: String(input.feedName ?? "") }, makeKey: true }, name, `n8n: ${name}`.slice(0, 120), null, metrics);
  const slugs = Object.fromEntries(slots.map((s, i) => [s, metrics.find((m) => m.id === picked[i])!.slug]));
  // A new name each time, so no login that already exists is picked up by it.
  const credential = `Ziffr key ${made.feed.name.slice(0, 60)} ${randomUUID().slice(0, 8)}`;
  const filled = fillKitFlow(flow, { address: n8nReaches, slugs, credential, path: () => randomUUID() });
  await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: made.feed.id, name: made.feed.name }, details: { template: `kit:${kit.packId}`, tool: "n8n", metrics: metrics.length, key: true } });
  return { file: input.file, text: JSON.stringify(filled.flow, null, 2) + "\n", key: made.key!, feed: made.feed, todo: filled.todo, credential: { name: credential, host: new URL(n8nReaches).hostname } };
}
