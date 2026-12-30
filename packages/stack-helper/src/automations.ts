// The stack helper's actions on automations (spec 0142, ticket #3812; GLOSSARY: Automation): export, create or overwrite,
// put back, link. What overwrites something of the person's asks first and is saved first.
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
// Read by path, not as a dependency: the build compiles these two pure files of the pack package into this one's.
import { flowReport, flowReportLines } from "../../pack/src/flow-report.js";
import { z } from "zod";
import { apiBody, differences, EXPORT_MARK, exportAutomation, changesBesideKept, fingerprint, hash, kitFlow, nameQuestion, plan, putBackChanges, type ExportFile, type Plan, type Workflow } from "./automation.js";
import { find, question, stack, unanswered, type Answer, type Context, type Question } from "./context.js";
import { inFolder, readJson, savedVersions, saveVersion, writeJson } from "./files.js";
import { AUTOMATION_KEY, readLinks, writeLinks, type Links } from "./links.js";
import { N8nError, type LiveWorkflow, type N8n } from "./n8n.js";
import { target } from "./settings.js";

/** The automations of a target. */
export async function listAutomations(ctx: Context, name: string) {
  return (await stack(ctx, name).workflows()).filter((w) => !w.isArchived).map((w) => ({ id: w.id, name: w.name, on: w.active }));
}

/** The addresses other systems call to start an automation of a target: the public webhook base where one is set. */
export async function webhookAddresses(ctx: Context, name: string, automation: string) {
  const to = target(ctx.settings, name);
  const live = await find(stack(ctx, name), automation);
  const base = (to.webhookUrl ?? to.n8nUrl ?? "").replace(/\/+$/, "");
  return live.nodes
    .filter((n) => n.type === "n8n-nodes-base.webhook" && typeof n.parameters?.path === "string")
    .map((n) => ({ node: n.name, on: live.active && n.disabled !== true, address: `${base}/webhook/${String(n.parameters?.path).replace(/^\/+/, "")}` }));
}

const fileName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "automation";
// A file name never carries what follows the " · " of a name (a Metric or Workspace, as Ziffr names a download); the key
// then keeps two automations of one template apart.
const fileFor = (name: string, key: string, original = name) =>
  `${fileName(name.split(" · ")[0]!)}${original.includes(" · ") ? `-${fileName(key).slice(0, 8)}` : ""}.json`;

// An export keeps the name it has on its stack, so the person is told before it goes anywhere else, as for a kit's flow.
const nameNote = (name: string) => (name.includes(" · ") ? ` ${nameQuestion(name, "you apply it elsewhere or publish it")}` : "");

/** Exports a development automation to a file in the work folder. */
export async function exportToFile(ctx: Context, from: string, automation: string, file?: string): Promise<Answer> {
  const api = stack(ctx, from);
  const live = await find(api, automation);
  // An automation that was itself brought over keeps its key, so it moves on as the same one.
  const key = readLinks(ctx.settings.folder, from).automations.find((a) => a.id === live.id)?.key ?? live.id;
  const exported = exportAutomation(live, key);
  const path = inFolder(ctx.settings.folder, file ?? `automations/${fileFor(live.name, key)}`);
  if (existsSync(path) && (readJson(path) as Partial<ExportFile>)?.[EXPORT_MARK] !== 1) throw new Error(`${path} exists and is not an export of the helper. Name another file.`);
  writeJson(path, exported);
  return { done: true, message: `Exported to ${path}. It holds no credential ids; typed secrets the helper recognised were taken out.${nameNote(live.name)}`, file: path, developmentSettings: exported.developmentSettings, removedSecrets: exported.removedSecrets };
}

/** Writes an export as a flow of a Starter Kit, into `<kitFolder>/flows/` named after the flow as it is
 * written there. Publishes nothing. */
