// "Connect n8n" for a flow of an accepted Starter Kit (spec 0142; GLOSSARY: Starter Kit, Feed, Feed Key, Webhook): on an
// Owner's or Admin's click it makes what the flow signs in with and hands back the flow filled in. A flow that sends values
// gets a new Feed and its key, never an existing Feed: its key would reach that Feed's other Metrics too. A task or export
// flow gets a Webhook. Key and signing secret are returned this once, beside the file and never in it, a log or a URL.
import { flowName, flowTags } from "@ziffr/pack/flow-name";
import { workspaceName } from "./workspace-settings";
import { randomUUID } from "node:crypto";
import type { Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { assertManagesFeeds } from "./feeds";
import { feedSetupMetricChoices } from "./feed-setup";
import { assertSiteAddress, checkedMetrics, feedFor } from "./feed-template-download";
import { checkKitFlow, fillKitFlow, metricSlots, webhookEvents, webhookUse, type KitFlowFile, type Todo } from "./kit-connect-fill";
import { downloadFlow, listAcceptedFlows } from "./kit-flows";
import { createMetric } from "./metrics";
import { metricCatalog } from "./page-data";
import type { CatalogMetric } from "./types";
import { assertAnswersAsN8n, createWebhook, listWebhooks, type AskAddress } from "./webhooks";

/** What the "Connect n8n" step asks before the click. */
export type KitConnectPlan = {
  /** The names under which the flow waits for a Metric. */
  slots: string[];
  /** The Metrics the person may choose, the Starter Kit's own first. A negative id is a Metric of the kit that is not made
   * yet (its Metric Catalog entry): connecting makes it. */
  metrics: { id: number; name: string; fromKit: boolean; isNew?: boolean }[];
  /** Null for a flow that sends values. Else it needs a Webhook: "sends" makes one, "reports" takes one already made. */
  webhook: "sends" | "reports" | null;
  webhooks: { id: string; name: string; createdAt: string; enabled: boolean }[];
};

/** What connecting hands back, shown this once. */
export type KitConnection = { file: string; text: string; todo: Todo[] } & (
  | { kind: "feed"; key: { secret: string; expiresOn: string }; feed: { id: string; name: string }; credential: { name: string; host: string } }
  /** `reportsBack`: a second flow tells Ziffr what happened and takes the same secret (the Task flows, not an export's). */
  | { kind: "webhook"; webhook: { id: string; secret: string | null }; reportsBack: boolean }
);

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
  checkKitFlow(flow);
  return { kit, flow };
}

/** A name from the kit that Ziffr gives to what it makes, only when it is plain words. */
const plainName = (...names: unknown[]) => names.map((n) => String(n ?? "").trim()).find((n) => /^[\w .-]{1,40}$/.test(n)) ?? "Starter Kit";

/** What connecting one accepted flow would ask (Owners and Admins); nothing is made. */
export async function planKitConnect(actor: Actor, offerId: string, file: string): Promise<KitConnectPlan> {
  assertManagesFeeds(actor);
  const { kit, flow } = await acceptedFlow(actor, offerId, file);
  const webhook = webhookUse(flow);
  if (webhook) return { slots: [], metrics: [], webhook, webhooks: webhook === "reports" ? (await listWebhooks(actor)).map((w) => ({ id: w.id, name: w.name, createdAt: w.createdAt, enabled: w.enabled })) : [] };
  const [choices, own] = await Promise.all([feedSetupMetricChoices(actor), kitMetrics(actor, kit.packId)]);
  const metrics = [
    ...choices.map((m) => ({ ...m, fromKit: own.made.has(m.id) })),
    ...own.unmade.map((c) => ({ id: -Number(c.id), name: c.name, fromKit: true, isNew: true })),
  ].sort((a, b) => Number(b.fromKit) - Number(a.fromKit));
  return { slots: metricSlots(flow), metrics, webhook: null, webhooks: [] };
}

/**
 * Makes what the flow signs in with and hands back the filled flow (Owners and Admins). Everything is checked before anything
 * is made. `n8nReaches` is where n8n finds this Ziffr. A Feed flow takes `metrics`, a Metric id for each slot; a Webhook flow
 * takes `n8nAddress` (where Ziffr reaches n8n, to make the Webhook) or `webhookId` (one already made).
 */
