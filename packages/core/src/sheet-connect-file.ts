// The workflow file of "Connect your Excel workbook" and "Connect your Google Sheet" (spec 0145; GLOSSARY: Automation
// Template, Feed Key): the Automation Template as downloaded, cut down to what a person new to n8n has to see. Pure.
// Security: the pasted link is untrusted. It is taken only from the hosts below (Excel) or as a Google Sheet's link,
// and goes into the file only encoded (Excel) or as the sheet's id (Google), so it can carry no n8n expression.
import { Refused } from "./actor";
import { sheetId } from "./feed-template-slots";
import { TAB_READER_CODE } from "./sheet-connect-figures";
import { flowStartText } from "./flow-start";

/** The spreadsheet a page is for. */
export type SheetTool = "google" | "excel";

/** The one box of each file that needs the person's own sign-in. The steps on the page and in the file name it. */
export const SIGN_IN_BOX: Record<SheetTool, string> = { excel: "Read my Excel file", google: "Read my Google Sheet" };

/** The file's name in the Downloads folder. */
export const SHEET_FILE_NAME: Record<SheetTool, string> = { excel: "ziffr-excel.json", google: "ziffr-google-sheet.json" };

/** Which sign-in the box asks for. A file in SharePoint or Teams needs the Microsoft Graph one, which may read sites. */
export type SheetSignIn = "google" | "excel" | "sharepoint";

/** The sign-in's n8n credential type, its default name in n8n and, for SharePoint, the scope text to paste. */
export const SIGN_IN: Record<SheetSignIn, { credential: string; account: string; scope: string | null }> = {
  google: { credential: "googleSheetsOAuth2Api", account: "Google Sheets account", scope: null },
  excel: { credential: "microsoftExcelOAuth2Api", account: "Microsoft Excel account", scope: null },
  sharepoint: { credential: "microsoftOAuth2Api", account: "Microsoft account", scope: "openid offline_access Files.ReadWrite Sites.Read.All" },
};

const EXCEL_HOSTS = /^(1drv\.ms|onedrive\.live\.com|([a-z0-9-]+\.)+sharepoint\.com|excel\.cloud\.microsoft)$/;
const TEAMS_HOSTS = /^teams\.(microsoft\.com|cloud\.microsoft)$/;
const LINK_MAX = 900;

/** What the file's Settings say about where the workbook or sheet is (the Google sheet's id, or Microsoft's share token
 * of the Excel link) and which sign-in reads it. Refuses anything that is not such a link. */
export function sheetLocation(tool: SheetTool, typed: unknown): { location: string; signIn: SheetSignIn } {
  const text = typeof typed === "string" ? typed.trim() : "";
  if (tool === "google") {
    if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(text)) throw new Refused("Paste your sheet’s link. It starts with https://docs.google.com/spreadsheets/.");
    try {
      return { location: sheetId("google-sheets", text), signIn: "google" };
    } catch (e) {
      throw new Refused((e as Error).message);
    }
  }
  const refused = () => new Refused("Paste your workbook’s link from Teams, SharePoint, OneDrive or Excel. It starts with https://.");
  const read = (link: string | null): URL => {
    if (!link || link.length > LINK_MAX || /[\s\p{Cc}]/u.test(link)) throw refused();
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      throw refused();
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port) throw refused();
    return url;
  };
  let url = read(text);
  // A "Copy link" of the Teams app names the SharePoint file in objectUrl.
  if (TEAMS_HOSTS.test(url.hostname)) url = read(url.searchParams.get("objectUrl"));
  if (!EXCEL_HOSTS.test(url.hostname)) throw refused();
  return { location: `u!${Buffer.from(url.href, "utf8").toString("base64url")}`, signIn: url.hostname.endsWith(".sharepoint.com") ? "sharepoint" : "excel" };
}

type Node = { name: string; type: string; typeVersion: number; position?: number[]; credentials?: unknown; parameters: Record<string, unknown> & { assignments?: { assignments: { name: string; value: string }[] } } };
type Flow = { nodes: Node[]; connections: Record<string, { main?: ({ node: string; type: string; index: number }[] | null)[] }> };

