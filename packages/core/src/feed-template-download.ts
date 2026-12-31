// Getting an Automation Template for a Feed from Ziffr (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed, Feed
// Key, Metric): an Owner or Admin picks a template, a Feed (or names a new one) and the Metrics it should fill, and
// gets the n8n workflow (or Make blueprint) with this Ziffr's address, the Metrics' slugs and the sheet's place already in it, a starter
// sheet naming the Metrics' slugs, and, if asked, a new Feed Key: shown this once and written into the file. Zapier has no file to import, so it gets filled-in copy blocks instead. Ziffr never runs the workflow or holds the other system's credentials.
// Security: only Owners and Admins, never through a key, never in the demo; the template is one of the list this
// repository ships (an id from the browser is matched against it, never used as a file name); every Metric must be one
// the person may change the Submitters of (addFeedToMetric checks, and refuses a Derived Metric); the Feed must be a
// live Feed of this Workspace; the address comes from the Installation, set in the file by changing the parsed
// workflow, never by editing its text. What the browser types (sheet id, tab name, figure) is checked against a strict
// shape or a closed set (feed-template-slots.ts) before anything is made. The Feed Key is in the file only when this
// download made a new one (owner decision 2026-12-27): as the Authorization header of the nodes that call Ziffr, so
// whoever holds the file can send values for that Feed's Metrics until the key is revoked. An existing key cannot be
// read back. The key is never in the audit log, the steps, the email or an address. The audit event names the template
// and counts, never the file.
import { feedAskPath, feedSigningSecret, keepFeedAskAddress } from "./feed-run";
import { flowName, flowTags } from "@ziffr/pack/flow-name";
import { workspaceName } from "./workspace-settings";
import { randomBytes } from "node:crypto";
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
import servicenowFeed from "../../../docs/automations/servicenow-feed.json";
import netsuiteFeed from "../../../docs/automations/netsuite-feed.json";
import zuoraFeed from "../../../docs/automations/zuora-feed.json";
import zendeskFeed from "../../../docs/automations/zendesk-feed.json";
import googleFormsFeed from "../../../docs/automations/google-forms-feed.json";
import index from "../../../docs/automations/feed-templates.json";
import { fillFlowStart, flowStartText } from "./flow-start";
import { joinedWords } from "./pack-join-words";
import { MAKE_TEMPLATES, makeFeedBlueprint, type MakeTemplateInfo } from "./make-blueprint";
import { audit } from "./audit-log";
import { Forbidden, type Actor } from "./actor";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey, liveFeed, webhookAddress } from "./feeds";
import { editableMetric } from "./metrics";
import { downloadFileName, nextStepsFor } from "./template-steps-data";
import { feedCheckLink } from "./template-steps";
import type { TemplateSteps } from "./template-steps";
import { checkedCells, checkedSheet, figuresOf, missingSheet, sheetFieldsOf, templatePeriod, type MetricCells, type TemplateFigure, type TemplateSheet } from "./feed-template-slots";
import type { Period } from "./types";
import { db } from "./db";
import { feedScheduleOf } from "./feed-schedule";
import { n8nScheduleRule, scheduleSentence, type FeedScheduleSetting } from "./feed-schedule-rules";
import { unsetLogin } from "./kit-connect-fill";

/** What the picker shows of a template. */
export type FeedTemplateInfo = {
  id: string; label: string; reads: string; needs: string; rows: boolean;
  /** The group the picker lists it under. */
  group: string;
  /** The one period it can fill, or null for any. */
  period: Period | null;
  /** The figures it asks to be matched with Metrics; empty when the rows or the Feed say which. */
  figures: TemplateFigure[];
  /** Whether the sheet's id and tab name can be typed at download. */
  sheet: boolean;
  /** The other system's own login, still to be added in n8n, or null. */
  login: string | null;
};

