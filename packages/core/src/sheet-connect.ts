// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Starter Kit, Feed, Feed Key,
// Metric, Workspace Limit): a person says where each number stands, one cell or dates and values, and gets an
// n8n workflow that sends them. Metrics, the Feed and its keys are made by the operations a person uses
// by hand, so their checks and the Workspace Limit hold here too.
// Security: Owners and Admins of the Workspace, never through a key, never in the demo. What the browser sends is
// untrusted: a number is taken only when this Workspace's page lists it, and a place only as tab and cell addresses
// (checkedMetricCells), because it goes into a file the person runs. A value is returned only once it has arrived, and only of a Metric the
// person sees.
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { automationTemplateFor } from "./feed-template-download";
import { checkedCells, checkedMetricCells, type MetricCells } from "./feed-template-slots";
import { metricHistory } from "./dashboards";
import { addFeedToMetric, assertManagesFeeds, createFeed, removeFeedFromMetric } from "./feeds";
// A Metric the actor may not change is neither listed, named nor put into a script: another person's stays theirs.
import { changeable, mayChangeAllFed } from "./github-connect";
import { assertNotMadeUp } from "./made-up-person";
import { createMetric } from "./metrics";
import { placeMaps } from "./pack-setup-build";
import { setUpFromPack } from "./pack-setup";
import { installedForSetup, roomNow, type InstalledForSetup, type PackSetupRoom } from "./pack-setup-install";
import { isComputed } from "./pack-setup-totals";
import { beginnerFile, SHEET_FILE_NAME, sheetLocation, type SheetTool } from "./sheet-connect-file";
import { getMetrics } from "./workspace-data";

export type { SheetTool };

/** The Automation Template a Starter Kit names for each spreadsheet. */
const TEMPLATE: Record<SheetTool, string> = { google: "google-sheets", excel: "excel" };
const NAMES: Record<SheetTool, string> = { google: "Google Sheet", excel: "Excel workbook" };
/** The most numbers one spreadsheet sends through this page. */
export const SHEET_NUMBERS_MAX = 100;
/** How often a number of the person's own may come. */
export const SHEET_PERIODS = ["day", "week", "month", "quarter", "year"] as const;

/** One line of the page: `id` is `m:<Metric id>` for a Metric there is, `k:<catalog key>` for one of the kit not yet made. */
export type SheetNumber = { id: string; name: string; sending: boolean; cells: MetricCells };

/** What the page shows. */
export type SheetConnectState = {
  /** The Starter Kit the numbers are offered from, if any. */
  kit: { install: number; name: string } | null;
  numbers: SheetNumber[];
  /** The Workspace's room for more Metrics, or null when nothing limits. */
  room: PackSetupRoom | null;
  /** Set once the numbers are saved. */
  connected: {
    feedId: string;
    arrived: boolean;
    /** The latest call was refused. */
    refused: boolean;
    /** The newest value of each connected Metric the person sees, once the first have arrived. */
    values: { id: number; name: string; value: number }[];
  } | null;
};

type Row = { feed_id: string | null; cells: Record<string, MetricCells> };
type Fed = { id: number; name: string; slug: string; cells: MetricCells };

async function connectionOf(workspaceId: string, tool: SheetTool): Promise<Row | null> {
  const { data, error } = await db().from("sheet_connections").select("feed_id, cells").eq("workspace_id", workspaceId).eq("tool", tool).maybeSingle();
  if (error) throw new Error("The connection could not be read.");
  return data as Row | null;
}

