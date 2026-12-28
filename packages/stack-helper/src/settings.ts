// The stack helper's own settings (spec 0142, ticket #3812; GLOSSARY: Automation): which stacks it knows, where their n8n
// is and the key to it, and which Ziffr Workspace they belong to. They come from the environment the assistant was set up with, or from a settings file in the
// helper's home folder, and never from a tool argument: a tool call only names a target.
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import { safeBaseUrl } from "./net.js";

/** A target's name, as tool calls and commands give it: it is also a folder and file name. */
const TARGET_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** One stack: its n8n and the key to it, its Ziffr with an Access Key (to move definitions) and Workspace (where Feeds are claimed), and behind a tunnel its webhook address. */
export type Target = { name: string; n8nUrl?: string; n8nApiKey?: string; ziffrUrl?: string; ziffrApiKey?: string; workspaceId?: string; webhookUrl?: string };

/** Everything the helper was told: its two folders and its targets. */
export type Settings = { home: string; folder: string; targets: Map<string, Target> };

const fileShape = z.object({
  folder: z.string().optional(),
  targets: z.record(z.string().regex(TARGET_NAME), z.object({ n8nUrl: z.string().optional(), n8nApiKey: z.string().optional(), ziffrUrl: z.string().optional(), ziffrApiKey: z.string().optional(), workspaceId: z.string().max(80).optional(), webhookUrl: z.string().optional() }).strict()).optional(),
}).strict();

/** Refuses a file that holds secrets and that other users of this machine may read (not checked on Windows). */
export function assertPrivate(path: string): void {
  if (process.platform !== "win32" && (statSync(path).mode & 0o077) !== 0) {
    throw new Error(`${path} can be read by other users of this machine. Run: chmod 600 ${path}`);
  }
}

function readSettingsFile(path: string): z.infer<typeof fileShape> {
  if (!existsSync(path)) return {};
  assertPrivate(path);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    // The parser's message quotes the file, which holds keys.
    throw new Error(`${path} is not JSON.`);
  }
  const parsed = fileShape.safeParse(raw);
  if (!parsed.success) throw new Error(`${path} does not have the shape the README describes (${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}).`);
  return parsed.data;
}

/** Reads the settings: the file `settings.json` in the home folder, then the environment, which wins. */
export function readSettings(env: Record<string, string | undefined> = process.env): Settings {
  const home = resolve(env.ZIFFR_STACK_HELPER_HOME || join(homedir(), ".ziffr-stack-helper"));
  const file = readSettingsFile(join(home, "settings.json"));
  const raw = new Map<string, Omit<Target, "name">>(Object.entries(file.targets ?? {}));
  const fields = { N8N_URL: "n8nUrl", N8N_API_KEY: "n8nApiKey", ZIFFR_URL: "ziffrUrl", ZIFFR_API_KEY: "ziffrApiKey", WORKSPACE_ID: "workspaceId", WEBHOOK_URL: "webhookUrl" } as const;
  for (const [key, value] of Object.entries(env)) {
    const match = /^ZIFFR_STACK_(?!HELPER_)([A-Z0-9_]+?)_(N8N_URL|N8N_API_KEY|ZIFFR_URL|ZIFFR_API_KEY|WORKSPACE_ID|WEBHOOK_URL)$/.exec(key);
    if (!match || !value) continue;
    const name = match[1]!.toLowerCase().replaceAll("_", "-");
    raw.set(name, { ...raw.get(name), [fields[match[2] as keyof typeof fields]]: value });
  }
  const targets = new Map<string, Target>();
  for (const [name, t] of raw) {
    const n8n = Boolean(t.n8nUrl && t.n8nApiKey);
    if (!TARGET_NAME.test(name) || Boolean(t.n8nUrl) !== Boolean(t.n8nApiKey)) throw new Error(`The target "${name}" needs both the n8n address and the n8n API key.`);
    if (t.ziffrApiKey && !t.ziffrUrl) throw new Error(`The target "${name}" has a Ziffr Access Key and no Ziffr address.`);
    if (!n8n && !(t.ziffrUrl && t.ziffrApiKey)) throw new Error(`The target "${name}" needs the n8n address and API key, or the Ziffr address and Access Key.`);
    targets.set(name, {
      name,
      ...(n8n ? { n8nUrl: safeBaseUrl(t.n8nUrl!), n8nApiKey: t.n8nApiKey! } : {}),
      ...(t.ziffrUrl ? { ziffrUrl: safeBaseUrl(t.ziffrUrl) } : {}),
      ...(t.ziffrApiKey ? { ziffrApiKey: t.ziffrApiKey } : {}),
      ...(t.workspaceId ? { workspaceId: t.workspaceId.trim().toLowerCase() } : {}),
      ...(t.webhookUrl ? { webhookUrl: safeBaseUrl(t.webhookUrl) } : {}),
    });
  }
  return { home, folder: resolve(env.ZIFFR_STACK_HELPER_FOLDER || file.folder || process.cwd()), targets };
}

/** The target of a name, or an error that says which there are. */
export function target(settings: Settings, name: string): Target {
  const found = settings.targets.get(name);
  if (!found) throw new Error(`No target "${name.slice(0, 40)}" in the helper's settings. Known: ${[...settings.targets.keys()].join(", ") || "none"}.`);
  return found;
}
