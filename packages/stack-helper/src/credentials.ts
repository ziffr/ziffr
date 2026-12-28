// The stack helper's actions on n8n credentials (spec 0142, ticket #3812). A secret comes from a file the person wrote or
// from the command line's hidden prompt, never from a tool argument, and no answer holds one.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fingerprint, isSettings, neededCredentials, shown } from "./automation.js";
import { overwrite, remember } from "./automations.js";
import { find, findCredential, question, stack, unanswered, type Answer, type Context } from "./context.js";
import { redact } from "./redact.js";
import { readJson, saveVersion } from "./files.js";
import { readLinks } from "./links.js";
import { assertId } from "./n8n.js";
import { assertPrivate } from "./settings.js";

/** The credentials of a target: names and types, never their content. */
export async function listCredentials(ctx: Context, name: string) {
  return stack(ctx, name).credentials();
}

/** The fields of a credential type, so a person knows what to write into a secrets file. */
export async function credentialFields(ctx: Context, on: string, type: string) {
  const schema = await stack(ctx, on).credentialSchema(type);
  return Object.entries(schema.properties ?? {}).filter(([, p]) => p.type !== "notice").map(([name, p]) => ({ name, type: p.type, ...(p.enum ? { choices: p.enum } : {}), required: schema.required?.includes(name) ?? false }));
}

/** A credential as the person writes it: its type, its fields and the hosts it may be sent to. */
export const secretsShape = z.object({
  type: z.string().regex(/^[A-Za-z0-9]{1,100}$/),
  data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  allowedHosts: z.array(z.string().regex(/^(\*\.)?[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/)).min(1).max(20).optional(),
}).strict();

/** A credential as the person wrote it. */
export type Secrets = z.infer<typeof secretsShape>;

/** A secrets file at any path, for the command line. The error names fields, never their content. */
export function readSecretsFile(path: string): Secrets {
  const parsed = secretsShape.safeParse(readJson(path));
  if (!parsed.success) throw new Error(`${path} does not have the shape {"type", "data", "allowedHosts"} (${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}).`);
  return parsed.data;
}

/** Reads `secrets/<name>.json` of the helper's home folder: the only secrets file a tool call can name. */
export function readSecrets(ctx: Context, name: string): Secrets {
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(name)) throw new Error("A secrets file is named by letters, digits, - and _, without folder or ending.");
  const path = join(ctx.settings.home, "secrets", `${name}.json`);
  if (!existsSync(path)) {
    throw new Error(`There is no ${path}. The person creates it (chmod 600) as {"type": "...", "data": {...}, "allowedHosts": ["..."]}, or runs: ziffr-stack-helper credential create <target> <name>. Secrets are never typed into the chat.`);
  }
  assertPrivate(path);
  return readSecretsFile(path);
}

/** Creates a credential on the target from what the person wrote; answers its id, never its content. */
export async function createCredential(ctx: Context, on: string, name: string, secrets: Secrets): Promise<Answer> {
  const api = stack(ctx, on);
  const taken = (await api.credentials()).find((c) => c.name === name && c.type === secrets.type);
  if (taken) return { done: false, message: "The target already has a credential of this name and type. Nothing was made.", id: taken.id };
  const fields = (await api.credentialSchema(secrets.type)).properties ?? {};
  const limitable = "allowedHttpRequestDomains" in fields;
  if (secrets.allowedHosts && !limitable) throw new Error("This credential type cannot be limited to hosts in n8n. Leave allowedHosts out.");
  const limit = secrets.allowedHosts ? { allowedHttpRequestDomains: "domains", allowedDomains: secrets.allowedHosts.join(",") } : {};
  const made = await api.createCredential({ name, type: secrets.type, data: { ...secrets.data, ...limit } });
  const advice = !secrets.allowedHosts && limitable ? " It may be sent to any host; allowedHosts in the secrets file limits it." : "";
  return { done: true, message: `Created the credential "${made.name}".${advice} Delete the secrets file now, if one was used.`, id: made.id, type: made.type };
}

/** Deletes a credential after a yes, saying which automations use it. */
export async function deleteCredential(ctx: Context, on: string, credential: string): Promise<Answer> {
  const api = stack(ctx, on);
  const found = await findCredential(api, credential);
  const users = (await api.workflows()).filter((w) => w.nodes.some((n) => Object.values(n.credentials ?? {}).some((c) => c.id === found.id)));
  const lines = users.map((w) => `Used by "${w.name}" (${w.active ? "on" : "off"})`);
  const open = await unanswered(ctx, [question("delete", `Delete the credential "${found.name}" on "${on}"? This cannot be undone.`, lines, [on, found.id, lines])]);
  if (open) return open;
  await api.deleteCredential(assertId(found.id));
  return { done: true, message: `Deleted the credential "${found.name}".` };
}

/** Gives a node of a target's automation one of the target's credentials, after a yes that names where the node sends. */
export async function useCredential(ctx: Context, on: string, automation: string, nodeName: string, credential: string): Promise<Answer> {
  const api = stack(ctx, on);
  const live = await find(api, automation);
  const found = await findCredential(api, credential);
  const chosen = live.nodes.find((n) => n.name === nodeName);
  if (!chosen) throw new Error(`No node of that name. Nodes: ${live.nodes.map((n) => n.name).join(", ").slice(0, 500)}`);
  const needs = neededCredentials(chosen);
  if (needs.length && !needs.includes(found.type)) throw new Error(`This node takes ${needs.join(" or ")}, not ${found.type}.`);
  const sends = [`Node type: ${chosen.type}`, `Its parameters: ${shown(redact(chosen.parameters ?? {}).value)}`, ...live.nodes.filter(isSettings).map((n) => `${n.name}: ${shown(redact(n.parameters ?? {}).value)}`)];
  const open = await unanswered(ctx, [question("attach", `Let "${chosen.name}" of "${live.name}" on "${on}" use the credential "${found.name}"?`, sends, [on, live.id, fingerprint(live), chosen.name, found.id, sends])]);
  if (open) return open;
  const links = readLinks(ctx.settings.folder, on);
  const link = links.automations.find((a) => a.id === live.id);
  saveVersion(ctx.settings.home, on, live.id, live);
  const nodes = live.nodes.map((n) => (n === chosen ? { ...n, credentials: { ...n.credentials, [found.type]: { id: found.id, name: found.name } } } : n));
  const { written, problem } = await overwrite(api, live, { ...live, nodes }, live.active);
  // What was changed by hand before stays seen as such.
  if (link && link.written === fingerprint(live)) remember(ctx, links, link.key, written);
  return { done: true, message: `"${chosen.name}" now uses "${found.name}". The automation is ${written.active ? "on" : "off"}.${problem ? ` ${problem}` : ""}` };
}