/** The saved numbers whose Metric is still live and still takes this Feed's values, with their places. */
async function fedBy(actor: Actor, connection: Row | null): Promise<Fed[]> {
  const ids = Object.keys(connection?.cells ?? {}).map(Number).filter((id) => Number.isSafeInteger(id));
  if (!connection?.feed_id || !ids.length) return [];
  const [metrics, { data: asked, error: unasked }] = await Promise.all([
    // Names are kept sealed; getMetrics opens them.
    getMetrics(actor.workspaceId),
    db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", connection.feed_id).is("stands_in_for", null),
  ]);
  if (unasked) throw new Error("The connection's Metrics could not be read.");
  const fed = new Set((asked ?? []).map((t) => Number(t.metric_id)));
  return metrics.filter((m) => !m.archived_at && ids.includes(Number(m.id)) && fed.has(Number(m.id)))
    .map((m) => ({ id: Number(m.id), name: m.name, slug: m.slug, cells: connection.cells[String(m.id)] }))
    .sort((a, b) => a.id - b.id);
}

/** The Starter Kit asked for, or the newest installed one that names this spreadsheet. */
async function kitFor(actor: Actor, tool: SheetTool, install: number | null): Promise<InstalledForSetup | null> {
  if (install !== null) return installedForSetup(actor, install);
  const { data } = await db().from("pack_installs").select("id, manifest").eq("workspace_id", actor.workspaceId).order("installed_at", { ascending: false });
  const named = (data ?? []).find((i) => ((i.manifest as { feeds?: { template?: unknown }[] } | null)?.feeds ?? []).some((f) => f?.template === TEMPLATE[tool]));
  return named ? installedForSetup(actor, Number(named.id)) : null;
}

/** The kit's numbers a spreadsheet can fill, as page lines: those its manifest names for this spreadsheet, else all. */
async function kitNumbers(actor: Actor, tool: SheetTool, kit: InstalledForSetup): Promise<SheetNumber[]> {
  const fills = new Set(kit.feeds.filter((f) => f.template === TEMPLATE[tool]).flatMap((f) => f.fills));
  const places = placeMaps(kit.places, kit.workflows).metrics;
  const entries = [...kit.entries.values()].filter((e) => !isComputed(e) && (!fills.size || fills.has(e.pack_key)));
  if (!entries.length) return [];
  const wantedIds = new Set(entries.map((e) => Number(e.id)));
  const metrics = await changeable(actor, (await getMetrics(actor.workspaceId)).filter((m) => !m.archived_at && wantedIds.has(Number(m.from_catalog_id))));
  return entries.flatMap((e): SheetNumber[] => {
    const made = metrics.filter((m) => Number(m.from_catalog_id) === Number(e.id));
    // A number kept once for each salesperson, team or the like is made by the Starter Kit's own set-up, not here.
    if (!made.length) return places.get(e.pack_key)?.per !== undefined ? [] : [{ id: `k:${e.pack_key}`, name: e.name, sending: false, cells: {} }];
    return made.map((m) => ({ id: `m:${m.id}`, name: m.name, sending: false, cells: {} }));
  });
}

