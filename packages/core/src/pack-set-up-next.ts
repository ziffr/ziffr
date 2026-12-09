// "To finish, do this" (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Feed Key, Submitter): the steps a Pack lists to
// finish outside Ziffr, with their Placeholders filled for the person who just set it up. A step that uses {feedKey} makes
// the Feed Key at the person's press, here, and the key is returned once.
// Security: the Pack's words are untrusted and are read again from what the install kept (pack-next-read.ts). The browser names
// nothing but the install: the Feed, its Submitters and the key come from here, through the same operations and permission as
// any Feed Key (Owners and Admins, never a key, never the demo). The key is part of the answer only, never stored in the Pack
// or an export, never logged (the audit entry of a key names the key's label and end date, not its secret). A link is returned
// as the Pack wrote it and opened only by the person's own click.
import type { Actor } from "./actor";
import { Refused } from "./actor";
import { db } from "./db";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey, listFeeds } from "./feeds";
import { packAfter } from "./pack-after";
import { filledSteps } from "./pack-next-read";
import { usesFeedKey } from "@ziffr/pack/pack-next";
import type { PackNextStep } from "@ziffr/pack/set-up";

/** What the last screen holds of a Pack's steps before anything is made: how many, and whether they need a Feed Key. */
export type PackNextState = { count: number; needsKey: boolean; steps: PackNextStep[] | null };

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

/** The steps of a set-up Pack as the last screen first shows them: filled, unless one needs a Feed Key, which waits for
 * the person's press. Nothing is made. */
export async function packNextState(actor: Actor, installId: number, siteUrl: string): Promise<PackNextState | null> {
  const a = await packAfter(actor, installId);
  const next = a.declarations.setUp?.next;
  if (!next?.length) return null;
  const needsKey = usesFeedKey(next);
  return { count: next.length, needsKey, steps: needsKey ? null : filledSteps(next, { feedUrl: feedAddress(siteUrl), workspaceName: await workspaceName(actor.workspaceId) }) };
}

/** Makes the Feed Key a Pack's steps use and returns the steps with it filled in, once. The Feed is named after the Pack and
 * becomes a Submitter of the Metrics the Pack feeds that the person may edit. Only those who may create Feeds. */
export async function finishPackSteps(actor: Actor, installId: number, siteUrl: string): Promise<PackNextStep[]> {
  assertManagesFeeds(actor);
  const a = await packAfter(actor, installId);
  const next = a.declarations.setUp?.next;
  if (!next?.length) throw new Refused("This Pack lists no steps to finish.");
  if (!usesFeedKey(next)) return filledSteps(next, { feedUrl: feedAddress(siteUrl), workspaceName: await workspaceName(actor.workspaceId) });
  const name = a.name;
  const feed = (await listFeeds(actor)).find((f) => f.name === name) ?? (await createFeed(actor, name));
  const fed = fedKeys(a.declarations);
  for (const m of a.metrics) if (m.edits && fed.has(m.key)) await addFeedToMetric(actor, m.id, feed.id);
  // A key ends within a year, the rule for every Feed Key: 364 days leaves no room for a clock that is a day out.
  const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
  const { secret } = await createFeedKey(actor, feed.id, { name: `${name}: steps`, expiresOn });
  return filledSteps(next, { feedKey: secret, feedUrl: feedAddress(siteUrl), workspaceName: await workspaceName(actor.workspaceId) });
}
