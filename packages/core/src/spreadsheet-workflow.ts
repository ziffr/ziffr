// The download for fetching a Spreadsheet Source's file by itself (GLOSSARY: Spreadsheet Source, Automation Template;
// spec 0147): a ready n8n workflow with the folder or file, this Ziffr's address and a new key already in it, so that nothing
// is copied by hand (as in spec 0145). The workflow only transports files; Ziffr reads them. It looks shortly after
// each period of the quickest Metric the Source fills has ended, and again for some days.
//
// Visibility: only the Source's own person gets the file (createSpreadsheetKey checks), and it holds no Metric, name or
// figure. Security: the pasted link is untrusted. It is checked here and only goes into the file as a share token
// (base64url) or a Google id of a fixed alphabet, so it can never be an n8n expression, and it never chooses the host
// the workflow asks: that is always Microsoft Graph or Google. The key is in the file and
// nowhere else.
import { flowName, flowTags } from "@ziffr/pack/flow-name";
import googleFrom from "../../../docs/automations/spreadsheet-google-drive-folder.json";
import oneDriveFrom from "../../../docs/automations/spreadsheet-onedrive-folder.json";
import sharePointFrom from "../../../docs/automations/spreadsheet-sharepoint-folder.json";
import { Refused, type Actor } from "./actor";
import { workspaceYearStart } from "./fiscal-year";
import { fillFlowStart, flowStartText } from "./flow-start";
import { pastedLink } from "./pasted-link";
import { periodStart, shiftPeriod, type YearStart } from "./periods";
import { createSpreadsheetKey, getSpreadsheetSource, listSpreadsheetMetrics } from "./spreadsheet-sources";
import type { Period } from "./types";
import { workspaceName } from "./workspace-settings";

/** Where a folder or file can be. */
export const FOLDER_PLACES = ["onedrive", "sharepoint", "google-drive"] as const;
/** One of the places a folder or file can be. */
export type FolderPlace = (typeof FOLDER_PLACES)[number];

const TEMPLATES: Record<FolderPlace, unknown> = { onedrive: oneDriveFrom, sharepoint: sharePointFrom, "google-drive": googleFrom };
const SIGN_IN: Record<FolderPlace, string> = { onedrive: "Microsoft", sharepoint: "Microsoft", "google-drive": "Google" };

const HOSTS: Record<"onedrive" | "sharepoint", RegExp> = {
  onedrive: /^(1drv\.ms|onedrive\.live\.com|([a-z0-9-]+\.)+sharepoint\.com)$/,
  sharepoint: /^([a-z0-9-]+\.)+sharepoint\.com$/,
};

const WRONG: Record<FolderPlace, string> = {
  onedrive: "Paste the link of your folder or file from OneDrive: choose Share or Copy link on it. It starts with https://.",
  sharepoint: "Paste the link of your folder or file from SharePoint or Teams: choose Copy link on it. It starts with https://.",
  "google-drive": "Paste the address of your folder, file or Google Sheet from Google Drive. It starts with https://drive.google.com/ or https://docs.google.com/spreadsheets/.",
};

/** What a pasted link names: a folder to take the newest file from, or exactly one file. */
export type FetchTarget = { kind: "folder" | "file"; id: string };

const GOOGLE_ID = "([A-Za-z0-9_-]{10,200})";
const DRIVE_FOLDER = new RegExp(`^/drive/(?:u/\\d{1,3}/)?folders/${GOOGLE_ID}/?$`);
const DRIVE_FILE = new RegExp(`^/file/(?:u/\\d{1,3}/)?d/${GOOGLE_ID}(?:/(?:view|edit|preview))?/?$`);
const SHEET = new RegExp(`^/spreadsheets/(?:u/\\d{1,3}/)?d/${GOOGLE_ID}(?:/(?:edit|view|preview))?/?$`);

// Microsoft says in a shared link what it points to: ":x:" (or "/x/" on 1drv.ms) a workbook, ":f:" a folder.
const MS_FILE = /^\/(?::[xtu]:|[xtu])\//;
const MS_OTHER_DOCUMENT = /^\/(?::[wpbivo]:|[wpbivo])\//;

