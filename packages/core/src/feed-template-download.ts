// Getting an Automation Template for a Feed from Ziffr (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed, Feed
// Key, Metric): an Owner or Admin picks a template, a Feed (or names a new one) and the Metrics it should fill, and
// gets the n8n workflow (or Make blueprint) with this Ziffr's address already in it, a starter sheet naming the Metrics' slugs, and, if
// asked, a new Feed Key shown this once. Zapier has no file to import, so it gets filled-in copy blocks instead. Ziffr never runs the workflow or holds the other system's credentials.
// Security: only Owners and Admins, never through a key, never in the demo; the template is one of the list this
// repository ships (an id from the browser is matched against it, never used as a file name); every Metric must be one
// the person may change the Submitters of (addFeedToMetric checks, and refuses a Derived Metric); the Feed must be a
// live Feed of this Workspace; the address comes from the Installation, set in the file by changing the parsed
// workflow, never by editing its text. The Feed Key is never in the file: n8n keeps it in a credential. The audit
// event names the template and counts, never the file.
import sheetsFeed from "../../../docs/automations/google-sheets-feed.json";
import excelFeed from "../../../docs/automations/excel-feed.json";
import airtableFeed from "../../../docs/automations/airtable-feed.json";
import notionFeed from "../../../docs/automations/notion-feed.json";
import stripeFeed from "../../../docs/automations/stripe-feed.json";
import shopifyFeed from "../../../docs/automations/shopify-feed.json";
import hubspotFeed from "../../../docs/automations/hubspot-feed.json";
import bigqueryFeed from "../../../docs/automations/bigquery-feed.json";
import snowflakeFeed from "../../../docs/automations/snowflake-feed.json";
import anyFeed from "../../../docs/automations/any-feed.json";
import hubspotForecastFeed from "../../../docs/automations/hubspot-forecast-feed.json";
import salesforceForecastFeed from "../../../docs/automations/salesforce-forecast-feed.json";
import pipedriveForecastFeed from "../../../docs/automations/pipedrive-forecast-feed.json";
import attioForecastFeed from "../../../docs/automations/attio-forecast-feed.json";
import zohoForecastFeed from "../../../docs/automations/zoho-forecast-feed.json";
import index from "../../../docs/automations/feed-templates.json";
import { MAKE_TEMPLATES, makeFeedBlueprint, type MakeTemplateInfo } from "./make-blueprint";
import { audit } from "./audit-log";
import { Forbidden, type Actor } from "./actor";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey, liveFeed } from "./feeds";
import { editableMetric } from "./metrics";
import { downloadFileName, nextStepsFor } from "./template-steps-data";
import { feedCheckLink } from "./template-steps";
import type { TemplateSteps } from "./template-steps";
import { db } from "./db";
import { feedScheduleOf } from "./feed-schedule";
import { cleanTemplateWhere, missingTemplateWhere, TEMPLATE_ASKS, type TemplateAsk } from "./feed-template-where";
import { n8nScheduleRule, scheduleSentence, type FeedScheduleSetting } from "./feed-schedule-rules";

/** What the picker shows of a template. */
export type FeedTemplateInfo = { id: string; label: string; reads: string; needs: string; rows: boolean; /** What the template asks for besides the Metrics (the sheet and its tab, ...); empty when nothing. */ asks?: TemplateAsk[] };

type IndexEntry = { id: string; label: string; file: string; guide: string; reads: string; needs: string; rows?: boolean; usesFeedSchedule?: boolean };
// usesFeedSchedule: the template was built to run on whatever schedule its Feed has (spec 0130); false or absent means it runs on its own timing and its Schedule node is never touched.
type Node = {
  name: string; type?: string; typeVersion?: number; position?: [number, number];
  parameters: { assignments?: { assignments: { name: string; value: string }[] }; rule?: unknown; [key: string]: unknown };
  credentials?: Record<string, { id: string | null; name: string }>;
};
type Workflow = { name: string; nodes: Node[]; connections?: Record<string, unknown>; settings?: Record<string, unknown> };

