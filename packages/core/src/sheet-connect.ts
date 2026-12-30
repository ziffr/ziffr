// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Feed, Feed Key, Metric): a
// person ticks numbers the Workspace has, pastes their file's link and gets an n8n workflow that reads the file's tab
// "Ziffr" and sends those numbers. The Feed and its keys are made by the operations a person uses by hand, so their
// checks hold here too. Nothing here makes a Metric. Opened for a Feed the person just made ("Set up" on it), that Feed
// is used instead of a new one; its id comes from the browser and is checked like everything else (chosenFeed).
// Security: Owners and Admins of the Workspace, never through a key, never in the demo. What the browser sends is
// untrusted: a number is taken only when this Workspace's page offers it, and the link only as sheetLocation reads it,
// because it goes into a file the person runs. A value is returned only once it has arrived, and only of a Metric the
// person sees.
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { automationTemplateFor } from "./feed-template-download";
import { metricHistory } from "./dashboards";
import { assertManagesFeeds, createFeed, removeFeedFromMetric, revokeFeedKey } from "./feeds";
// A Metric the actor may not change is neither listed, named nor put into a script: another person's stays theirs.
import { canEditMetric } from "./metrics";
import { assertNotMadeUp } from "./made-up-person";
import { beginnerFile, SHEET_FILE_NAME, sheetLocation, type SheetSignIn, type SheetTool } from "./sheet-connect-file";
import { trialEnded } from "./trials";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";

export type { SheetTool };

/** Those of these Metrics the actor may change. */
async function changeable<T extends { id: number }>(actor: Actor, metrics: T[]): Promise<T[]> {
  const may = await Promise.all(metrics.map((m) => canEditMetric(actor, Number(m.id))));
  return metrics.filter((_, i) => may[i]);
}

/** Whether the actor may change every Metric a Feed takes values for, those added by hand and archived ones included.
 * A Feed Key writes all of them (an archived one again once it is back), so these pages hand none to anyone else. */
async function mayChangeAllFed(actor: Actor, feedId: string): Promise<boolean> {
  const { data: asked, error } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId).is("stands_in_for", null);
  if (error) throw new Error("The Feed's Metrics could not be read.");
  if (!asked?.length) return true;
  const { data, error: unread } = await db().from("metrics").select("id").eq("workspace_id", actor.workspaceId).in("id", asked.map((t) => t.metric_id));
  if (unread) throw new Error("The Feed's Metrics could not be read.");
  return (await changeable(actor, data as { id: number }[])).length === data!.length;
}

/** The Automation Template a Starter Kit names for each spreadsheet. */
const TEMPLATE: Record<SheetTool, string> = { google: "google-sheets", excel: "excel" };
const NAMES: Record<SheetTool, string> = { google: "Google Sheet", excel: "Excel workbook" };
/** The most numbers one spreadsheet sends through this page. */
export const SHEET_NUMBERS_MAX = 100;
/** One Metric the file can send: `ticked` when it is sent now, or came with the last paste or Ziffr-tab import. */
export type SheetNumber = { id: number; name: string; ticked: boolean };

/** What the page shows. */
export type SheetConnectState = {
  /** The Metrics a file can send, ticked ones first. */
  numbers: SheetNumber[];
  /** Set once a file was made. */
  connected: {
    feedId: string;
    arrived: boolean;
    /** The latest call was refused. */
    refused: boolean;
    /** The newest value of each connected Metric the person sees, once the first have arrived. */
    values: { id: number; name: string; value: number }[];
  } | null;
};

type Fed = { id: number; name: string; archived: boolean };

async function connectionOf(workspaceId: string, tool: SheetTool): Promise<string | null> {
  const { data, error } = await db().from("sheet_connections").select("feed_id").eq("workspace_id", workspaceId).eq("tool", tool).maybeSingle();
  if (error) throw new Error("The connection could not be read.");
  return (data?.feed_id as string | null | undefined) ?? null;
}

/** The Feed named by the address of the page, or null when none is named. It comes from the browser: it must be a Feed
 * of this Workspace that takes keys, and one whose every Metric the person may change. Checked before anything is made
 * or changed. The caller has checked that the person manages Feeds. */
async function chosenFeed(actor: Actor, feed: unknown): Promise<string | null> {
  if (feed === undefined || feed === null) return null;
  const refusal = "Pick one of this Workspace's Feeds.";
  if (typeof feed !== "string" || !feed || feed.length > 100) throw new Forbidden(refusal);
  const { data, error } = await db().from("feeds").select("keyless").eq("workspace_id", actor.workspaceId).eq("person_id", feed).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("The Feed could not be read.");
  if (!data || data.keyless) throw new Forbidden(refusal);
  if (!(await mayChangeAllFed(actor, feed))) throw new Refused("This Feed also sends a number you may not change. Ask who set it up.");
  return feed;
}

