// The download for fetching a Spreadsheet Source's file by itself (GLOSSARY: Spreadsheet Source, Automation Template;
// spec 0147): a ready n8n workflow with the folder, this Ziffr's address and a new key already in it, so that nothing
// is copied by hand (as in spec 0145). The workflow only transports files; Ziffr reads them.
//
// Visibility: only the Source's own person gets the file (createSpreadsheetKey checks), and it holds no Metric, name or
// figure. Security: the pasted link is untrusted. It is checked here and only goes into the file as a share token
// (base64url) or a folder id of a fixed alphabet, so it can never be an n8n expression. The key is in the file and
// nowhere else.
import { flowName, flowTags } from "@ziffr/pack/flow-name";
import googleFrom from "../../../docs/automations/spreadsheet-google-drive-feed.json";
import oneDriveFrom from "../../../docs/automations/spreadsheet-onedrive-feed.json";
import sharePointFrom from "../../../docs/automations/spreadsheet-sharepoint-feed.json";
import { Refused, type Actor } from "./actor";
import { createSpreadsheetKey } from "./spreadsheet-sources";
import { workspaceName } from "./workspace-settings";

/** Where a folder can be. */
export const FOLDER_PLACES = ["onedrive", "sharepoint", "google-drive"] as const;
/** One of the places a folder can be. */
export type FolderPlace = (typeof FOLDER_PLACES)[number];

const TEMPLATES: Record<FolderPlace, unknown> = { onedrive: oneDriveFrom, sharepoint: sharePointFrom, "google-drive": googleFrom };
const SIGN_IN: Record<FolderPlace, string> = { onedrive: "Microsoft", sharepoint: "Microsoft", "google-drive": "Google" };

const HOSTS: Record<"onedrive" | "sharepoint", RegExp> = {
  onedrive: /^(1drv\.ms|onedrive\.live\.com|([a-z0-9-]+\.)+sharepoint\.com)$/,
  sharepoint: /^([a-z0-9-]+\.)+sharepoint\.com$/,
};
const TEAMS_HOSTS = /^teams\.(microsoft\.com|cloud\.microsoft)$/;
const LINK_MAX = 900;

const WRONG: Record<FolderPlace, string> = {
  onedrive: "Paste the folder’s link from OneDrive: choose Share or Copy link on the folder. It starts with https://.",
  sharepoint: "Paste the folder’s link from SharePoint or Teams: choose Copy link on the folder. It starts with https://.",
  "google-drive": "Paste the folder’s link from Google Drive. It starts with https://drive.google.com/drive/folders/.",
};

/** What the workflow's Settings say about where the folder is (Microsoft's share token of the link, or Google's folder
 * id). Refuses anything that is not such a link. */
export function folderLocation(place: FolderPlace, typed: unknown): string {
  const refused = () => new Refused(WRONG[place]);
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
  let url = read(typeof typed === "string" ? typed.trim() : null);
  if (place === "google-drive") {
    const id = url.hostname === "drive.google.com" ? /^\/drive\/(?:u\/\d{1,3}\/)?folders\/([A-Za-z0-9_-]{10,200})\/?$/.exec(url.pathname)?.[1] : undefined;
    if (!id) throw refused();
    return id;
  }
  // A "Copy link" of the Teams app names the SharePoint folder in objectUrl.
  if (TEAMS_HOSTS.test(url.hostname)) url = read(url.searchParams.get("objectUrl"));
  if (!HOSTS[place].test(url.hostname)) throw refused();
  return `u!${Buffer.from(url.href, "utf8").toString("base64url")}`;
}

type Node = {
  name: string; type: string; position: number[]; credentials?: unknown;
  parameters: Record<string, unknown> & { assignments?: { assignments: { name: string; value: string }[] } };
};
type Flow = { name: string; nodes: Node[]; connections: unknown; tags?: unknown };

function startHere(place: FolderPlace): string {
  return [
    "## Start here",
    "Ziffr filled in its address, your folder and your key.",
    "",
    `1. Double-click the box List the folder and sign in with ${SIGN_IN[place]}. Do the same in the box Download.`,
    "2. Press Execute workflow.",
    "3. Press Publish at the top right. It then looks every day at 9 (UTC).",
    "",
    "It only carries your newest spreadsheet files from that folder to Ziffr, which does not keep them.",
    "This file holds your Ziffr key: keep it to yourself. In Ziffr you can cancel the key at any time.",
  ].join("\n");
}

/** The template with the folder, address and key filled in. Pure; `secret` is the Source's key. */
export function fillSpreadsheetWorkflow(place: FolderPlace, filled: { location: string; ziffrUrl: string; secret: string; workspace: string }): string {
  const flow = structuredClone(TEMPLATES[place]) as Flow;
  const settings = flow.nodes.find((n) => n.name === "Settings")!.parameters.assignments!.assignments;
  for (const a of settings) a.value = a.name === "ziffrUrl" ? filled.ziffrUrl.replace(/\/+$/, "") : filled.location;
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
  const note = flow.nodes.find((n) => n.name === "Note")!;
  note.parameters = { content: startHere(place), height: 320, width: 520, color: 4 };
  flow.name = flowName(flow.name, { workspace: filled.workspace });
  flow.tags = flowTags("Feed", filled.workspace);
  return JSON.stringify(flow, null, 2) + "\n";
}

/** Makes the download for one of the person's Sources: checks the link first, so that a wrong one makes nothing, then
 * makes a new key (ending the one before) and writes it into the file. The caller hands the file over once and keeps it
 * nowhere. */
export async function spreadsheetWorkflow(actor: Actor, sourceId: number, place: unknown, link: unknown, ziffrUrl: string): Promise<{ fileName: string; workflow: string }> {
  if (!FOLDER_PLACES.includes(place as FolderPlace)) throw new Refused("Choose where your folder is.");
  const where = place as FolderPlace;
  const location = folderLocation(where, link);
  const workspace = await workspaceName(actor);
  const { secret } = await createSpreadsheetKey(actor, sourceId);
  return { fileName: `spreadsheet-${where}-to-ziffr.json`, workflow: fillSpreadsheetWorkflow(where, { location, ziffrUrl, secret, workspace }) };
}