type IndexEntry = { group: string; id: string; label: string; file: string; guide: string; reads: string; needs: string; rows?: boolean; usesFeedSchedule?: boolean };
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
  "servicenow-feed.json": servicenowFeed as unknown as Workflow,
  "netsuite-feed.json": netsuiteFeed as unknown as Workflow,
  "zuora-feed.json": zuoraFeed as unknown as Workflow,
  "zendesk-feed.json": zendeskFeed as unknown as Workflow,
  "google-forms-feed.json": googleFormsFeed as unknown as Workflow,
  "any-feed.json": anyFeed as unknown as Workflow,
  "attio-forecast-feed.json": attioForecastFeed as unknown as Workflow,
};
const TEMPLATES = (index as { templates: IndexEntry[] }).templates;

/** The credential name the shipped templates give the Feed Key; a node holding it talks to Ziffr (the others hold another system's login). */
const SHIPPED_CREDENTIAL = "Ziffr Feed Key";
/** The credential a source system proves itself with when it calls a change webhook: made in n8n by the person, never in the file. */
const CHANGE_CREDENTIAL = "Ziffr change call";

/** The Feed's name for a credential slot: letters, digits, spaces and a few signs only, at most 60 characters. A name made
 * of nothing else leaves the plain "Ziffr Feed Key". Never holds a key: it is made from the Feed's name alone. */