/** The Metrics this Feed submits to, archived ones included: its key would write one again once it is brought back. */
async function fedBy(actor: Actor, feedId: string | null): Promise<Fed[]> {
  if (!feedId) return [];
  const [metrics, { data: asked, error: unasked }] = await Promise.all([
    // Names are kept sealed; getMetrics opens them.
    getMetrics(actor.workspaceId),
    db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId).is("stands_in_for", null),
  ]);
  if (unasked) throw new Error("The connection's Metrics could not be read.");
  const fed = new Set((asked ?? []).map((t) => Number(t.metric_id)));
  return metrics.filter((m) => fed.has(Number(m.id))).map((m) => ({ id: Number(m.id), name: m.name, archived: !!m.archived_at }));
}

/** The Metrics of the newest paste or Ziffr-tab import: the values marked `paste` within two minutes of the latest. */
async function lastImported(workspaceId: string): Promise<Set<number>> {
  const pasted = () => db().from("intake_log").select("metric_id, at").eq("workspace_id", workspaceId).contains("marks", ["paste"]).not("metric_id", "is", null);
  const { data: newest, error } = await pasted().order("at", { ascending: false }).limit(1);
  if (error) throw new Error("The last import could not be read.");
  if (!newest?.length) return new Set();
  const since = new Date(Date.parse(newest[0].at as string) - 120_000).toISOString();
  const { data, error: more } = await pasted().gte("at", since).limit(1000);
  if (more) throw new Error("The last import could not be read.");
  return new Set((data ?? []).map((r) => Number(r.metric_id)));
}

/** The Metrics a file may send for this person: live, taking API values, not calculated, and theirs to change. */
async function offerable(actor: Actor) {
  const metrics = (await getMetrics(actor.workspaceId)).filter((m) => !m.archived_at && !m.formula);
  return changeable(actor, metrics);
}

// Values are shown only of Metrics the person sees: metricHistory refuses the others, which are then left out.
async function newestOf(actor: Actor, fed: Fed[]): Promise<{ id: number; name: string; value: number }[]> {
  const read = await Promise.all(fed.map(async (m) => {
    try {
      const rows = (await metricHistory(actor, m.id)).observations as { value?: unknown; forecast?: boolean }[];
      const value = rows.find((r) => !r.forecast)?.value;
      return typeof value === "number" ? { id: m.id, name: m.name, value } : null;
    } catch (e) {
      if (e instanceof Forbidden || e instanceof Refused) return null;
      throw e;
    }
  }));
  return read.filter((v) => v !== null);
}

/** What the page shows for the Workspace the actor is in; `feed` is the Feed it was opened for, if any (untrusted).
 * Owners and Admins only. */
export async function sheetConnectState(actor: Actor, tool: SheetTool, feed?: unknown): Promise<SheetConnectState> {
  assertManagesFeeds(actor);
  const chosenId = await chosenFeed(actor, feed);
  const feedId = chosenId ?? await connectionOf(actor.workspaceId, tool);
  const [fed, metrics] = await Promise.all([fedBy(actor, feedId), offerable(actor)]);
  const live = fed.filter((m) => !m.archived);
  const sent = new Set(live.map((m) => m.id));
  const chosen = sent.size ? sent : await lastImported(actor.workspaceId);
  const numbers = metrics.map((m) => ({ id: Number(m.id), name: m.name, ticked: chosen.has(Number(m.id)) }))
    .sort((a, b) => Number(b.ticked) - Number(a.ticked) || a.name.localeCompare(b.name));
  let connected: SheetConnectState["connected"] = null;
  const mine = await changeable(actor, live);
  // A Feed picked by the person may already take values from elsewhere: it counts as connected here only once a file
  // of this page was made for it, and as arrived only once that file's key was used.
  const own = chosenId ? await earlierKeys(actor.workspaceId, tool, chosenId) : null;
  if (feedId && mine.length && (!own || own.length)) {
    const { data: feed } = await db().from("feeds").select("last_call_outcome").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).maybeSingle();
    const outcome = feed?.last_call_outcome;
    const arrived = (outcome === "changed" || outcome === "unchanged") && (!own || own.some((k) => k.used));
    connected = { feedId, arrived, refused: outcome === "refused" && (!own || own.some((k) => k.used)), values: arrived ? await newestOf(actor, mine) : [] };
  }
  return { numbers, connected };
}

async function assertMayChange(actor: Actor) {
  await assertNotMadeUp(actor, "connect a spreadsheet");
  refuseInDemo(actor);
  if (actor.key) throw new Forbidden("A key cannot set this up.");
  assertManagesFeeds(actor);
  if (await trialEnded(actor.workspaceId)) throw new Refused("This trial has ended: nothing is sent or taken any more.");
}

/** How the Feed Keys these pages make are named, before the date. A name for people: which keys are the pages' is
 * recorded in sheet_tool, so a key made by hand with the same name is left alone. */
const keyPrefix = (tool: SheetTool) => `${NAMES[tool]} page, `;

/** The live keys these pages made for this Feed earlier: a new download ends them. Keys made by hand are not among them. */
async function earlierKeys(workspaceId: string, tool: SheetTool, feedId: string): Promise<{ id: number; used: boolean }[]> {
  const { data, error } = await db().from("access_keys").select("id, last_used_at").eq("workspace_id", workspaceId).eq("feed_id", feedId).eq("sheet_tool", tool).is("revoked_at", null);
  if (error) throw new Error("The connection's keys could not be read.");
  return (data ?? []).map((k) => ({ id: Number(k.id), used: !!k.last_used_at }));
}