const SPREADSHEET_NAME = /\.(xlsx|xlsm|xls|ods|csv)$/i;
// An open page or another kind of file, not a folder. Only known endings, so that a folder such as "Q1.2027" stays one.
const OTHER_FILE_NAME = /\.(aspx|docx?|docm|pptx?|pdf|txt|xlsb|xltx|png|jpe?g|gif|zip|msg|eml|one|vsdx|mp4|html?)$/i;
const OPEN_PAGE = "This is the address of an open page or of another kind of file. In OneDrive, SharePoint or Teams choose Copy link on your folder or spreadsheet, and paste that.";

/** Whether a Microsoft link names one file. A link not recognisably a file or an open page is taken as a folder. */
function namesFile(url: URL, refused: () => Error): boolean {
  const short = url.hostname === "1drv.ms";
  const marked = short || url.pathname.startsWith("/:");
  if (marked && MS_OTHER_DOCUMENT.test(url.pathname)) throw refused();
  if (marked && MS_FILE.test(url.pathname)) return true;
  // The address of an open workbook, or of the file itself (what the Teams app hands out).
  const viewer = /\/_layouts\/15\/(doc2?|wopiframe)\.aspx$/i.test(url.pathname);
  const name = viewer ? (url.searchParams.get("file") ?? "") : url.pathname.replace(/\/+$/, "");
  if (SPREADSHEET_NAME.test(name)) return true;
  if (!marked && (viewer || OTHER_FILE_NAME.test(name) || /\/edit$/i.test(name))) throw new Refused(OPEN_PAGE);
  return false;
}

/** What the workflow's Settings say about the pasted link (Microsoft's share token of it, or Google's id) and whether it
 * is a folder or one file. Refuses anything that is not such a link. */
export function fetchTarget(place: FolderPlace, typed: unknown): FetchTarget {
  const refused = () => new Refused(WRONG[place]);
  const url = pastedLink(typeof typed === "string" ? typed.trim() : null, refused);
  if (place === "google-drive") {
    const folder = url.hostname === "drive.google.com" ? DRIVE_FOLDER.exec(url.pathname)?.[1] : undefined;
    if (folder) return { kind: "folder", id: folder };
    const file = url.hostname === "drive.google.com" ? DRIVE_FILE.exec(url.pathname)?.[1] : url.hostname === "docs.google.com" ? SHEET.exec(url.pathname)?.[1] : undefined;
    if (!file) throw refused();
    return { kind: "file", id: file };
  }
  if (!HOSTS[place].test(url.hostname)) throw refused();
  return { kind: namesFile(url, refused) ? "file" : "folder", id: `u!${Buffer.from(url.href, "utf8").toString("base64url")}` };
}

// A period has just ended on these days (UTC). The later days take a file that came late; it is handed over only once.
const YEAR_DAYS = 14;
// A quarter and a year start where the Workspace's Fiscal Year says.
const SCHEDULE: Record<Period, { cron: (yearStart: YearStart) => string; says: string }> = {
  day: { cron: () => "0 9 * * *", says: "every day" },
  week: { cron: () => "0 9 * * 1-5", says: "every week from Monday to Friday" },
  month: { cron: () => "0 9 1-7 * *", says: "on the first 7 days of every month" },
  quarter: { cron: (m) => `0 9 1-10 ${[0, 3, 6, 9].map((n) => ((m - 1 + n) % 12) + 1).sort((a, b) => a - b).join(",")} *`, says: "on the first 10 days of every quarter" },
  year: { cron: (m) => `0 9 1-${YEAR_DAYS} ${m} *`, says: "on the first 14 days of every year" },
};
const QUICKEST_FIRST: Period[] = ["day", "week", "month", "quarter", "year"];

/** The last day (yyyy-mm-dd) of the first round of yearly looks that begins after `today`: a yearly Source's key has to
 * last until then, which is up to two weeks more than a year. */