/** The workflows this repository ships, by file; adding a template to the index needs a line here (a test says so). */
const WORKFLOWS: Record<string, Workflow> = {
  "google-sheets-feed.json": sheetsFeed as unknown as Workflow,
  "excel-feed.json": excelFeed as unknown as Workflow,
  "airtable-feed.json": airtableFeed as unknown as Workflow,
  "notion-feed.json": notionFeed as unknown as Workflow,
  "stripe-feed.json": stripeFeed as unknown as Workflow,
  "shopify-feed.json": shopifyFeed as unknown as Workflow,
  "hubspot-feed.json": hubspotFeed as unknown as Workflow,
  "bigquery-feed.json": bigqueryFeed as unknown as Workflow,
  "snowflake-feed.json": snowflakeFeed as unknown as Workflow,
  "hubspot-forecast-feed.json": hubspotForecastFeed as unknown as Workflow,
  "salesforce-forecast-feed.json": salesforceForecastFeed as unknown as Workflow,
  "pipedrive-forecast-feed.json": pipedriveForecastFeed as unknown as Workflow,
  "zoho-forecast-feed.json": zohoForecastFeed as unknown as Workflow,
  "any-feed.json": anyFeed as unknown as Workflow,
  "attio-forecast-feed.json": attioForecastFeed as unknown as Workflow,
};
const TEMPLATES = (index as { templates: IndexEntry[] }).templates;

/** The credential name the shipped templates give the Feed Key; a node holding it talks to Ziffr (the others hold another system's login). */
const SHIPPED_CREDENTIAL = "Ziffr Feed Key";

/** The Feed's name for a credential slot: letters, digits, spaces and a few signs only, at most 60 characters. A name made
 * of nothing else leaves the plain "Ziffr Feed Key". Never holds a key: it is made from the Feed's name alone. */