async function listed(actor: Actor, tool: SheetTool, install: number | null) {
  const [connection, kit] = await Promise.all([connectionOf(actor.workspaceId, tool), kitFor(actor, tool, install)]);
  const [fed, offered] = await Promise.all([fedBy(actor, connection), kit ? kitNumbers(actor, tool, kit) : []]);
  const sending: SheetNumber[] = (await changeable(actor, fed)).map((m) => ({ id: `m:${m.id}`, name: m.name, sending: true, cells: m.cells }));
  const have = new Set(sending.map((n) => n.id));
  return { connection, kit, fed, numbers: [...sending, ...offered.filter((n) => !have.has(n.id))] };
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

/** What the page shows for the Workspace the actor is in. Owners and Admins only. */
export async function sheetConnectState(actor: Actor, tool: SheetTool, install: number | null = null): Promise<SheetConnectState> {
  assertManagesFeeds(actor);
  const { connection, kit, fed, numbers } = await listed(actor, tool, install);
  let connected: SheetConnectState["connected"] = null;
  const mine = await changeable(actor, fed);
  if (connection?.feed_id && mine.length) {
    const { data: feed } = await db().from("feeds").select("last_call_outcome").eq("workspace_id", actor.workspaceId).eq("person_id", connection.feed_id).maybeSingle();
    const outcome = feed?.last_call_outcome;
    const arrived = outcome === "changed" || outcome === "unchanged";
    connected = { feedId: connection.feed_id, arrived, refused: outcome === "refused", values: arrived ? await newestOf(actor, mine) : [] };
  }
  return { kit: kit ? { install: kit.install.id, name: kit.install.name } : null, numbers, room: await roomNow(actor, SHEET_NUMBERS_MAX), connected };
}

async function assertMayChange(actor: Actor) {
  await assertNotMadeUp(actor, "connect a spreadsheet");
  refuseInDemo(actor);
  if (actor.key) throw new Forbidden("A key cannot set this up.");
  assertManagesFeeds(actor);
}

type Wanted = { id: string; name: string; period: string; cells: MetricCells };

/** What the browser sent, checked against the page's own lines before anything is made. */
function wanted(input: unknown, numbers: SheetNumber[]): Wanted[] {
  if (!Array.isArray(input) || !input.length) throw new Refused("Click at least one number.");
  if (input.length > SHEET_NUMBERS_MAX) throw new Refused(`At most ${SHEET_NUMBERS_MAX} numbers.`);
  const known = new Map(numbers.map((n) => [n.id, n]));
  const seen = new Set<string>();
  return input.map((raw): Wanted => {
    const item = (raw ?? {}) as { id?: unknown; name?: unknown; period?: unknown; cells?: unknown };
    const id = typeof item.id === "string" ? item.id : "";
    let name: string;
    let period = "";
    if (id === "new") {
      name = typeof item.name === "string" ? item.name.trim() : "";
      if (!name || name.length > 80) throw new Refused("Give each number of yours a name of at most 80 characters.");
      period = String(item.period);
      if (!(SHEET_PERIODS as readonly string[]).includes(period)) throw new Refused("Say how often the number comes.");
    } else {
      const line = known.get(id);
      if (!line || seen.has(id)) throw new Refused("The numbers on this page changed. Reload it.");
      seen.add(id);
      name = line.name;
    }
    let cells: MetricCells | null;
    try {
      cells = checkedMetricCells(name, item.cells);
    } catch (e) {
      throw new Refused((e as Error).message);
    }
    if (!cells) throw new Refused(`Click where “${name}” stands, or remove it.`);
    return { id, name, period, cells };
  });
}

/** Saves the ticked numbers and their places: makes the Metrics that are missing and the Feed that sends them. What was
 * saved before and is not ticked now is no longer sent. All of it is checked first, the Workspace Limit included. */
export async function saveSheetNumbers(actor: Actor, tool: SheetTool, install: number | null, input: unknown): Promise<void> {
  await assertMayChange(actor);
  const { connection, kit, fed, numbers } = await listed(actor, tool, install);
  const lines = wanted(input, numbers);
  try {
    // The total of cells the file may read, checked before anything is made.
    checkedCells(TEMPLATE[tool], Object.fromEntries(lines.map((l, i) => [i, l.cells])), lines.map((l, i) => ({ id: i, name: l.name, slug: String(i) })));
  } catch (e) {
    throw new Refused((e as Error).message);
  }
  const toMake = lines.filter((l) => !l.id.startsWith("m:")).length;
  if (toMake) {
    const room = await roomNow(actor, toMake);
    if (room && room.left !== null && toMake > room.left) throw new Refused(`There is room for ${room.left} more Metrics here. Remove some, or see the plans.`);
  }

  // What is unticked stops taking the Feed's values, so its key can no longer write it.
  const ticked = new Set(lines.map((l) => l.id));
  const dropped = fed.filter((m) => !ticked.has(`m:${m.id}`));
  if ((await changeable(actor, dropped)).length < dropped.length) throw new Refused(`This ${NAMES[tool]} also sends a number you may not change. Ask who set it up to change it.`);

  let feedId = connection?.feed_id ?? null;
  if (feedId) {
    // A Feed deleted since is replaced.
    const { data } = await db().from("feeds").select("person_id").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).is("deleted_at", null).maybeSingle();
    if (!data) feedId = null;
  }
  feedId ??= (await createFeed(actor, NAMES[tool], "state")).id;
  const cells: Record<string, MetricCells> = {};
  // Kept after each Metric, so a set-up that stops half-way does not make the same numbers twice.
  const keep = async () => {
    const { error } = await db().from("sheet_connections").upsert({ workspace_id: actor.workspaceId, tool, feed_id: feedId, cells }, { onConflict: "workspace_id,tool" });
    if (error) throw new Error("The connection could not be saved.");
  };
  const ids: number[] = [];
  const take = (id: number, place: MetricCells) => { ids.push(id); cells[String(id)] = place; };

  for (const m of dropped) await removeFeedFromMetric(actor, m.id, feedId);
  for (const l of lines) if (l.id.startsWith("m:")) take(Number(l.id.slice(2)), l.cells);
  const fromKit = lines.filter((l) => l.id.startsWith("k:"));
  if (fromKit.length) {
    const result = await setUpFromPack(actor, kit!.install.id, { metrics: fromKit.map((l) => l.id.slice(2)), feed: feedId, workflow: null });
    for (const l of fromKit) {
      const made = result.metrics.find((m) => m.key === l.id.slice(2));
      if (made) take(made.id, l.cells);
    }
    await keep();
  }
  for (const l of lines.filter((x) => x.id === "new")) {
    take((await createMetric(actor, { name: l.name, period: l.period, submissionRule: "overwrite" })).id, l.cells);
    await keep();
  }
  for (const id of ids) await addFeedToMetric(actor, id, feedId);
  await keep();
}