export function exportToKit(ctx: Context, file: string, kitFolder: string): Answer {
  const source = inFolder(ctx.settings.folder, file);
  if ((readJson(source) as Partial<ExportFile> | null)?.[EXPORT_MARK] !== 1) throw new Error(`${source} is not an export of the helper. Export the automation first.`);
  const { key, incoming } = readAutomation(ctx, file);
  const { flow, toFill, logins, confirm } = kitFlow(incoming, [...ctx.settings.targets.values()].map((t) => t.ziffrUrl));
  const path = inFolder(ctx.settings.folder, join(kitFolder, "flows", fileFor(flow.name, key, incoming.name)));
  const there = existsSync(path) ? (readJson(path) as Record<string, unknown> | null) : null;
  if (path === source || (there && (there[EXPORT_MARK] !== undefined || !Array.isArray(there.nodes)))) throw new Error(`${path} exists and is not a kit's flow. Name another folder.`);
  writeJson(path, flow);
  return { done: true, message: `Wrote ${path}. Nothing was published. Read the file, then run “npx @ziffr/pack check-kit” on the kit's folder.${confirm.map((c) => ` ${c}`).join("")}`, file: path, toFill, logins, confirm, report: flowReportLines(flowReport(flow, basename(path))) };
}

const node = z.object({ name: z.string().min(1).max(200), type: z.string().min(1).max(200), parameters: z.record(z.string(), z.unknown()).optional(), credentials: z.record(z.string(), z.object({ id: z.string().nullish(), name: z.string() })).optional() }).loose();
const automationShape = z.object({ name: z.string().trim().min(1).max(128), nodes: z.array(node).min(1).max(500), connections: z.record(z.string(), z.unknown()), settings: z.record(z.string(), z.unknown()).optional(), key: z.string().regex(AUTOMATION_KEY).optional() }).loose();

/** An export of the helper or an n8n template file, as the workflow to write and its key. */
function readAutomation(ctx: Context, file: string): { key: string; incoming: Workflow } {
  const path = inFolder(ctx.settings.folder, file);
  const parsed = automationShape.safeParse(readJson(path));
  if (!parsed.success) throw new Error(`${path} is not an automation (${parsed.error.issues.slice(0, 5).map((i) => i.path.join(".")).join(", ")}).`);
  const data = parsed.data;
  const key = data[EXPORT_MARK] === 1 && data.key !== undefined ? data.key : `template:${fileName(basename(path, ".json"))}`;
  return { key, incoming: workflowOf(data) };
}

/** A template that did not come from a file (a claimed Feed's), as the workflow to write; null when it is none. */
export function parseAutomation(value: unknown): Workflow | null {
  const parsed = automationShape.safeParse(value);
  return parsed.success ? workflowOf(parsed.data) : null;
}

function workflowOf(data: z.infer<typeof automationShape>): Workflow {
  // Credential ids of a file are never used: only the target's own are.
  const nodes = data.nodes.map((n) => {
    const { credentials, ...rest } = n;
    return { ...rest, ...(credentials ? { credentials: Object.fromEntries(Object.entries(credentials).map(([t, c]) => [t, { name: c.name }])) } : {}) };
  });
  return { name: data.name, nodes, connections: data.connections, settings: data.settings ?? {} };
}

const report = (p: Plan) => ({ needCredentials: p.needCredentials, emptySecrets: p.emptySecrets, notes: p.notes });

/** Records in the link file which automation of the target a key is, and what was written there. */
export function remember(ctx: Context, links: Links, key: string, written: LiveWorkflow): void {
  const automations = links.automations.filter((a) => a.key !== key && a.id !== written.id);
  automations.push({ key, name: written.name.slice(0, 200), id: written.id, written: fingerprint(written) });
  writeLinks(ctx.settings.folder, { ...links, automations });
}