export function feedCredentialName(feedName: string): string {
  const clean = String(feedName).normalize("NFC").replace(/[^\p{L}\p{N} ._()&,-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
  return clean ? `${SHIPPED_CREDENTIAL}: ${clean}` : SHIPPED_CREDENTIAL;
}

/** The "Start here" note in the file: the three things left to do, in plain words, with no key and no address of a person. */
export function startHereText(credential: string, keyInFile = false, of: { step?: string; ownRows?: boolean; changeCall?: boolean } = {}): string {
  // The Any system file has no other system's login to choose: it has an empty step to replace, named as n8n shows it.
  const source = of.ownRows
    ? "Replace the empty step **Put your system here** with your own steps. They end in plain rows: metric, value and, if you like, period."
    : "Connect the other system: open its nodes and choose or create its login.";
  const run = "Press Execute workflow, then switch the workflow on. In Ziffr, open the Feed to see that its last call shows changed.";
  const list = (items: string[]) => items.map((item, i) => `${i + 1}. ${item}`);
  // The second login of the file belongs to the change trigger, which is shipped switched off: no step of the list.
  const later = of.changeCall ? [`Only if you switch on **Something changed**: it needs a second login, **${CHANGE_CREDENTIAL}**, that you make yourself. The note How it updates says what goes in it. On the schedule alone, leave it.`] : [];
  if (keyInFile) {
    return [
      "## Start here",
      "Ziffr has already filled in its address, the Feed, your new Feed Key and the way it asks which Metrics to fill. Two things are left:",
      ...list([source, run]),
      ...later,
      "This file holds your Feed Key: do not share it. Whoever has it can send values for this Feed's Metrics until you revoke the key in Ziffr.",
    ].join("\n");
  }
  const login = `Open the step ${of.step ? `**${of.step}**` : "that says Ziffr"} and press **Connect to Header Auth** (if it shows Select Credential, open that and choose Create new credential). Call the login **${credential}**, put Authorization in Name and, in Value, the word Bearer, a space and your Feed Key. n8n puts it on the other Ziffr steps too.`;
  return [
    "## Start here",
    "Ziffr has already filled in its address, the Feed and the way it asks which Metrics to fill. Three things are left:",
    ...list([login, source, run]),
    ...later,
    "Your Feed Key is never in this file. A Metric added to the Feed later needs no new download.",
  ].join("\n");
}

/** The most Metrics one download names. */
export const DOWNLOAD_METRICS_MAX = 200;

/** The templates a person may pick, from the list this repository ships. */
export function feedTemplates(): FeedTemplateInfo[] {
  return TEMPLATES.map((t) => {
    const nodes = WORKFLOWS[t.file]?.nodes ?? [];
    const settings = nodes.find((n) => n.name === "Settings")?.parameters.assignments?.assignments.map((a) => a.name) ?? [];
    const logins = new Set(nodes.flatMap((n) => Object.values(n.credentials ?? {}).map((c) => c.name)).filter((name) => name !== SHIPPED_CREDENTIAL && name !== CHANGE_CREDENTIAL));
    return { id: t.id, label: t.label, group: t.group, reads: t.reads, needs: t.needs, rows: t.rows === true, period: templatePeriod(t.id), figures: figuresOf(t.id, settings), sheet: sheetFieldsOf(t.id) !== null, login: [...logins].join(", ") || null };
  });
}

/** The Make templates a person may pick (one file per template, built by `makeFeedBlueprint`). */
export function makeTemplates(): MakeTemplateInfo[] { return MAKE_TEMPLATES; }

/** The tools a file can be made for; a closed set, checked on the server. */
export const TEMPLATE_TOOLS = ["n8n", "make"] as const;
/** One of the tools a file can be made for. */
export type TemplateTool = (typeof TEMPLATE_TOOLS)[number];

/** The steps a Make scenario carries as a note (it has no credential slot of the kind n8n has). */
function makeStartHere(feedName: string, keyInFile: boolean): string[] {
  if (keyInFile) {
    return [
      `Start here (Feed: ${String(feedName).slice(0, 80)}). Two things are left:`,
      "1. Put the number from the module before this one where the body says REPLACE-WITH-NUMBER.",
      "2. Run once, then switch the scenario on. This file holds your Feed Key: do not share it.",
    ];
  }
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
  /** Make a new Feed Key, written into the file and also shown this once. */
  makeKey: boolean;
  /** For a template that asks about figures: each Metric id and the Settings field it fills. Left out, the Settings stay as shipped. */
  figures?: Record<string, string>;
  /** For a template that reads a sheet: its id (or Google link), its tab and for Excel the table, when the person typed them; a line left empty keeps what the Feed already holds. n8n only. */
  /** `cells`, by Metric id: single cells or ranges to read instead of a table (checked by `checkedCells`). Written into the file, kept nowhere else. */
  sheet?: TemplateSheet & { cells?: Record<number, MetricCells> };
};

/** What was made. `key` is the secret, shown once, or null. */
export type TemplateDownload = {
  fileName: string;
  /** The file's text: the workflow as n8n imports it, or the blueprint as Make imports it. Holds the new Feed Key when `key` is set. */
  workflow: string;
  /** For a template that reads rows of a sheet: the starter sheet (a header and one row per Metric), else null. */
  startSheet: string | null;
  feed: { id: string; name: string };
  key: { id: number; secret: string; expiresOn: string } | null;
  /** The Workflows the connected Metrics joined. */
  joined: string[];
  /** What a sheet template still has no answer for (labels), so the file holds a REPLACE-WITH for each; empty when all is filled in. */
  whereMissing: string[];
  metrics: { slug: string; name: string }[];
  /** What to do next with this file, in order, with this Feed's and these Metrics' own values in it, and what to watch on the first run. Holds no key. */
  next: TemplateSteps;
  /** For an n8n file without a key: the name of the empty credential slot the person fills once; else null. */
  credential: string | null;
  /** The Feed's schedule in words and its time zone, for the note beside the file; null for a template that runs on its own timing (only a template marked usesFeedSchedule follows the Feed). */
  scheduleNote: string | null;
  /** The address a source system calls when something changed, when Ziffr knows n8n's public one and the file has such a trigger; else null. */
  changeAddress: string | null;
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
  // The notes say when the flow runs as shipped and name the node; they say both as the Feed has it after this.
  for (const note of file.nodes) if (note.type === "n8n-nodes-base.stickyNote" && note.name !== "Start here" && typeof note.parameters.content === "string") note.parameters.content = note.parameters.content.replaceAll(old, node.name);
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
export function stepsFor(tool: "n8n" | "make" | "zapier", templateId: string, siteUrl: string, feedName: string, metrics: { slug: string }[], file: string, feedId: string, keyInFile = false): TemplateSteps {
  const next = nextStepsFor(tool, templateId, { address: siteUrl, feed: feedName, slugs: metrics.map((m) => m.slug), file, credential: feedCredentialName(feedName), checkLink: feedCheckLink(siteUrl, feedId), keyInFile });
  if (!next) throw new Error("This template has no steps.");
  return next;
}

/** What both ways of filling Metrics ask for: the Metrics, one Feed and whether to make a key. */
type FeedChoice = Omit<TemplateDownloadInput, "template" | "figures" | "sheet">;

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

/** Both ways and "Connect n8n" for a kit flow use this: the Feed, its Metrics and, when asked, a new key. */
export async function feedFor(actor: Actor, siteUrl: string, input: FeedChoice, label: string, keyName: string, templateId: string | null, checked?: { id: number; slug: string; name: string }[], sheetTool?: "google" | "excel") {
  assertSiteAddress(siteUrl);
  const feedInput = input.feed as { id?: unknown; name?: unknown } | null;
  if (!feedInput || (typeof feedInput.id !== "string" && typeof feedInput.name !== "string")) throw new Error("Pick a Feed, or name a new one.");
  const metrics = checked ?? (await checkedMetrics(actor, input.metrics));
  let feed: { id: string; name: string };
  if (typeof feedInput.id === "string") {
    const f = await liveFeed(actor.workspaceId, feedInput.id).catch(() => { throw new Forbidden("Pick one of this Workspace's Feeds."); });
    feed = { id: f.person_id, name: f.name };
  } else {
    const name = String(feedInput.name).trim().slice(0, 120);
    const made = await createFeed(actor, name || label, "state");
    feed = { id: made.id, name: (await liveFeed(actor.workspaceId, made.id)).name };
  }
  const joinedFlows = new Set<string>();
  for (const m of metrics) {
    const flow = await addFeedToMetric(actor, m.id, feed.id);
    if (flow) joinedFlows.add(flow);
  }
  const joined = [...joinedFlows];

  let key: TemplateDownload["key"] = null;
  if (input.makeKey === true) {
    // A key ends within a year, the rule for every Feed Key: 364 days leaves no room for a clock that is a day out.
    const expiresOn = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
    const made = await createFeedKey(actor, feed.id, { name: keyName, expiresOn }, sheetTool).catch((e: unknown) => {
      // The Feed stays, so what joined stays too, and the error says so.
      if (e instanceof Error && joined.length) e.message = `${e.message} ${joinedWords(joined)}`;
      throw e;
    });
    key = { id: made.id, secret: made.secret, expiresOn };
  }

  await rememberExpectedMetrics(actor, feed.id, metrics.map((m) => m.id), templateId);
  return { metrics, feed, key, joined };
}

/** What a Feed has stored about where its templates read from, by template id. */
async function storedSheets(actor: Actor, feedId: string): Promise<Record<string, unknown>> {
  const { data } = await db().from("feeds").select("template_settings").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).maybeSingle().throwOnError();
  return (data?.template_settings ?? {}) as Record<string, unknown>;
}

/** Stored text goes through the same rules as typed text, so a row written by anything else puts no odd value into a file. */
function readStored(templateId: string, stored: unknown): Required<TemplateSheet> {
  try { return checkedSheet(templateId, stored); } catch { return { id: "", tab: "", table: "" }; }
}

/** Saves what a person just gave for where a template reads from, over what the Feed already holds for it, and returns the lot.
 * Kept with the Feed (the caller has checked that the person manages Feeds; the text was checked by `checkedSheet`), never in an audit event. */
async function rememberSheet(actor: Actor, feedId: string, templateId: string, typed: Required<TemplateSheet>): Promise<Required<TemplateSheet>> {
  if (!sheetFieldsOf(templateId)) return typed;
  const all = await storedSheets(actor, feedId);
  const have = readStored(templateId, all[templateId]);
  const merged = { id: typed.id || have.id, tab: typed.tab || have.tab, table: typed.table || have.table };
  if (typed.id || typed.tab || typed.table) {
    await db().from("feeds").update({ template_settings: { ...all, [templateId]: merged } }).eq("workspace_id", actor.workspaceId).eq("person_id", feedId).throwOnError();
  }
  return merged;
}

/** What a Feed holds for where a template reads from; all empty when nothing. For "Check my setup": Owners and Admins only. */
export async function templateSheetOf(actor: Actor, feedId: string, templateId: string): Promise<Required<TemplateSheet>> {
  await assertManagesFeeds(actor);
  return readStored(templateId, (await storedSheets(actor, feedId))[templateId]);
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

/** The names of the figures a shipped n8n template reads, as written (a figure is matched exactly, capitals too): the table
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
    if (obj) { try { return Object.keys(JSON.parse(obj[1]) as Record<string, unknown>); } catch { return []; } }
    const list = /\nconst FIGURES = \[([\s\S]*?)\];\n/.exec(code);
    if (list) for (const x of list[1].replace(/\/\/[^\n]*/g, "").matchAll(/'([A-Za-z0-9_.-]{1,80})'/g)) names.add(x[1]);
  }
  return [...names];
}