/** The ticked Metric ids the browser sent, each one among those offered. */
function wanted(input: unknown, offered: Set<number>): number[] {
  if (!Array.isArray(input) || !input.length) throw new Refused("Tick at least one number.");
  if (input.length > SHEET_NUMBERS_MAX) throw new Refused(`At most ${SHEET_NUMBERS_MAX} numbers.`);
  const ids = [...new Set(input)];
  if (!ids.every((id): id is number => Number.isSafeInteger(id) && offered.has(id as number))) throw new Refused("The numbers on this page changed. Reload it.");
  return ids;
}

/** The Feed that will send the ticked Metrics, and what it sends now that is no longer ticked. Changes no Metric's
 * Submitters: a new Feed is made here, everything else after the file (connectSheet). `chosen` is an existing Feed the
 * person opened the page for, already checked by chosenFeed; the Workspace's own connection is then left as it is. */
async function saveFeed(actor: Actor, tool: SheetTool, input: unknown, chosen: string | null): Promise<{ feedId: string; ids: number[]; dropped: Fed[] }> {
  const [before, metrics] = await Promise.all([chosen ?? connectionOf(actor.workspaceId, tool), offerable(actor)]);
  const offered = new Set(metrics.map((m) => Number(m.id)));
  const ids = wanted(input, offered);
  let feedId = before;
  if (feedId && !chosen) {
    // A Feed deleted since is replaced.
    const { data } = await db().from("feeds").select("person_id").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).is("deleted_at", null).maybeSingle();
    if (!data) feedId = null;
  }
  const fed = await fedBy(actor, feedId);
  // Of a picked Feed only what the page could show can be unticked: an archived or calculated Metric stays on it.
  const dropped = fed.filter((m) => !ids.includes(m.id) && (!chosen || offered.has(m.id)));
  if ((await changeable(actor, dropped)).length < dropped.length) throw new Refused(`This ${NAMES[tool]} also sends a number you may not change. Ask who set it up to change it.`);
  // A Feed Key writes every Metric of its Feed: none is handed to a person who may not change them all. The ticked ones
  // are all theirs to change, so what the Feed has now decides it.
  if (feedId && !(await mayChangeAllFed(actor, feedId))) throw new Refused(`This ${NAMES[tool]} also sends a number you may not change. Ask who set it up.`);
  feedId ??= (await createFeed(actor, NAMES[tool], "state")).id;
  if (!chosen) {
    const { error } = await db().from("sheet_connections").upsert({ workspace_id: actor.workspaceId, tool, feed_id: feedId }, { onConflict: "workspace_id,tool" });
    if (error) throw new Error("The connection could not be saved.");
  }
  return { feedId, ids, dropped };
}

/** What the page offers as the download: the file (it holds the new Feed Key), when that key ends and which sign-in
 * the file asks for. */
export type SheetWorkflow = { fileName: string; workflow: string; feedId: string; keyExpiresOn: string | null; signIn: SheetSignIn };

/** Gives the n8n workflow for the ticked Metrics: the Automation Template with this Ziffr's address, the workbook or sheet
 * behind the pasted link and a new Feed Key, which writes only this Feed's Metrics. The caller hands it to the person
 * once and keeps it nowhere. The keys of earlier downloads for this Feed stop working, so an older workflow stops until
 * the new file is imported. */
export async function connectSheet(actor: Actor, tool: SheetTool, numbers: unknown, link: unknown, siteUrl: string, n8nReaches: string = siteUrl, webhookBase: string = "", feed?: unknown): Promise<SheetWorkflow> {
  await assertMayChange(actor);
  const chosen = await chosenFeed(actor, feed);
  // The link is checked first, so a wrong one makes nothing.
  const where = sheetLocation(tool, link);
  const { feedId, ids, dropped } = await saveFeed(actor, tool, numbers, chosen);
  const earlier = await earlierKeys(actor.workspaceId, tool, feedId);
  const keyName = keyPrefix(tool) + (await workspaceToday(actor.workspaceId));
  // Adds the ticked Metrics to the Feed, after its own checks of each, and makes the key.
  const made = await automationTemplateFor(actor, siteUrl, { template: TEMPLATE[tool], metrics: ids, feed: { id: feedId }, makeKey: true }, n8nReaches, webhookBase, keyName);
  // Only after the new key and file are made: a failure before leaves the running workflow as it was, what it sends
  // and its key.
  const { error } = await db().from("access_keys").update({ sheet_tool: tool }).eq("workspace_id", actor.workspaceId).eq("id", made.key!.id);
  if (error) throw new Error("The key could not be saved.");
  for (const m of dropped) await removeFeedFromMetric(actor, m.id, feedId);
  for (const key of earlier) await revokeFeedKey(actor, key.id);
  return { fileName: SHEET_FILE_NAME[tool], workflow: beginnerFile(made.workflow, tool, where), feedId, keyExpiresOn: made.key?.expiresOn ?? null, signIn: where.signIn };
}