/** Writes over a live automation and leaves it on or off; a failure after switching it off switches it on again. */
export async function overwrite(api: N8n, live: LiveWorkflow, body: Workflow, on: boolean): Promise<{ written: LiveWorkflow; problem?: string }> {
  // n8n publishes a change to a switched-on automation at once, so one that must stay off is switched off first.
  if (live.active && !on) await api.deactivate(live.id);
  try {
    await api.update(live.id, apiBody(body));
  } catch (e) {
    if (live.active && !on) await api.activate(live.id).catch(() => undefined);
    throw e;
  }
  let written = await api.workflow(live.id);
  let problem: string | undefined;
  if (on && (!written.active || written.activeVersionId !== written.versionId)) {
    try {
      await api.activate(live.id);
    } catch (e) {
      problem = `The new version is saved but could not be switched on. ${(e as Error).message}`;
    }
    written = await api.workflow(live.id);
  }
  return { written, ...(problem ? { problem } : {}) };
}

/** Creates an automation that is not on the target yet; refuses a second one of the same name. */
async function createNew(ctx: Context, api: N8n, links: Links, key: string, incoming: Workflow, linked: boolean): Promise<Answer> {
  const sameName = linked ? [] : (await api.workflows()).filter((w) => w.name === incoming.name && !w.isArchived);
  if (sameName.length) {
    return { done: false, message: `The target already has an automation with this name. Nothing was changed: the helper makes no second copy. To overwrite that one, link it first (link_automation with key "${key}"); to keep both, rename one.`, sameName: sameName.map((w) => ({ id: w.id, name: w.name })) };
  }
  const p = plan(incoming, undefined);
  const created = await api.create(apiBody(p.body));
  const written = await api.workflow(created.id);
  remember(ctx, links, key, written);
  const gone = linked ? "The one made before is no longer there. " : "";
  return { done: true, message: `${gone}Created "${written.name}", switched off. Check it, then switch it on in n8n.`, id: written.id, created: true, on: false, ...report(p) };
}

/** The questions an overwrite has to ask: a change made by hand, and a kept sign-in that would go somewhere else. */
function overwriteQuestions(to: string, live: LiveWorkflow, p: Plan, written: string | undefined): Question[] {
  const before = fingerprint(live);
  const changed = before !== fingerprint(p.body);
  const questions: Question[] = [];
  if (changed && written !== before) {
    const why = written ? "was changed by hand since the helper wrote it" : "was not written by the helper";
    questions.push(question("changedByHand", `"${live.name}" on "${to}" ${why}. Overwrite it? These would change (on the target -> new):`, differences(live, p.body), [to, live.id, before, fingerprint(p.body)]));
  }
  const lines = changesBesideKept(p, live);
  if (lines.length) {
    questions.push(question("besideKept", `"${to}" keeps its sign-ins and Settings values, and the new version works differently: it could send them somewhere else. Allow it?`, lines, [to, live.id, lines, hash(p.body)]));
  }
  return questions;
}

/** Creates the automation on the target, switched off, or overwrites the one made before (export or template file). */
export async function applyAutomation(ctx: Context, to: string, file: string): Promise<Answer> {
  const { incoming } = readAutomation(ctx, file);
  const answer = await applyRead(ctx, to, file);
  return { ...answer, message: `${answer.message ?? ""}${nameNote(incoming.name)}`, report: flowReportLines(flowReport(incoming, basename(file))) };
}

/** The writing itself; `applyAutomation` adds the fixed-rule report of the file to its answer. */
async function applyRead(ctx: Context, to: string, file: string): Promise<Answer> {
  const api = stack(ctx, to);
  const { key, incoming } = readAutomation(ctx, file);
  const links = readLinks(ctx.settings.folder, to);
  const link = links.automations.find((a) => a.key === key);
  const live = link
    ? await api.workflow(link.id).catch((e: unknown) => {
        if (e instanceof N8nError && e.status === 404) return undefined;
        throw e;
      })
    : undefined;
  if (live?.isArchived) throw new Error(`The automation "${live.name}" is archived on the target. Unarchive it in n8n first.`);
  if (!live) return createNew(ctx, api, links, key, incoming, link !== undefined);

  const p = plan(incoming, live);
  const open = await unanswered(ctx, overwriteQuestions(to, live, p, link?.written));
  if (open) return open;

  const saved = saveVersion(ctx.settings.home, to, live.id, live);
  const stayOff = p.needCredentials.length > 0 || p.emptySecrets.length > 0;
  const { written, problem } = await overwrite(api, live, p.body, live.active && !stayOff);
  remember(ctx, links, key, written);
  const why = live.active && stayOff ? " It was on and is now off: it needs what is listed below first." : "";
  return { done: true, message: `Overwrote "${written.name}" (${written.active ? "on" : "off"}).${why} The version before was saved; put_back_automation returns to it.${problem ? ` ${problem}` : ""}`, id: written.id, created: false, on: written.active, saved, ...report(p) };
}