/** Puts a just-made Feed Key on a node that calls Ziffr, as its Authorization header, in place of the credential.
 * Redirects are switched off, so the header is never carried on to another address. */
function putKey(node: Node, secret: string) {
  delete node.credentials;
  delete node.parameters.authentication;
  delete node.parameters.genericAuthType;
  const headers = (node.parameters.headerParameters as { parameters?: { name: string; value: string }[] } | undefined)?.parameters ?? [];
  node.parameters.sendHeaders = true;
  node.parameters.options = { ...(node.parameters.options as object | undefined), redirect: { redirect: { followRedirects: false } } };
  node.parameters.headerParameters = { parameters: [...headers, { name: "Authorization", value: `Bearer ${secret}` }] };
}

/** Which Metric slug fills which figure, checked against the template's own list and each Metric's period; null when no
 * figures were given. A template for one period also refuses a Metric of another one when it asks no figures. */
export async function checkedFigures(actor: Actor, info: FeedTemplateInfo, asked: unknown, metrics: { id: number; slug: string; name: string }[]): Promise<Map<string, string> | null> {
  const given = asked && typeof asked === "object" ? Object.entries(asked as Record<string, unknown>) : [];
  const fixed = info.figures.length > 0;
  // Nothing chosen (a set-up that offers the file without asking): the figures stay as shipped, but the template's own period still holds.
  if (!given.length) {
    if (info.period) {
      for (const m of metrics) if ((await editableMetric(actor, m.id, "who submits")).period !== info.period) throw new Error(`This template needs a ${info.period}ly Metric; \u201c${m.name}\u201d is not one.`);
    }
    return null;
  }
  const out = new Map<string, string>();
  for (const m of metrics) {
    const setting = given.find(([id]) => Number(id) === m.id)?.[1];
    const figure = info.figures.find((f) => f.setting === setting);
    if (fixed && !figure) throw new Error(`Say which figure fills \u201c${m.name}\u201d.`);
    if (figure && out.has(figure.setting)) throw new Error(`\u201c${figure.label}\u201d can fill one Metric only.`);
    const period = figure ? figure.period : info.period;
    if (period && (await editableMetric(actor, m.id, "who submits")).period !== period) throw new Error(`${figure ? `\u201c${figure.label}\u201d` : "This template"} needs a ${period}ly Metric; \u201c${m.name}\u201d is not one.`);
    if (figure) out.set(figure.setting, m.slug);
  }
  return fixed ? out : null;
}