async function saved(actor: Actor, tool: SheetTool) {
  await assertMayChange(actor);
  const connection = await connectionOf(actor.workspaceId, tool);
  const fed = await fedBy(actor, connection);
  if (!connection?.feed_id || !fed.length) throw new Refused("Click your numbers first.");
  // A Feed Key writes every Metric of its Feed: none is handed to a person who may not change them all.
  if (!(await mayChangeAllFed(actor, connection.feed_id))) throw new Refused(`This ${NAMES[tool]} also sends a number you may not change. Ask who set it up.`);
  return { feedId: connection.feed_id, fed };
}

/** What the page offers as the download: the file (it holds the new Feed Key) and when that key ends. */
export type SheetWorkflow = { fileName: string; workflow: string; feedId: string; keyExpiresOn: string | null };

/** Saves the clicked numbers and gives their n8n workflow: the Automation Template with this Ziffr's address, the places, the workbook or
 * sheet behind the pasted link and a new Feed Key, which writes only this Feed's Metrics. The caller hands it to the
 * person once and keeps it nowhere. */
export async function connectSheet(actor: Actor, tool: SheetTool, install: number | null, numbers: unknown, link: unknown, siteUrl: string, n8nReaches: string = siteUrl, webhookBase: string = ""): Promise<SheetWorkflow> {
  await assertMayChange(actor);
  // The link is checked first, so a wrong one makes nothing.
  const location = sheetLocation(tool, link);
  await saveSheetNumbers(actor, tool, install, numbers);
  const { feedId, fed } = await saved(actor, tool);
  const made = await automationTemplateFor(actor, siteUrl, {
    template: TEMPLATE[tool],
    metrics: fed.map((m) => m.id),
    feed: { id: feedId },
    makeKey: true,
    sheet: { ...(tool === "google" ? { id: location } : {}), cells: Object.fromEntries(fed.map((m) => [String(m.id), m.cells])) },
  }, n8nReaches, webhookBase);
  return { fileName: SHEET_FILE_NAME[tool], workflow: beginnerFile(made.workflow, tool, location), feedId, keyExpiresOn: made.key?.expiresOn ?? null };
}