// Left out: the table and cell reads (the tab is read in one go), the "something changed" call (it needs a secret of
// its own) and the template's long notes.
const LEFT_OUT = ["Table or cells?", "Read the table", "Read the sheet", "List the cells", "Read the cells", "Something changed", "One read a minute", "Wait for the rest", "Forget the call"];

const READ_URL: Record<SheetTool, string> = {
  google: "=https://sheets.googleapis.com/v4/spreadsheets/{{ encodeURIComponent($('Settings').first().json.spreadsheetId) }}?ranges=Ziffr&fields=sheets.data(startRow,rowData.values(effectiveValue,effectiveFormat.numberFormat.type))",
  excel: "=https://graph.microsoft.com/v1.0/shares/{{ $('Settings').first().json.workbookId }}/driveItem/workbook/worksheets('Ziffr')/usedRange(valuesOnly=true)?$select=values,numberFormat,rowIndex",
};

/** The "Start here" note of the file the Google Sheets and Excel pages hand out, which holds the key. */
export const sheetStartHere = (tool: SheetTool, signIn: SheetSignIn) =>
  [
    "## Start here",
    `1. Double-click the box **${SIGN_IN_BOX[tool]}**, press the Connect button and sign in.${SIGN_IN[signIn].scope ? ` Scope: ${SIGN_IN[signIn].scope}` : ""}`,
    "2. Press Execute workflow.",
    "3. Press Publish at the top right.",
    "",
    "It reads the tab named Ziffr. This file holds your Ziffr key: keep it to yourself. In Ziffr you can cancel the key at any time.",
  ].join("\n");

/** The downloaded template as the page hands it out: one box that reads the tab "Ziffr", named as the page's steps name
 * it, the workbook or sheet already in the Settings and a short "Start here" note. */
export function beginnerFile(workflow: string, tool: SheetTool, where: { location: string; signIn: SheetSignIn }): string {
  const file = JSON.parse(workflow) as Flow;
  const settingsNode = file.nodes.find((n) => n.name === "Settings");
  const figures = file.nodes.find((n) => n.name === "Figures");
  const asked = file.nodes.find((n) => n.name === "What is filled");
  const settings = settingsNode?.parameters.assignments;
  if (!settings || !figures || !asked) throw new Error("This Ziffr cannot make the file.");
  const gone = new Set([...LEFT_OUT, ...file.nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote").map((n) => n.name)]);
  file.nodes = file.nodes.filter((n) => !gone.has(n.name));
  const connections: Flow["connections"] = {};
  for (const [from, { main }] of Object.entries(file.connections)) {
    if (!gone.has(from)) connections[from] = { main: (main ?? []).map((out) => (out ?? []).filter((t) => !gone.has(t.node))) };
  }
  const to = (node: string) => ({ main: [[{ node, type: "main", index: 0 }]] });
  const box = SIGN_IN_BOX[tool];
  connections[asked.name] = to(box);
  connections[box] = to("Figures");
  file.connections = connections;

  const field = tool === "excel" ? "workbookId" : "spreadsheetId";
  settings.assignments = settings.assignments.filter((a) => a.name === "ziffrUrl" || a.name === field);
  for (const a of settings.assignments) if (a.name === field) a.value = where.location;
  figures.parameters.jsCode = TAB_READER_CODE;
  const { credential, account } = SIGN_IN[where.signIn];
  const [x, y] = figures.position ?? [880, 300];
  file.nodes.push({
    name: box, type: "n8n-nodes-base.httpRequest", typeVersion: asked.typeVersion, position: [x - 220, y],
    parameters: { url: READ_URL[tool], authentication: "predefinedCredentialType", nodeCredentialType: credential, options: {} },
    credentials: { [credential]: { id: null, name: account } },
  } as Node);
  const xs = file.nodes.map((n) => n.position?.[0] ?? 0), ys = file.nodes.map((n) => n.position?.[1] ?? 0);
  file.nodes.push({ name: "Start here", type: "n8n-nodes-base.stickyNote", typeVersion: 1, position: [Math.min(...xs), Math.min(...ys) - 320], parameters: { content: [sheetStartHere(tool, where.signIn), flowStartText(file.nodes)].filter(Boolean).join("\n\n"), height: 480, width: 520, color: 4 } });
  return JSON.stringify(file, null, 2) + "\n";
}