export function nextYearlyLooks(today: string, yearStart: YearStart): string {
  return shiftPeriod(periodStart(today, "year", yearStart), "year", 1).slice(0, 8) + String(YEAR_DAYS);
}

/** The most frequent of the Metrics' periods; daily when there is none, so that nothing is ever missed. */
export function fetchCadence(periods: Period[]): Period {
  return QUICKEST_FIRST.find((p) => periods.includes(p)) ?? "day";
}

type Node = {
  name: string; type: string; typeVersion: number; position: number[]; credentials?: unknown;
  parameters: Record<string, unknown> & { assignments?: { assignments: { name: string; value: string }[] } };
};
type Flow = { name: string; nodes: Node[]; connections: unknown; tags?: unknown };

function startHere(place: FolderPlace, kind: FetchTarget["kind"], says: string): string {
  return [
    "## Start here",
    `Ziffr filled in its address, your ${kind} and your key.`,
    "",
    `1. Double-click the box ${FIRST_BOX[kind]} and sign in with ${SIGN_IN[place]}. Do the same in the box Download.`,
    "2. Press Execute workflow.",
    `3. Press Publish at the top right. It then looks ${says} at 9 (UTC).`,
    "",
    kind === "file" ? "It only carries that one spreadsheet to Ziffr, after it changed. Ziffr does not keep it." : "It only carries your newest spreadsheet files from that folder to Ziffr, which does not keep them.",
    "This file holds your Ziffr key: keep it to yourself. In Ziffr you can cancel the key at any time.",
  ].join("\n");
}

const FIRST_BOX = { folder: "List the folder", file: "Find the file" } as const;

/** Renames a node and everything that names it in the wiring. */
function rename(flow: Flow, from: string, to: string): Node {
  const node = flow.nodes.find((n) => n.name === from)!;
  node.name = to;
  const connections = flow.connections as Record<string, { main: { node: string }[][] }>;
  connections[to] = connections[from];
  delete connections[from];
  for (const c of Object.values(connections)) for (const out of c.main) for (const link of out) if (link.node === from) link.node = to;
  return node;
}

const NOT_A_SPREADSHEET = "The file behind your link is not a spreadsheet, so nothing was sent to Ziffr. Download the workflow again in Ziffr with the link to an Excel, OpenDocument or CSV file, or to a Google Sheet.";

/** From a folder, other files are passed over. With one file, passing it over would look like success: the run fails. */
function mustBeASpreadsheet(flow: Flow) {
  const check = rename(flow, "Spreadsheets only", "A spreadsheet?");
  check.type = "n8n-nodes-base.if";
  const [x, y] = check.position;
  flow.nodes.push({ name: "Not a spreadsheet", type: "n8n-nodes-base.stopAndError", typeVersion: 1, position: [x, y + 220], parameters: { errorMessage: NOT_A_SPREADSHEET }, id: "3b9f0c1e-6a52-4e0a-9d57-1f2a8c4b7e10" } as Node);
  const connections = flow.connections as Record<string, { main: { node: string; type?: string; index?: number }[][] }>;
  connections["A spreadsheet?"].main[1] = [{ node: "Not a spreadsheet", type: "main", index: 0 }];
}

/** Turns the folder template's listing into a look at exactly one file, which has the same fields as a listed one. */
function onlyOneFile(flow: Flow, place: FolderPlace) {
  mustBeASpreadsheet(flow);
  const find = rename(flow, "List the folder", FIRST_BOX.file);
  const id = "{{ encodeURIComponent($('Settings').first().json.fileId) }}";
  if (place === "google-drive") {
    find.type = "n8n-nodes-base.httpRequest";
    find.typeVersion = 4.2;
    find.parameters = {
      method: "GET",
      url: `=https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType,modifiedTime&supportsAllDrives=true`,
      authentication: "predefinedCredentialType",
      nodeCredentialType: "googleDriveOAuth2Api",
      options: {},
    };
    return;
  }
  find.parameters.url = `=https://graph.microsoft.com/v1.0/shares/${id}/driveItem?$select=id,name,lastModifiedDateTime,file,parentReference`;
  // Graph answers one file, not a list, so there is nothing to split.
  const connections = flow.connections as Record<string, unknown>;
  connections[FIRST_BOX.file] = connections["One per file"];
  delete connections["One per file"];
  flow.nodes = flow.nodes.filter((n) => n.name !== "One per file");
}

