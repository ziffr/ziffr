// "To finish, do this" (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Feed Key, Submitter): the steps a Pack lists to
// finish outside Ziffr, with their Placeholders filled for the person who just set it up. The Feed Key, where the
// Pack declares a Feed, is made at the person's press and returned once; no step can hold it.
// Security: the Pack's words are untrusted and are read again from what the install kept (pack-next-read.ts). The browser names
// nothing but the install: the Feed, its Submitters and the key come from here, through the same operations and permission as
// any Feed Key (Owners and Admins, never a key, never the demo). The key is part of the answer only, never stored in the Pack
// or an export, never logged (the audit entry of a key names the key's label and end date, not its secret). A link is returned
// as the Pack wrote it and opened only by the person's own click.
// One Feed per install: the Feed made is recorded on the install, and while it lives no second Feed or key is made here.
import { joinKitWorkflows } from "./pack-join-workflow";
import type { Actor } from "./actor";
import { Refused } from "./actor";
import { db } from "./db";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey, deleteFeed } from "./feeds";
import { packAfter } from "./pack-after";
import { filledSteps } from "./pack-next-read";
import { otherHosts } from "@ziffr/pack/pack-next";
import type { PackNextStep } from "@ziffr/pack/set-up";

/** What the last screen holds of a Pack's steps: them, filled; whether the Pack declares a Feed, for which the screen
 * offers to make a Feed Key; the name of the Feed already made for this install, or null; and for each step the other
 * addresses its copy block names. Nothing is made by reading this. */
export type PackNextState = { count: number; canKey: boolean; feed: string | null; steps: PackNextStep[]; otherHosts: string[][] };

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

/** The Feed recorded on this install of the actor's Workspace: `id` as stored, `name` only while that Feed lives. */
async function installFeed(workspaceId: string, installId: number): Promise<{ id: string | null; name: string | null }> {
  const { data, error } = await db().from("pack_installs").select("feed_id").eq("id", installId).eq("workspace_id", workspaceId).single();
  if (error) throw new Error("The Starter Kit's Feed could not be read.");
  const id = (data.feed_id as string | null) ?? null;
  if (!id) return { id, name: null };
  const { data: feed, error: unread } = await db().from("feeds").select("name").eq("workspace_id", workspaceId).eq("person_id", id).is("deleted_at", null).maybeSingle();
  if (unread) throw new Error("The Starter Kit's Feed could not be read.");
  return { id, name: (feed?.name as string | undefined) ?? null };
}

const made = (name: string) => `The Feed “${name}” was already made for this Starter Kit. Make a new key under Connections → Coming in → Feeds.`;

/** The steps of a set-up Pack as the last screen shows them, filled. Nothing is made. */
export async function packNextState(actor: Actor, installId: number, siteUrl: string): Promise<PackNextState | null> {
  const a = await packAfter(actor, installId);
  const next = a.declarations.setUp?.next;
  if (!next?.length) return null;
  const canKey = fedKeys(a.declarations).size > 0;
  const feed = canKey ? (await installFeed(actor.workspaceId, a.installId)).name : null;
  // The hosts are read from the text as the author wrote it, so Ziffr's own address (filled in for {feedUrl}) is not one.
  return { count: next.length, canKey, feed, steps: filledSteps(next, { feedUrl: feedAddress(siteUrl), workspaceName: await workspaceName(actor.workspaceId) }), otherHosts: next.map((s) => otherHosts(s.copy ?? "")) };
}

/** Makes a new Feed and a Feed Key for it, at the person's press, and returns the key once. The Feed is named by Ziffr, never
 * looked up by any name a Pack wrote (so no other Feed can be reused or its key shown), and becomes a Submitter only of the
 * Metrics this install made and the person may edit. Only those who may create Feeds. The key is in the answer only. One Feed per install: refused while the one made before lives,
 * and of two presses at once only one keeps its Feed. */
export async function makePackFeedKey(actor: Actor, installId: number): Promise<{ secret: string; expiresOn: string; /** The Workflows the connected Metrics joined. */ joined: string[] }> {
  assertManagesFeeds(actor);
  const a = await packAfter(actor, installId);
  const fed = fedKeys(a.declarations);
  if (!a.declarations.setUp?.next?.length || fed.size === 0) throw new Refused("This Starter Kit has no Feed to make a key for.");
  const before = await installFeed(actor.workspaceId, a.installId);
  if (before.name !== null) throw new Refused(made(before.name));
  const feed = await createFeed(actor, `${a.name} (set-up)`);
  try {
    // Recorded only where the install still holds what was read above: a press that ran at the same time wins once.
    const record = db().from("pack_installs").update({ feed_id: feed.id }).eq("id", a.installId).eq("workspace_id", actor.workspaceId);
    const { data: kept, error } = await (before.id === null ? record.is("feed_id", null) : record.eq("feed_id", before.id)).select("id");
    if (error) throw new Error("The Feed could not be recorded.");
    if (!kept?.length) throw new Refused("A Feed is being made for this Starter Kit already. Look under Connections → Coming in → Feeds.");
    // Joined only once the key is made: a failure removes the Feed, and must leave no Metric on a Workflow.
    const connected: number[] = [];
    for (const m of a.metrics) {
      if (!m.edits || !fed.has(m.key)) continue;
      await addFeedToMetric(actor, m.id, feed.id, { join: false });
      connected.push(m.id);
    }
    // A key ends within a year, the rule for every Feed Key: 364 days leaves no room for a clock that is a day out.
    const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
    const { secret } = await createFeedKey(actor, feed.id, { name: `${a.name}: set-up`, expiresOn });
    return { secret, expiresOn, joined: await joinKitWorkflows(actor, connected) };
  } catch (e) {
    // No half-made Feed is left behind; the first error is the one the person hears.
    await deleteFeed(actor, feed.id).catch(() => {});
    throw e;
  }
}