/** Makes the download (Owners and Admins). Everything is checked before anything is made; the Feed, its place among
 * the Metrics' Submitters and its key are made through the core's own operations, audited as any. */
export async function automationTemplateFor(actor: Actor, siteUrl: string, input: TemplateDownloadInput, n8nReaches: string = siteUrl, webhookBase: string = "", keyName?: string, sheetTool?: "google" | "excel"): Promise<TemplateDownload> {
  assertManagesFeeds(actor);
  const tool = input?.tool ?? "n8n";
  if (!(TEMPLATE_TOOLS as readonly string[]).includes(tool)) throw new Error("Pick n8n or Make.");
  if (tool === "make") {
    const t = typeof input?.template === "string" ? MAKE_TEMPLATES.find((x) => x.id === input.template) : undefined;
    if (!t) throw new Error("Pick one of the templates offered.");
    const { metrics, feed, key, joined } = await feedFor(actor, siteUrl, input, t.label, `Make: ${t.label}`, null);
    // The address is checked by feedFor; the slugs by the slug rule; a key is in the file only when just made.
    const blueprint = makeFeedBlueprint({ siteUrl, metricSlugs: metrics.map((m) => m.slug), steps: makeStartHere(feed.name, key !== null), key: key?.secret });
    await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: feed.id, name: feed.name }, details: { template: t.id, tool, metrics: metrics.length, key: key !== null } });
    const fileName = downloadFileName("make", t.id);
    return { fileName, workflow: JSON.stringify(blueprint, null, 2) + "\n", startSheet: null, feed, key, joined, metrics: metrics.map(({ slug, name }) => ({ slug, name })), next: stepsFor("make", t.id, siteUrl, feed.name, metrics, fileName, feed.id, key !== null), scheduleNote: null, credential: null, whereMissing: [], changeAddress: null };
  }
  const template = typeof input?.template === "string" ? TEMPLATES.find((t) => t.id === input.template) : undefined;
  if (!template) throw new Error("Pick one of the templates offered.");
  const workflow = WORKFLOWS[template.file];
  if (!workflow) throw new Error("This Ziffr cannot make the file.");
  // What the browser typed is checked, and the Metrics matched to the template, before anything is made.
  const checked = await checkedMetrics(actor, input.metrics);
  const info = feedTemplates().find((t) => t.id === template.id)!;
  const slotOf = await checkedFigures(actor, info, input.figures, checked);
  const fields = sheetFieldsOf(template.id);
  const typed = checkedSheet(template.id, input.sheet);
  const cells = checkedCells(template.id, input.sheet?.cells, checked);
  const { metrics, feed, key, joined } = await feedFor(actor, siteUrl, input, template.label, keyName ?? `n8n: ${template.label}`, template.id, checked, sheetTool);
  const where = await rememberSheet(actor, feed.id, template.id, typed);

  // The file: the template as shipped, with this Ziffr's address and the checked values in its Settings node, and, when
  // a key was just made, that key on the nodes that call Ziffr.
  const file = JSON.parse(JSON.stringify(workflow)) as Workflow;
  const url = file.nodes.find((n) => n.name === "Settings")?.parameters.assignments?.assignments.find((a) => a.name === "ziffrUrl");
  if (!url) throw new Error("The template has no place for the address.");
  // Where n8n itself finds this Ziffr: the site address, except beside the self-install's bundled Automation, which reaches
  // Ziffr inside the stack. The steps and links a person follows keep the site address.
  assertSiteAddress(n8nReaches);
  url.value = n8nReaches;
  const set = (name: string, value: string) => {
    for (const a of file.nodes.find((n) => n.name === "Settings")!.parameters.assignments!.assignments) if (a.name === name) a.value = value;
  };
  // A figure nobody took is left empty, so the workflow skips it instead of stopping on its placeholder.
  if (slotOf) for (const f of info.figures) set(f.setting, slotOf.get(f.setting) ?? "");
  // The template for your own system names one Metric.
  if (template.id === "any") set("metric", metrics[0].slug);
  if (fields && where.id) set(fields.id, where.id);
  if (fields && where.tab) set(fields.tab, where.tab);
  if (fields?.table && where.table) set(fields.table, where.table);
  // Cells instead of a table: one Settings line per Metric ("cell:<slug>", or "dates:<slug>" and "values:<slug>"), only
  // for the Metrics of this file, from checked cell addresses. A Metric without a line is named among what is still open.
  const inCells = metrics.filter((m) => Object.hasOwn(cells, m.slug));
  const assignments = file.nodes.find((n) => n.name === "Settings")!.parameters.assignments!.assignments;
  for (const m of inCells) {
    for (const [kind, value] of Object.entries(cells[m.slug])) assignments.push({ ...url, name: `${kind}:${m.slug}`, id: `${kind}-${m.slug}`, value } as typeof url);
  }
  // Cells name their own tab, so only the file itself can then still be open.
  const open = inCells.length
    ? [...missingSheet(template.id, { id: where.id, tab: "-", table: "-" }), ...metrics.filter((m) => !Object.hasOwn(cells, m.slug)).map((m) => `Cells for ${m.name}`)]
    : missingSheet(template.id, where);
  // The credential slot: a named, empty one on each node that talks to Ziffr (id null: n8n asks the person to create it).
  // The Metric list is not in the file: the flow asks Ziffr which Metrics the Feed fills.
  const credential = feedCredentialName(feed.name);
  let keyStep: string | undefined;
  for (const n of file.nodes) {
    if (n.credentials?.httpHeaderAuth?.name !== SHIPPED_CREDENTIAL || !JSON.stringify(n.parameters).includes("ziffrUrl")) continue;
    keyStep ??= n.name;
    if (key) putKey(n, key.secret);
    else n.credentials.httpHeaderAuth = { id: null, name: unsetLogin(credential) };
  }
  // The Any system file's own "Read me" is for a file imported from the docs. Beside "Start here" it was a second list.
  const ownRows = template.id === "any";
  if (ownRows) {
    file.nodes = file.nodes.filter((n) => n.name !== "Read me");
    for (const n of file.nodes) if (typeof n.parameters.content === "string") n.parameters.content = n.parameters.content.replace("(see Read me)", "(see Start here)");
  }
  const changeAddress = webhookAddress(webhookBase, await ownAddresses(actor, feed.id, file));
  // The file's own start key, new with every download; the signing secret is the Feed's, kept, so Ziffr can sign (spec 0149).
  const asks = file.nodes.find((n) => n.name === "Ziffr asks" && n.type === "n8n-nodes-base.webhook");
  fillFlowStart(file.nodes, asks ? { signingSecret: await feedSigningSecret(actor, feed.id) } : {});
  const askPath = (asks?.parameters as { path?: unknown } | undefined)?.path;
  // With the bundled automation server the address is known and filled in by itself.
  if (typeof askPath === "string") await keepFeedAskAddress(actor, feed.id, askPath, webhookAddress(webhookBase, askPath) ?? "");
  const note = file.nodes.find((n) => n.name === "Note How it updates")?.parameters as { content?: string } | undefined;
  if (changeAddress && note?.content) note.content += `\n\nThe address the source calls: ${changeAddress}`;
  const xs = file.nodes.map((n) => n.position?.[0] ?? 0), ys = file.nodes.map((n) => n.position?.[1] ?? 0);
  file.nodes.push({
    name: "Start here", type: "n8n-nodes-base.stickyNote", typeVersion: 1,
    position: [Math.min(...xs) - 620, Math.min(...ys)],
    parameters: { content: [startHereText(credential, key !== null, { step: keyStep, ownRows, changeCall: file.nodes.some((n) => n.credentials && Object.values(n.credentials).some((c) => c.name === CHANGE_CREDENTIAL)) }), flowStartText(file.nodes)].filter(Boolean).join("\n\n"), height: 520, width: 560, color: 4 },
  });

  // Only a template that opted in follows the Feed's schedule; the others keep the timing they were made for.
  const schedule = template.usesFeedSchedule === true ? await feedScheduleOf(actor, feed.id) : null;
  if (schedule) setSchedule(file, schedule);

  // Named so that flows can be told apart in n8n; the Metrics are ones this person may change (checkedMetrics).
  const workspace = await workspaceName(actor);
  file.name = flowName(file.name, { metrics: metrics.map((m) => m.name), workspace });
  Object.assign(file, { tags: flowTags("Feed", workspace) });

  const startSheet = template.rows === true && !inCells.length ? ["metric,value,period", ...metrics.map((m) => `${m.slug},,`)].join("\n") + "\n" : null;
  await audit(actor, { kind: "feed.template_downloaded", object: { type: "feed", id: feed.id, name: feed.name }, details: { template: template.id, tool, metrics: metrics.length, key: key !== null } });
  const fileName = downloadFileName("n8n", template.id);
  return { fileName, workflow: JSON.stringify(file, null, 2) + "\n", startSheet, feed, key, joined, metrics: metrics.map(({ slug, name }) => ({ slug, name })), next: stepsFor("n8n", template.id, siteUrl, feed.name, metrics, fileName, feed.id, key !== null), scheduleNote: schedule && noteOf(schedule), credential: key ? null : credential, whereMissing: open, changeAddress };
}