export async function connectKitFlow(actor: Actor, siteUrl: string, input: { offerId: string; file: string; metrics?: Record<string, number>; feedName?: string; n8nAddress?: string; webhookId?: string }, n8nReaches: string = siteUrl, ask?: AskAddress): Promise<KitConnection> {
  assertManagesFeeds(actor);
  assertSiteAddress(siteUrl);
  assertSiteAddress(n8nReaches);
  const { kit, flow } = await acceptedFlow(actor, input.offerId, input.file);
  const use = webhookUse(flow);
  if (use) {
    const path = `ziffr-${randomUUID()}`;
    let webhook: { id: string; secret: string | null };
    if (use === "sends") {
      const base = String(input.n8nAddress ?? "").trim().replace(/\/+$/, "");
      if (!/^https?:\/\/[^/?#\s]+(\/[^?#\s]*)?$/.test(base)) throw new Error("Give your n8n\u2019s address, such as https://n8n.example.com.");
      // Asked first: a mistyped address makes nothing, so trying again leaves no Webhook behind.
      await assertAnswersAsN8n(actor, base, ask);
      // Two Webhooks of one name could not be told apart in the list of the flow that reports back.
      const taken = new Set((await listWebhooks(actor)).map((w) => w.name));
      const wanted = `n8n: ${plainName(flow.name, kit.name)}`;
      let name = wanted;
      for (let i = 2; taken.has(name); i++) name = `${wanted} ${i}`;
      webhook = await createWebhook(actor, { name, url: `${base}/webhook/${path}`, events: webhookEvents(flow) });
    } else {
      const found = (await listWebhooks(actor)).find((w) => w.id === input.webhookId);
      if (!found) throw new Error("Choose the Webhook of the flow that brings the Tasks. Connect that one first if there is none.");
      webhook = { id: found.id, secret: null };
    }
    const filled = fillKitFlow(flow, { address: n8nReaches, webhook, path: () => path });
    // The template's own placeholder path is replaced too, so the step answers at the address the Webhook holds.
    for (const n of filled.flow.nodes) if (use === "sends" && n.type === "n8n-nodes-base.webhook") n.parameters!.path = path;
    const workspace = await workspaceName(actor);
    filled.flow.name = flowName(flow.name ?? kit.name, { workspace });
    const events = webhookEvents(flow);
  Object.assign(filled.flow, { tags: flowTags(events.includes("export.ready") ? "Export" : events.includes("value.missing") ? "Feed" : "Tasks", workspace) });
    return { kind: "webhook", file: input.file, text: JSON.stringify(filled.flow, null, 2) + "\n", webhook, reportsBack: events.includes("action.created"), todo: filled.todo };
  }
  // A flow with no step that sends to a Feed would get a key for nothing.
  if (!fillKitFlow(flow, { address: n8nReaches, path: () => "x" }).slotted) throw new Error("Ziffr found no step in this flow that sends to a Feed, so it makes no key. Download the flow and set it up by hand.");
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
      name: e.name, description: e.description, calculationNote: e.calculation_note, askNote: e.ask_note ?? undefined, hidden: e.hidden_from_lists === true, format: e.format, decimals: e.decimals, period: e.period,
      submissionRule: e.submission_rule, polarity: e.polarity, aggregation: e.aggregation, sources: ["api"], fromCatalogId: e.id,
      ...(e.format === "currency" ? {} : { unit: e.unit, unitPosition: e.unit_position }),
    });
    fresh.set(-Number(e.id), Number(m.id));
  }
  const picked = chosen.map((id) => fresh.get(id) ?? id);
  const metrics = await checkedMetrics(actor, [...new Set(picked)]);
  const name = plainName(flow.name, kit.name);
  const made = await feedFor(actor, siteUrl, { metrics: metrics.map((m) => m.id), feed: { name: String(input.feedName ?? "") }, makeKey: true }, name, `n8n: ${name}`, null, metrics);
  const slugs = Object.fromEntries(slots.map((s, i) => [s, metrics.find((m) => m.id === picked[i])!.slug]));
  // A new name each time, so no login that already exists is picked up by it; no words of the kit's maker are in it.
  const credential = `Ziffr key ${randomUUID().slice(0, 8)}`;
  const filled = fillKitFlow(flow, { address: n8nReaches, slugs, credential, path: () => randomUUID() });
  await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: made.feed.id, name: made.feed.name }, details: { template: `kit:${kit.packId}`, tool: "n8n", metrics: metrics.length, key: true } });
  // Metrics this person may change (checkedMetrics), so their names may go into the file.
  const workspace = await workspaceName(actor);
  filled.flow.name = flowName(flow.name ?? kit.name, { metrics: metrics.map((m) => m.name), workspace });
  Object.assign(filled.flow, { tags: flowTags("Feed", workspace) });
  return { kind: "feed", file: input.file, text: JSON.stringify(filled.flow, null, 2) + "\n", key: made.key!, feed: made.feed, todo: filled.todo, credential: { name: credential, host: new URL(n8nReaches).hostname } };
}