export function feedCredentialName(feedName: string): string {
  const clean = String(feedName).normalize("NFC").replace(/[^\p{L}\p{N} ._()&,-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
  return clean ? `${SHIPPED_CREDENTIAL}: ${clean}` : SHIPPED_CREDENTIAL;
}

/** The "Start here" note in the file: the three things left to do, in plain words, with no key and no address of a person. */
export function startHereText(credential: string): string {
  return [
    "## Start here",
    "Ziffr has already filled in its address, the Feed and the way it asks which Metrics to fill. Three things are left:",
    `1. Open the credential **${credential}** on the nodes that say Ziffr. Choose Create new credential, give it the name Authorization and, as value, the word Bearer, a space and your Feed Key.`,
    "2. Connect the other system: open its nodes and choose or create its login.",
    "3. Press Execute workflow, then switch the workflow on. In Ziffr, open the Feed to see that its last call shows changed.",
    "Your Feed Key is never in this file. A Metric added to the Feed later needs no new download.",
  ].join("\n");
}

/** The most Metrics one download names. */
export const DOWNLOAD_METRICS_MAX = 50;

/** The templates a person may pick, from the list this repository ships. */
export function feedTemplates(): FeedTemplateInfo[] {
  return TEMPLATES.map((t) => ({ id: t.id, label: t.label, reads: t.reads, needs: t.needs, rows: t.rows === true, asks: TEMPLATE_ASKS[t.id] ?? [] }));
}

/** The Make templates a person may pick (one file per template, built by `makeFeedBlueprint`). */
export function makeTemplates(): MakeTemplateInfo[] { return MAKE_TEMPLATES; }

/** The tools a file can be made for; a closed set, checked on the server. */
export const TEMPLATE_TOOLS = ["n8n", "make"] as const;
/** One of the tools a file can be made for. */
export type TemplateTool = (typeof TEMPLATE_TOOLS)[number];

/** The steps a Make scenario carries as a note (it has no credential slot of the kind n8n has). */
function makeStartHere(feedName: string): string[] {
  return [
    `Start here (Feed: ${String(feedName).slice(0, 80)}). Three things are left:`,
    "1. In the Authorization header, replace REPLACE-WITH-YOUR-FEED-KEY with your Feed Key (after the word Bearer).",
    "2. Put the number from the module before this one where the body says REPLACE-WITH-NUMBER.",
    "3. Run once, then switch the scenario on. In Ziffr, open the Feed to see that its last call shows changed.",
  ];
}

/** What a person asks for. `feed` is one of the Workspace's Feeds by id, or the name of a new one. */
export type TemplateDownloadInput = {
  template: string;
  /** The tool the file is for; n8n when left out. Anything else is refused. */
  tool?: TemplateTool;
  /** The Metrics to fill, by id; each must be one whose Submitters the person may change. */
  metrics: number[];
  feed: { id: string } | { name: string };
  /** Make a new Feed Key and give it back, shown this once, beside the file (never in it). */
  makeKey: boolean;
  /** Where the template reads from (the sheet link and tab name, ...), by the field names the template asks for (`TEMPLATE_ASKS`); left out keeps what the Feed already has. n8n only. */
  where?: Record<string, string> | null;
};

/** What was made. `key` is the secret, shown once, or null. */
export type TemplateDownload = {
  fileName: string;
  /** The file's text: the workflow as n8n imports it, or the blueprint as Make imports it. */
  workflow: string;
  /** For a template that reads rows of a sheet: the starter sheet (a header and one row per Metric), else null. */
  startSheet: string | null;
  feed: { id: string; name: string };
  /** What the template asks for that the Feed does not have yet (labels), so the file still holds a REPLACE-WITH for each; empty when all is filled in. */
  whereMissing: string[];
  key: { secret: string; expiresOn: string } | null;
  metrics: { slug: string; name: string }[];
  /** What to do next with this file, in order, with this Feed's and these Metrics' own values in it, and what to watch on the first run. Holds no key. */
  next: TemplateSteps;
  /** For an n8n file: the name of the empty credential slot the person fills once (never the key); null for Make. */
  credential: string | null;
  /** The Feed's schedule in words and its time zone, for the note beside the file; null for a template that runs on its own timing (only a template marked usesFeedSchedule follows the Feed). */
  scheduleNote: string | null;
};

/** The schedule as a sentence a person can read beside a file, with its time zone. */
const noteOf = (s: FeedScheduleSetting) => `${scheduleSentence(s.schedule)}, ${s.timeZone}`;

/** Sets the Feed's schedule in the workflow's own Schedule node, on the parsed object: its rule, its name (the name
 * says when it runs) and the connection that starts from it, and the workflow's time zone. A second Schedule node that
 * only keeps something alive (Airtable's webhook refresh) is left as it is. */
function setSchedule(file: Workflow, s: FeedScheduleSetting) {
  const node = file.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger" && !/alive/i.test(n.name));
  if (!node) return;
  const old = node.name;
  node.parameters.rule = n8nScheduleRule(s.schedule);
  node.name = scheduleSentence(s.schedule);
  if (file.connections && old !== node.name && old in file.connections && !(node.name in file.connections)) {
    file.connections[node.name] = file.connections[old];
    delete file.connections[old];
  }
  file.settings = { ...(file.settings ?? {}), timezone: s.timeZone };
  // The "Read me" note says when the flow runs as shipped; it says it as the Feed has it after this.
  const readMe = file.nodes.find((n) => n.name === "Read me");
  if (readMe && typeof readMe.parameters.content === "string") readMe.parameters.content = readMe.parameters.content.replace("it runs every day at 9 (UTC).", `it runs ${scheduleSentence(s.schedule).toLowerCase()}, ${s.timeZone}.`);
}

/** Whether `address` is an address a workflow may send to: http or https, no spaces, quotes or end slash. */
const ADDRESS = /^https?:\/\/[^\s"'\\<>]+[^\s"'\\<>/]$/;
/** The longest slug the templates and feed-kit take; a Metric with a longer one cannot be named in a flow. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
/** A Feed Key travels in a header: over plain http only to this computer, never to a name on a network. */
const plainHttpIsLocal = (address: string) => !address.startsWith("http://") || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(address);

/** The steps of a template with this download's own values in them; a template without steps is a mistake a test catches. */
export function stepsFor(tool: "n8n" | "make" | "zapier", templateId: string, siteUrl: string, feedName: string, metrics: { slug: string }[], file: string, feedId: string): TemplateSteps {
  const next = nextStepsFor(tool, templateId, { address: siteUrl, feed: feedName, slugs: metrics.map((m) => m.slug), file, credential: feedCredentialName(feedName), checkLink: feedCheckLink(siteUrl, feedId) });
  if (!next) throw new Error("This template has no steps.");
  return next;
}

/** What both ways of filling Metrics ask for: the Metrics, one Feed and whether to make a key. */
type FeedChoice = Omit<TemplateDownloadInput, "template">;

/** Checks the address and the Metrics, then does what both ways need: the Feed (made if named), its place among the
 * Metrics' Submitters and, if asked, a new key. `label` names a new Feed left unnamed, `keyName` the new key. */
/** Checks the address a file or an email would carry: one this Installation may send to. */
export function assertSiteAddress(siteUrl: string): void {
  if (!ADDRESS.test(siteUrl) || !plainHttpIsLocal(siteUrl)) throw new Error("This Ziffr cannot make this; its address is not set, or is not https (set ZIFFR_SITE_URL).");
}

/** The Metrics a person names (by id), each one whose Submitters they may change, not Derived, with a slug the templates take: all checked before anything is made. */
export async function checkedMetrics(actor: Actor, ids: unknown): Promise<{ id: number; slug: string; name: string }[]> {
  const asked = Array.isArray(ids) ? ids.map(Number) : [];
  if (!asked.length || asked.length > DOWNLOAD_METRICS_MAX || asked.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(asked).size !== asked.length) {
    throw new Error(`Pick 1 to ${DOWNLOAD_METRICS_MAX} Metrics.`);
  }
  // The Metrics first: one the person may not change, or a Derived one, stops everything before a Feed is made.
  const metrics: { id: number; slug: string; name: string }[] = [];
  for (const id of asked) {
    const m = await editableMetric(actor, id, "who submits");
    if (m.formula) throw new Error(`\u201c${m.name}\u201d is computed from other Metrics; it takes no values.`);
    // Checked again here, since a slug goes into a flow's settings and a starter sheet: one the templates would refuse stops everything.
    if (!SLUG.test(String(m.slug))) throw new Error(`\u201c${m.name}\u201d has an address too long or odd for the templates; rename it first.`);
    metrics.push({ id, slug: String(m.slug), name: String(m.name) });
  }
  return metrics;
}

async function feedFor(actor: Actor, siteUrl: string, input: FeedChoice, label: string, keyName: string, templateId: string | null) {
  assertSiteAddress(siteUrl);
  const feedInput = input.feed as { id?: unknown; name?: unknown } | null;
  if (!feedInput || (typeof feedInput.id !== "string" && typeof feedInput.name !== "string")) throw new Error("Pick a Feed, or name a new one.");
  const metrics = await checkedMetrics(actor, input.metrics);
  let feed: { id: string; name: string };
  if (typeof feedInput.id === "string") {
    const f = await liveFeed(actor.workspaceId, feedInput.id).catch(() => { throw new Forbidden("Pick one of this Workspace's Feeds."); });
    feed = { id: f.person_id, name: f.name };
  } else {
    const name = String(feedInput.name).trim().slice(0, 120);
    const made = await createFeed(actor, name || label);
    feed = { id: made.id, name: (await liveFeed(actor.workspaceId, made.id)).name };
  }
  for (const m of metrics) await addFeedToMetric(actor, m.id, feed.id);

  let key: TemplateDownload["key"] = null;
  if (input.makeKey === true) {
    // A key ends within a year, the rule for every Feed Key: 364 days leaves no room for a clock that is a day out.
    const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
    key = { secret: (await createFeedKey(actor, feed.id, { name: keyName, expiresOn })).secret, expiresOn };
  }

  await rememberExpectedMetrics(actor, feed.id, metrics.map((m) => m.id), templateId);
  return { metrics, feed, key };
}

/** Saves what a person just gave for where a template reads from, next to what the Feed already holds for that template, and returns the lot.
 * Kept with the Feed (Owners and Admins made the download; the text was cut to its shape by `cleanTemplateWhere`), never in an audit event. */
async function rememberWhere(actor: Actor, feedId: string, templateId: string, asked: Record<string, string>): Promise<Record<string, string>> {
  const { data } = await db().from("feeds").select("template_settings").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).maybeSingle();
  const all = (data?.template_settings && typeof data.template_settings === "object" ? data.template_settings : {}) as Record<string, Record<string, string>>;
  // Stored text is read through the same rules, so a row written by anything else cannot put an odd value into a file.
  let have: Record<string, string> = {};
  try { have = cleanTemplateWhere(templateId, all[templateId]); } catch { have = {}; }
  const merged = { ...have, ...asked };
  if (Object.keys(asked).length) {
    const { error } = await db().from("feeds").update({ template_settings: { ...all, [templateId]: merged } }).eq("workspace_id", actor.workspaceId).eq("person_id", feedId);
    if (error) throw new Error("Where the numbers are could not be saved.");
  }
  return merged;
}

/** What a Feed holds for where a template reads from, read through the same rules; empty when nothing. Used by "Check my setup". */
export async function templateWhereOf(actor: Actor, feedId: string, templateId: string): Promise<Record<string, string>> {
  const { data } = await db().from("feeds").select("template_settings").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).maybeSingle();
  try { return cleanTemplateWhere(templateId, (data?.template_settings as Record<string, unknown> | null)?.[templateId]); } catch { return {}; }
}

/** Whether a shipped template follows its Feed's schedule (false for one that runs on its own timing, and for an id that is not one). */
export function templateUsesFeedSchedule(templateId: string): boolean {
  return TEMPLATES.find((t) => t.id === templateId)?.usesFeedSchedule === true;
}

/** Keeps, on the server only, the Metrics this Feed was meant to fill when its latest download was made (spec 0130: what
 * "Check my setup" compares against). Not in the file. The Metrics were checked as the person's to change just before. */
async function rememberExpectedMetrics(actor: Actor, feedId: string, metricIds: number[], templateId: string | null) {
  await db().from("feed_expected_metrics").delete().eq("workspace_id", actor.workspaceId).eq("feed_id", feedId).throwOnError();
  await db().from("feed_expected_metrics").insert(metricIds.map((metric_id) => ({ workspace_id: actor.workspaceId, feed_id: feedId, metric_id, template_id: templateId }))).throwOnError();
}

/** The names of the figures a shipped n8n template reads, in small letters (a figure is written in small letters only): the table
 * `const FIGURES = ...` in its Code node, the one place they are written (an object of figures, or a list of names); empty for a
 * template that reads none, or for an id that is not one. Used by "Check my setup". */
export function templateFigureNames(templateId: string): string[] {
  const entry = TEMPLATES.find((t) => t.id === templateId);
  const file = entry ? WORKFLOWS[entry.file] : undefined;
  if (!file) return [];
  // A template whose figures are listed in more than one node (Attio's Period node checks twelve, its Figures node knows all of them) gives every name.
  const names = new Set<string>();
  for (const n of file.nodes) {
    const code = n.parameters.jsCode;
    if (typeof code !== "string") continue;
    const obj = /\nconst FIGURES = (\{[\s\S]*?\});\n/.exec(code);
    if (obj) { try { return Object.keys(JSON.parse(obj[1]) as Record<string, unknown>).map((k) => k.toLowerCase()); } catch { return []; } }
    const list = /\nconst FIGURES = \[([\s\S]*?)\];\n/.exec(code);
    if (list) for (const x of list[1].replace(/\/\/[^\n]*/g, "").matchAll(/'([A-Za-z0-9_.-]{1,80})'/g)) names.add(x[1].toLowerCase());
  }
  return [...names];
}

/** Makes the download (Owners and Admins). Everything is checked before anything is made; the Feed, its place among
 * the Metrics' Submitters and its key are made through the core's own operations, audited as any. */
export async function automationTemplateFor(actor: Actor, siteUrl: string, input: TemplateDownloadInput): Promise<TemplateDownload> {
  assertManagesFeeds(actor);
  const tool = input?.tool ?? "n8n";
  if (!(TEMPLATE_TOOLS as readonly string[]).includes(tool)) throw new Error("Pick n8n or Make.");
  if (tool === "make") {
    const t = typeof input?.template === "string" ? MAKE_TEMPLATES.find((x) => x.id === input.template) : undefined;
    if (!t) throw new Error("Pick one of the templates offered.");
    const { metrics, feed, key } = await feedFor(actor, siteUrl, input, t.label, `Make: ${t.label}`, null);
    // The address is checked by feedFor; the slugs by the slug rule; the key is never part of the file.
    const blueprint = makeFeedBlueprint({ siteUrl, metricSlugs: metrics.map((m) => m.slug), steps: makeStartHere(feed.name) });
    await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: feed.id, name: feed.name }, details: { template: t.id, tool, metrics: metrics.length, key: key !== null } });
    const fileName = downloadFileName("make", t.id);
    return { fileName, workflow: JSON.stringify(blueprint, null, 2) + "\n", startSheet: null, feed, key, metrics: metrics.map(({ slug, name }) => ({ slug, name })), next: stepsFor("make", t.id, siteUrl, feed.name, metrics, fileName, feed.id), scheduleNote: null, credential: null, whereMissing: [] };
  }
  const template = typeof input?.template === "string" ? TEMPLATES.find((t) => t.id === input.template) : undefined;
  if (!template) throw new Error("Pick one of the templates offered.");
  const workflow = WORKFLOWS[template.file];
  if (!workflow) throw new Error("This Ziffr cannot make the file.");
  // What the person typed for where the numbers are is checked before anything is made; a Feed that has them already keeps them.
  const asked = cleanTemplateWhere(template.id, input?.where);
  const { metrics, feed, key } = await feedFor(actor, siteUrl, input, template.label, `n8n: ${template.label}`, template.id);
  const where = await rememberWhere(actor, feed.id, template.id, asked);

  // The file: the template as shipped, with this Ziffr's address in its Settings node. Nothing else is changed, and
  // nothing the browser sent is written into it.
  const file = JSON.parse(JSON.stringify(workflow)) as Workflow;
  const url = file.nodes.find((n) => n.name === "Settings")?.parameters.assignments?.assignments.find((a) => a.name === "ziffrUrl");
  if (!url) throw new Error("The template has no place for the address.");
  url.value = siteUrl;
  // The credential slot: a named, empty one on each node that talks to Ziffr (id null: n8n asks the person to create it).
  // The Metric list is not in the file: the flow asks Ziffr which Metrics the Feed fills.
  const credential = feedCredentialName(feed.name);
  for (const n of file.nodes) {
    if (n.credentials?.httpHeaderAuth?.name === SHIPPED_CREDENTIAL && JSON.stringify(n.parameters).includes("ziffrUrl")) n.credentials.httpHeaderAuth = { id: null, name: credential };
  }
  const xs = file.nodes.map((n) => n.position?.[0] ?? 0), ys = file.nodes.map((n) => n.position?.[1] ?? 0);
  file.nodes.push({
    name: "Start here", type: "n8n-nodes-base.stickyNote", typeVersion: 1,
    position: [Math.min(...xs) - 620, Math.min(...ys)],
    parameters: { content: startHereText(credential), height: 320, width: 560, color: 4 },
  });

  // Where the numbers are, into the Settings node: only the lines this template asks for, with the text cut to its shape above.
  const settingsNode = file.nodes.find((n) => n.name === "Settings");
  for (const a of TEMPLATE_ASKS[template.id] ?? []) {
    const line = settingsNode?.parameters.assignments?.assignments.find((x) => x.name === a.setting);
    if (line && where[a.field]) line.value = where[a.field];
  }

  // Only a template that opted in follows the Feed's schedule; the others keep the timing they were made for.
  const schedule = template.usesFeedSchedule === true ? await feedScheduleOf(actor, feed.id) : null;
  if (schedule) setSchedule(file, schedule);

  const startSheet = template.rows === true ? ["metric,value,period", ...metrics.map((m) => `${m.slug},,`)].join("\n") + "\n" : null;
  await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: feed.id, name: feed.name }, details: { template: template.id, tool, metrics: metrics.length, key: key !== null } });
  const fileName = downloadFileName("n8n", template.id);
  return { fileName, workflow: JSON.stringify(file, null, 2) + "\n", startSheet, feed, key, metrics: metrics.map(({ slug, name }) => ({ slug, name })), next: stepsFor("n8n", template.id, siteUrl, feed.name, metrics, fileName, feed.id), scheduleNote: schedule && noteOf(schedule), credential, whereMissing: missingTemplateWhere(template.id, where) };
}