/**
 * Gives each webhook of the file a random path, so nobody can guess where a source calls. The change trigger's path is
 * kept on the Feed and used again by its next file of the same template, so the address a source was given stays. The
 * secret stays in n8n. Returns that path, or null when the file has no change trigger. The caller manages the Feed.
 */
async function ownAddresses(actor: Actor, feedId: string, file: Workflow): Promise<string | null> {
  let changePath: string | null = null;
  for (const n of file.nodes) {
    const params = n.parameters as { path?: unknown };
    if (n.type !== "n8n-nodes-base.webhook" || typeof params.path !== "string") continue;
    const shipped = params.path;
    params.path = shipped.replace("REPLACE-WITH-A-LONG-RANDOM-STRING", randomBytes(18).toString("hex"));
    if (n.name === "Ziffr asks") {
      // Kept from the last download, so that an address pasted into Ziffr stays right (spec 0149).
      const prefix = shipped.replace("REPLACE-WITH-A-LONG-RANDOM-STRING", "");
      const kept = await feedAskPath(actor, feedId);
      if (kept?.startsWith(prefix) && /^[0-9a-f]{36}$/.test(kept.slice(prefix.length))) params.path = kept;
    }
    if (n.name !== "Something changed") continue;
    const prefix = shipped.replace("REPLACE-WITH-A-LONG-RANDOM-STRING", "");
    const { data, error } = await db().from("feeds").select("change_path").eq("workspace_id", actor.workspaceId).eq("person_id", feedId).single();
    if (error) throw new Error("The Feed could not be read.");
    const kept = data.change_path as string | null;
    if (kept?.startsWith(prefix) && /^[0-9a-f]{36}$/.test(kept.slice(prefix.length))) params.path = kept;
    changePath = params.path as string;
    const saved = await db().from("feeds").update({ change_path: changePath }).eq("workspace_id", actor.workspaceId).eq("person_id", feedId);
    if (saved.error) throw new Error("The webhook address could not be saved.");
  }
  return changePath;
}

/** The text to paste into a **Webhooks by Zapier**, **Custom Request** step (docs/guides/zapier.md). */
export type ZapierBlocks = {
  url: string;
  headers: { name: string; value: string }[];
  /** Not valid JSON until each `[number for …]` is replaced, so a paste left as it is records nothing. */
  data: string;
  feed: { id: string; name: string };
  key: { expiresOn: string } | null;
  /** The Workflows the connected Metrics joined. */
  joined: string[];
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
  const { metrics, feed, key, joined } = await feedFor(actor, siteUrl, input, "Zapier", "Zapier", null);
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
    feed, key: key && { expiresOn: key.expiresOn }, joined, metrics: metrics.map(({ slug, name }) => ({ slug, name })),
    scheduleNote: noteOf(await feedScheduleOf(actor, feed.id)),
    next: stepsFor("zapier", "custom-request", siteUrl, feed.name, metrics, "", feed.id),
  };
}
