// A Feed taken into a Pack Draft (spec 0142; GLOSSARY: Pack Draft, Feed, Comes From): the Metrics it sends to come along,
// each says that another system sends it, and the file names the Automation Template that fills them. Nothing of the
// Feed itself (its name, its keys, its schedule) goes into the file. Visibility: Owners and Admins, who manage Feeds, on
// a draft of their own, and only for the Metrics they may take into it.
import { FEED_TEMPLATE_IDS, FEED_TEMPLATE_LABELS } from "@ziffr/pack";
import { type Actor, Refused } from "./actor";
import { db } from "./db";
import { listFeeds } from "./feeds";
import { checkPack, PACK_FORMAT, PACK_FORMAT_2 } from "./pack";
import { holdToContent } from "./pack-export";
import { addToPackDraft, packDraftOptions, parsed, written, type Doc } from "./pack-draft-items";
import { assertMayHaveDrafts, readPackDraft, replacePackDraft } from "./pack-drafts";

/** A Feed that may be taken: its name, the Metrics it sends to and the template its automation was made from. */
export type PackDraftFeed = { id: string; name: string; template: string | null; metrics: { id: number; name: string }[] };

const isTemplate = (t: unknown): t is (typeof FEED_TEMPLATE_IDS)[number] => (FEED_TEMPLATE_IDS as readonly unknown[]).includes(t);

/** Writes which template fills a Metric of the draft; "" takes the Metric out of them all. */
export function fillWith(doc: Doc, key: string, template: string) {
  const feeds = (doc.feeds ?? []).map((f) => ({ ...f, fills: f.fills.filter((k) => k !== key) })).filter((f) => f.fills.length);
  if (isTemplate(template)) {
    const found = feeds.find((f) => f.template === template);
    if (found) found.fills.push(key);
    else feeds.push({ template, fills: [key] });
  }
  if (feeds.length) doc.feeds = feeds;
  else delete doc.feeds;
}

/** The Feeds the actor may take into a draft of their own; none for someone who does not manage Feeds. */
export async function packDraftFeeds(actor: Actor, draftId: string): Promise<PackDraftFeed[]> {
  assertMayHaveDrafts(actor);
  await readPackDraft(actor, draftId);
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) return [];
  const [feeds, options, { data: expected, error }] = await Promise.all([
    listFeeds(actor),
    packDraftOptions(actor),
    db().from("feed_expected_metrics").select("feed_id, template_id").eq("workspace_id", actor.workspaceId),
  ]);
  if (error) throw error;
  const seen = new Set(options.metrics.map((m) => m.id));
  return feeds.map((f) => ({
    id: f.id, name: f.name,
    template: (expected ?? []).find((e) => e.feed_id === f.id && isTemplate(e.template_id))?.template_id ?? null,
    metrics: f.metrics.filter((m) => seen.has(m.id)).map(({ id, name }) => ({ id, name })),
  })).filter((f) => f.metrics.length);
}

/** Takes a Feed into the actor's own draft, with the template that fills its Metrics. Answers the Metrics' names. */
export async function addPackDraftFeed(actor: Actor, draftId: string, feedId: string, template: string): Promise<{ metrics: string[] }> {
  const feed = (await packDraftFeeds(actor, draftId)).find((f) => f.id === feedId);
  if (!feed) throw new Refused("That Feed cannot be taken into this Starter Kit.");
  if (!isTemplate(template)) throw new Refused("Choose the Automation Template its numbers come with.");
  const sources = () => readPackDraft(actor, draftId).then((d) => new Map(Object.entries(d.takenFrom).map(([key, source]) => [String(source), key])));
  const held = await sources();
  const missing = feed.metrics.filter((m) => !held.has(`metric:${m.id}`)).map((m) => m.id);
  if (missing.length) await addToPackDraft(actor, draftId, { metrics: missing });

  const now = await sources();
  const draft = await readPackDraft(actor, draftId);
  const doc = parsed(draft);
  const wanted = new Set(feed.metrics.map((m) => now.get(`metric:${m.id}`)));
  const filled: string[] = [];
  for (const entry of doc.contents.metrics ?? []) {
    const m = entry as unknown as { key: string; total?: unknown; comesFrom?: { by: string; system?: string }; metric: { name: string; formula?: unknown } };
    // A Derived Metric and a Total are computed, so no template fills them.
    if (!wanted.has(m.key) || m.metric.formula !== undefined || m.total) continue;
    // The kind of system is named after the template; the creator may reword it in step 2.
    if (m.comesFrom?.by !== "system") m.comesFrom = { by: "system", system: FEED_TEMPLATE_LABELS[template] };
    fillWith(doc, m.key, template);
    filled.push(m.metric.name);
  }
  if (!filled.length) throw new Refused("That Feed sends no number a template can fill.");
  if (doc.format === PACK_FORMAT) doc.format = PACK_FORMAT_2;
  holdToContent(doc);
  const next = written(doc);
  const checked = checkPack(next);
  if (!checked.ok) throw new Refused(`The Feed cannot be taken. ${checked.problems[0].message}`);
  await replacePackDraft(actor, draft.id, next, { ifUpdatedAt: draft.updatedAt });
  return { metrics: filled };
}