/** The text to paste into a **Webhooks by Zapier**, **Custom Request** step (docs/guides/zapier.md). */
export type ZapierBlocks = {
  url: string;
  headers: { name: string; value: string }[];
  /** Not valid JSON until each `[number for …]` is replaced, so a paste left as it is records nothing. */
  data: string;
  feed: { id: string; name: string };
  key: { expiresOn: string } | null;
  metrics: { slug: string; name: string }[];
  /** What to do next, in order, with this Feed's and these Metrics' own values in it. Holds no key. */
  next: TemplateSteps;
  /** How often the Feed's Zap should run, in words with the time zone: Zapier's own schedule is set in Zapier. */
  scheduleNote: string;
};

/** Zapier has no file to import, so the same choices as a download give filled-in copy blocks (Owners and Admins). A new
 * Feed Key, if asked for, is in the Authorization block and nowhere else: it is shown this once. */
export async function zapierBlocksFor(actor: Actor, siteUrl: string, input: FeedChoice): Promise<ZapierBlocks> {
  assertManagesFeeds(actor);
  const { metrics, feed, key } = await feedFor(actor, siteUrl, input, "Zapier", "Zapier", null);
  const entries = metrics.map((m) => `  { "metric": "${m.slug}", "value": [number for ${m.slug}] }`);
  await audit(actor, { kind: "feed.zapier_blocks_made", object: { type: "feed", id: feed.id, name: feed.name }, details: { metrics: metrics.length, key: key !== null } });
  return {
    url: `${siteUrl}/api/v1/feed/observations`,
    headers: [
      { name: "Authorization", value: `Bearer ${key?.secret ?? "zk_your_feed_key"}` },
      { name: "Content-Type", value: "application/json" },
      { name: "Idempotency-Key", value: `zapier-${metrics[0].slug}-[record ID]` },
    ],
    data: `{ "items": [\n${entries.join(",\n")}\n] }`,
    feed, key: key && { expiresOn: key.expiresOn }, metrics: metrics.map(({ slug, name }) => ({ slug, name })),
    scheduleNote: noteOf(await feedScheduleOf(actor, feed.id)),
    next: stepsFor("zapier", "custom-request", siteUrl, feed.name, metrics, "", feed.id),
  };
}