/** The template with the folder or file, schedule, address and key filled in. Pure; `secret` is the Source's key. */
export function fillSpreadsheetWorkflow(place: FolderPlace, filled: { target: FetchTarget; period: Period; yearStart: YearStart; ziffrUrl: string; secret: string; workspace: string }): string {
  const flow = structuredClone(TEMPLATES[place]) as Flow;
  const { kind, id } = filled.target;
  const { says } = SCHEDULE[filled.period];
  const cron = SCHEDULE[filled.period].cron(filled.yearStart);
  const settings = flow.nodes.find((n) => n.name === "Settings")!.parameters.assignments!.assignments;
  for (const a of settings) {
    if (a.name === "ziffrUrl") a.value = filled.ziffrUrl.replace(/\/+$/, "");
    else Object.assign(a, { name: kind === "file" ? "fileId" : a.name, value: id });
  }
  rename(flow, "Every day at 9", "When to look").parameters = { rule: { interval: [{ field: "cronExpression", expression: cron }] } };
  if (kind === "file") onlyOneFile(flow, place);
  for (const node of flow.nodes) {
    if (node.name !== "Send to Ziffr" && node.name !== "Send both to Ziffr") continue;
    delete node.credentials;
    delete node.parameters.authentication;
    delete node.parameters.genericAuthType;
    node.parameters.sendHeaders = true;
    // Redirects are off, so that the key is never carried on to another address.
    node.parameters.options = { ...(node.parameters.options as object), redirect: { redirect: { followRedirects: false } } };
    node.parameters.headerParameters = { parameters: [{ name: "Authorization", value: `Bearer ${filled.secret}` }] };
  }
  // Its own start key and address, so that a call can start it (spec 0149); only this download holds them.
  fillFlowStart(flow.nodes);
  const note = flow.nodes.find((n) => n.name === "Note")!;
  note.parameters = { content: [startHere(place, kind, says), flowStartText(flow.nodes)].filter(Boolean).join("\n\n"), height: 480, width: 520, color: 4 };
  flow.name = flowName(flow.name, { workspace: filled.workspace });
  flow.tags = flowTags("Feed", filled.workspace);
  return JSON.stringify(flow, null, 2) + "\n";
}

/** Makes the download for one of the person's Sources: checks the link first, so that a wrong one makes nothing, then
 * makes a new key (ending the one before) and writes it into the file. The schedule follows the Metrics the Source has a
 * Place for and the person may submit. The caller hands the file over once and keeps it nowhere. */
export async function spreadsheetWorkflow(actor: Actor, sourceId: number, place: unknown, link: unknown, ziffrUrl: string) {
  if (!FOLDER_PLACES.includes(place as FolderPlace)) throw new Refused("Choose where your folder or file is.");
  const where = place as FolderPlace;
  const target = fetchTarget(where, link);
  const [workspace, yearStart, source, metrics] = await Promise.all([workspaceName(actor), workspaceYearStart(actor), getSpreadsheetSource(actor, sourceId), listSpreadsheetMetrics(actor)]);
  const filledBy = new Set(source.places.map((p) => p.metricId));
  const period = fetchCadence(metrics.filter((m) => filledBy.has(m.id)).map((m) => m.period));
  const until = period === "year" ? nextYearlyLooks(new Date().toISOString().slice(0, 10), yearStart) : undefined;
  const { secret } = await createSpreadsheetKey(actor, sourceId, until);
  return {
    fileName: `spreadsheet-${where}-to-ziffr.json`,
    workflow: fillSpreadsheetWorkflow(where, { target, period, yearStart, ziffrUrl, secret, workspace }),
    firstBox: FIRST_BOX[target.kind] as string,
    looks: SCHEDULE[period].says,
  };
}
