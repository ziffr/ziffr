// "To finish, do this" (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Feed Key, Submitter): the steps a Pack lists to
// finish outside Ziffr, with their Placeholders filled for the person who just set it up. The Feed Key, where the
// Pack declares a Feed, is made at the person's press and returned once; no step can hold it.
// Security: the Pack's words are untrusted and are read again from what the install kept (pack-next-read.ts). The browser names
// nothing but the install: the Feed, its Submitters and the key come from here, through the same operations and permission as
// any Feed Key (Owners and Admins, never a key, never the demo). The key is part of the answer only, never stored in the Pack
// or an export, never logged (the audit entry of a key names the key's label and end date, not its secret). A link is returned
// as the Pack wrote it and opened only by the person's own click.
import type { Actor } from "./actor";
import { Refused } from "./actor";
import { db } from "./db";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey, deleteFeed } from "./feeds";
import { packAfter } from "./pack-after";
import { filledSteps } from "./pack-next-read";
import type { PackNextStep } from "@ziffr/pack/set-up";

/** What the last screen holds of a Pack's steps: them, filled; and whether the Pack declares a Feed, for which the screen
 * offers to make a Feed Key. Nothing is made by reading this. */
export type PackNextState = { count: number; canKey: boolean; steps: PackNextStep[] };

/** The address a Feed sends its values to (the Feed API of this Ziffr). */
export const feedAddress = (siteUrl: string): string => `${siteUrl.replace(/\/+$/, "")}/api/v1/feed/observations`;

async function workspaceName(workspaceId: string): Promise<string> {
  const { data } = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  return typeof data?.name === "string" ? data.name : "";
}

/** The keys of the Metric Catalog entries the Pack feeds from outside, from what its install declared. */
function fedKeys(d: { metrics: { key: string; comesFrom?: string }[]; feeds?: { fills: string[] }[] }): Set<string> {
  return new Set([...d.metrics.filter((m) => m.comesFrom === "system").map((m) => m.key), ...(d.feeds ?? []).flatMap((f) => f.fills)]);
}

/** The steps of a set-up Pack as the last screen shows them, filled. Nothing is made. */
export async function packNextState(actor: Actor, installId: number, siteUrl: string): Promise<PackNextState | null> {
  const a = await packAfter(actor, installId);
  const next = a.declarations.setUp?.next;
  if (!next?.length) return null;
  const canKey = fedKeys(a.declarations).size > 0;
  return { count: next.length, canKey, steps: filledSteps(next, { feedUrl: feedAddress(siteUrl), workspaceName: await workspaceName(actor.workspaceId) }) };
}

/** Makes a new Feed and a Feed Key for it, at the person's press, and returns the key once. The Feed is named by Ziffr, never
 * looked up by any name a Pack wrote (so no other Feed can be reused or its key shown), and becomes a Submitter only of the
 * Metrics this install made and the person may edit. Only those who may create Feeds. The key is in the answer only. */
export async function makePackFeedKey(actor: Actor, installId: number): Promise<{ secret: string; expiresOn: string }> {
  assertManagesFeeds(actor);
  const a = await packAfter(actor, installId);
  const fed = fedKeys(a.declarations);
  if (!a.declarations.setUp?.next?.length || fed.size === 0) throw new Refused("This Starter Kit has no Feed to make a key for.");
  const feed = await createFeed(actor, `${a.name} (set-up)`);
  try {
    for (const m of a.metrics) if (m.edits && fed.has(m.key)) await addFeedToMetric(actor, m.id, feed.id);
    // A key ends within a year, the rule for every Feed Key: 364 days leaves no room for a clock that is a day out.
    const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
    const { secret } = await createFeedKey(actor, feed.id, { name: `${a.name}: set-up`, expiresOn });
    return { secret, expiresOn };
  } catch (e) {
    // No half-made Feed is left behind; the first error is the one the person hears.
    await deleteFeed(actor, feed.id).catch(() => {});
    throw e;
  }
}