/** The versions saved of an automation, newest first. */
export async function listSaved(ctx: Context, on: string, automation: string) {
  const live = await find(stack(ctx, on), automation);
  return { id: live.id, name: live.name, versions: savedVersions(ctx.settings.home, target(ctx.settings, on).name, live.id) };
}

/** Puts a saved version back, the newest one unless one is named; what is there now is saved first. */
export async function putBack(ctx: Context, on: string, automation: string, version?: string): Promise<Answer> {
  const api = stack(ctx, on);
  const live = await find(api, automation);
  const versions = savedVersions(ctx.settings.home, on, live.id);
  const chosen = version ?? versions[0];
  if (!chosen || !versions.includes(chosen)) return { done: false, message: "There is no such saved version.", versions };
  const before = readJson(join(ctx.settings.home, "backups", on, live.id, `${chosen}.json`)) as LiveWorkflow;
  const links = readLinks(ctx.settings.folder, on);
  const link = links.automations.find((a) => a.id === live.id);
  const byHand = link?.written === fingerprint(live) ? "" : " It was changed by hand since the helper wrote it, or the helper did not write it.";
  // The code stands for both versions whole, on or off included.
  const about = [on, live.id, chosen, hash([apiBody(live), live.active]), hash([apiBody(before), before.active])];
  const open = await unanswered(ctx, [question("putBack", `Put the saved version of ${chosen} back on "${live.name}" on "${on}"?${byHand} These would change (on the target -> saved):`, putBackChanges(live, before), about)]);
  if (open) return open;
  const saved = saveVersion(ctx.settings.home, on, live.id, live);
  const { written, problem } = await overwrite(api, live, before, before.active);
  if (link) remember(ctx, links, link.key, written);
  return { done: true, message: `Put back the version of ${chosen} (${written.active ? "on" : "off"}).${problem ? ` ${problem}` : ""}`, id: written.id, on: written.active, saved };
}

/** Says which automation of the target a key is, for one made by hand before. */
export async function linkAutomation(ctx: Context, on: string, key: string, automation: string): Promise<Answer> {
  if (!AUTOMATION_KEY.test(key)) throw new Error("That is not an automation's key.");
  const live = await find(stack(ctx, on), automation);
  const links = readLinks(ctx.settings.folder, on);
  const automations = links.automations.filter((a) => a.key !== key && a.id !== live.id);
  automations.push({ key, name: live.name.slice(0, 200), id: live.id });
  writeLinks(ctx.settings.folder, { ...links, automations });
  return { done: true, message: `Linked. The next apply of "${key}" shows the differences and asks before it overwrites "${live.name}".` };
}

/** Sets links of Metrics and Feeds in a target's link file; an entry with the same `from` or name replaces the old one. */
export function setLinks(ctx: Context, on: string, change: { metrics?: Links["metrics"]; feeds?: Links["feeds"] }): Answer {
  const links = readLinks(ctx.settings.folder, target(ctx.settings, on).name);
  const metrics = [...links.metrics.filter((m) => !change.metrics?.some((c) => c.from === m.from)), ...(change.metrics ?? [])];
  const feeds = [...links.feeds.filter((f) => !change.feeds?.some((c) => c.name === f.name)), ...(change.feeds ?? [])];
  writeLinks(ctx.settings.folder, { ...links, metrics, feeds });
  return { done: true, message: "Link file written." };
}

/** A target's link file. */
export function getLinks(ctx: Context, on: string): Links {
  return readLinks(ctx.settings.folder, target(ctx.settings, on).name);
}
