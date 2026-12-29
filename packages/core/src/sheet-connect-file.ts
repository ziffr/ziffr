// The workflow file of "Connect your Excel workbook" and "Connect your Google Sheet" (spec 0145; GLOSSARY: Automation
// Template, Feed Key): the Automation Template as downloaded, cut down to what a person new to n8n has to see. Pure.
// Security: the pasted link is untrusted. It is taken only from the hosts below (Excel) or as a Google Sheet's link,
// and goes into the file only encoded (Excel) or as the sheet's id (Google), so it can carry no n8n expression.
import { Refused } from "./actor";
import { sheetId } from "./feed-template-slots";

/** The spreadsheet a page is for. */
export type SheetTool = "google" | "excel";

/** The one box of each file that needs the person's own sign-in. The steps on the page and in the file name it. */
export const SIGN_IN_BOX: Record<SheetTool, string> = { excel: "Read my Excel file", google: "Read my Google Sheet" };

/** The file's name in the Downloads folder. */
export const SHEET_FILE_NAME: Record<SheetTool, string> = { excel: "ziffr-excel.json", google: "ziffr-google-sheet.json" };

const EXCEL_HOSTS = /^(1drv\.ms|onedrive\.live\.com|([a-z0-9-]+\.)+sharepoint\.com|excel\.cloud\.microsoft)$/;
const LINK_MAX = 900;

/** What the file's Settings say about where the workbook or sheet is: the Google sheet's id, or Microsoft's share token
 * of the Excel link. Refuses anything that is not such a link. */
export function sheetLocation(tool: SheetTool, typed: unknown): string {
  const text = typeof typed === "string" ? typed.trim() : "";
  if (tool === "google") {
    if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(text)) throw new Refused("Paste your sheet’s link. It starts with https://docs.google.com/spreadsheets/.");
    try {
      return sheetId("google-sheets", text);
    } catch (e) {
      throw new Refused((e as Error).message);
    }
  }
  const refused = () => new Refused("Paste your workbook’s link from Excel, OneDrive or SharePoint. It starts with https://.");
  if (!text || text.length > LINK_MAX || /[\s\p{Cc}]/u.test(text)) throw refused();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw refused();
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || !EXCEL_HOSTS.test(url.hostname)) throw refused();
  return `u!${Buffer.from(url.href, "utf8").toString("base64url")}`;
}

type Node = { name: string; type: string; position?: number[]; parameters: Record<string, unknown> & { jsCode?: string; assignments?: { assignments: { name: string; value: string }[] } } };
type Flow = { nodes: Node[]; connections: Record<string, { main?: ({ node: string; type: string; index: number }[] | null)[] }> };

// Left out: the table read and its switch (a second sign-in the person would have to explain away), the "something
// changed" call (it needs a secret of its own) and the template's long notes.
const LEFT_OUT = ["Table or cells?", "Read the table", "Read the sheet", "Something changed", "One read a minute", "Wait for the rest", "Forget the call"];
const READ = "Read the cells";

const startHere = (tool: SheetTool) =>
  [
    "## Start here",
    `1. Double-click the box **${SIGN_IN_BOX[tool]}**, press **Connect to ${tool === "excel" ? "Microsoft Excel" : "Google Sheets"}** and sign in.`,
    "2. Press the Execute button at the bottom.",
    "3. Press Publish at the top right and Publish again in the small window (older n8n: switch Active on).",
    "",
    "This file holds your Ziffr key: keep it to yourself. In Ziffr you can cancel the key at any time.",
  ].join("\n");

/** The downloaded template as the page hands it out: only the boxes a run with cell lines takes, the sign-in box named as
 * the page's steps name it, the workbook or sheet already in the Settings and a short "Start here" note. */
export function beginnerFile(workflow: string, tool: SheetTool, location: string): string {
  const file = JSON.parse(workflow) as Flow;
  const gone = new Set([...LEFT_OUT, ...file.nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote").map((n) => n.name)]);
  const before = file.connections["Table or cells?"]?.main?.length ? Object.entries(file.connections).find(([, c]) => c.main?.some((out) => out?.some((t) => t.node === "Table or cells?")))?.[0] : undefined;
  if (!before || !file.nodes.some((n) => n.name === READ)) throw new Error("This Ziffr cannot make the file.");
  file.nodes = file.nodes.filter((n) => !gone.has(n.name));
  const named = (name: string) => (name === READ ? SIGN_IN_BOX[tool] : name);
  const connections: Flow["connections"] = {};
  for (const [from, { main }] of Object.entries(file.connections)) {
    if (gone.has(from)) continue;
    connections[named(from)] = { main: (main ?? []).map((out) => (out ?? []).filter((t) => !gone.has(t.node)).map((t) => ({ ...t, node: named(t.node) }))) };
  }
  connections[before] = { main: [[{ node: "List the cells", type: "main", index: 0 }]] };
  file.connections = connections;
  for (const n of file.nodes) {
    n.name = named(n.name);
    if (n.parameters.jsCode) n.parameters.jsCode = n.parameters.jsCode.split(`"${READ}"`).join(`"${SIGN_IN_BOX[tool]}"`);
  }
  const settings = file.nodes.find((n) => n.name === "Settings")?.parameters.assignments;
  if (!settings) throw new Error("This Ziffr cannot make the file.");
  const where = tool === "excel" ? "workbookId" : "spreadsheetId";
  // Each cell line names its own tab, so the tab and table of the table read are not asked for.
  settings.assignments = settings.assignments.filter((a) => a.name !== "sheetName" && a.name !== "tableName");
  for (const a of settings.assignments) if (a.name === where) a.value = location;
  // The row of boxes moves up to where the table read was.
  const read = file.nodes.find((n) => n.name === SIGN_IN_BOX[tool])!;
  const list = file.nodes.find((n) => n.name === "List the cells")!;
  const figures = file.nodes.find((n) => n.name === "Figures")!;
  if (read.position && list.position && figures.position) {
    const step = 220;
    list.position = [figures.position[0] - 2 * step, figures.position[1]];
    read.position = [figures.position[0] - step, figures.position[1]];
  }
  const xs = file.nodes.map((n) => n.position?.[0] ?? 0), ys = file.nodes.map((n) => n.position?.[1] ?? 0);
  file.nodes.push({ name: "Start here", type: "n8n-nodes-base.stickyNote", position: [Math.min(...xs), Math.min(...ys) - 320], parameters: { content: startHere(tool), height: 280, width: 520, color: 4 }, typeVersion: 1 } as Node);
  return JSON.stringify(file, null, 2) + "\n";
}
