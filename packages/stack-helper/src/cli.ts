#!/usr/bin/env node
// The `ziffr-stack-helper` command (spec 0142, ticket #3812): `mcp` runs the MCP server over stdio, every other command is
// one of its actions, so a developer can script it or use no assistant at all. Secrets are typed at the helper's own
// prompt (not shown) or read from a file; they are never arguments.
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as definitions from "./definitions.js";
import * as automations from "./automations.js";
import type { Context, Question } from "./context.js";
import * as credentials from "./credentials.js";
import { feedClaims } from "./feeds.js";
import { createServer } from "./server.js";
import { readSettings } from "./settings.js";

const HELP = `ziffr-stack-helper: move automations and definitions between stacks

  mcp                                                  run the MCP server (for an assistant)
  targets                                              the stacks in the settings
  list <target>                                        its automations
  export <target> <automation> [--file f.json]         write one to a file, without secrets
  kit <file.json> <kit-folder>                         write an export as a Starter Kit's flow
  apply <target> <file.json>                           create it there, or overwrite the one made before
  import <target> <template.json>                      the same for an n8n template file
  versions <target> <automation>                       the saved versions
  put-back <target> <automation> [--version v]         return to a saved version
  link <target> <key> <automation>                     say which one on the target a key is
  links <target>                                       the link file
  link-metric <target> <from-slug> <to-slug>           record which Metric is which
  feed connect <target>                                set up a Feed you confirm in Ziffr (at a terminal)
  webhooks <target> <automation>                       the addresses that start it
  compare <from> <to> [--new slug]...                  what differs between two Ziffr Workspaces
  apply-definitions <from> <to> [--new slug]...        write that to <to>, after your yes
  credential list <target>
  credential fields <target> <type>
  credential create <target> <name> [--secrets-file f]
  credential use <target> <automation> <node> <credential>
  credential delete <target> <credential>

  --yes <code>   for a person: answer a question shown earlier with yes (without a terminal)`;

/** One line typed at the terminal; `hidden` shows nothing of it, `signal` stops waiting for it. */
function prompt(label: string, hidden = false, signal?: AbortSignal): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((done) => {
    signal?.addEventListener("abort", () => {
      lines.close();
      process.stdout.write("\n");
      done("");
    }, { once: true });
    lines.question(label, { ...(signal ? { signal } : {}) }, (answer) => {
      lines.close();
      if (hidden) process.stdout.write("\n");
      done(answer.trim());
    });
    if (hidden) (lines as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
  });
}

async function typedSecrets(ctx: Context, target: string): Promise<credentials.Secrets> {
  if (!process.stdin.isTTY) throw new Error("No terminal to ask at: give --secrets-file.");
  const type = await prompt("Credential type (as n8n names it, such as httpHeaderAuth): ");
  const data: Record<string, string | number | boolean> = {};
  for (const field of await credentials.credentialFields(ctx, target, type)) {
    if (field.name === "allowedHttpRequestDomains" || field.name === "allowedDomains") continue;
    const value = await prompt(`${field.name}${field.choices ? ` (${field.choices.join("/")})` : ""} (Enter to leave out, not shown): `, true);
    if (value) data[field.name] = field.type === "number" ? Number(value) : field.type === "boolean" ? value === "true" : value;
  }
  const hosts = (await prompt("Hosts it may be sent to, comma separated (Enter: not limited): ")).split(",").map((h) => h.trim()).filter(Boolean);
  return credentials.secretsShape.parse({ type, data, ...(hosts.length ? { allowedHosts: hosts } : {}) });
}

/** The whole claim in one run, so the verifier is never written anywhere. */
async function connectFeed(ctx: Context, target: string) {
  if (!process.stdin.isTTY) throw new Error("Claiming a Feed needs a terminal: the person runs this themselves.");
  const claims = feedClaims();
  try {
    const prepared = await claims.prepare(ctx, target);
    console.log(`Propose the Feed in Ziffr (your assistant's propose_feed tool, or POST /api/v1/feed-proposals) with\n  code_challenge ${String(prepared.codeChallenge)}\n  return_port ${String(prepared.returnPort)}`);
    const proposal = Number(await prompt("Proposal number (the end of the address Ziffr answers with): "));
    for (let tries = 0; ; tries++) {
      const answer = await claims.claim(ctx, target, proposal, { waitMs: 10 * 60_000, note: (text) => console.log(text), typed: (signal) => prompt("Confirm in the browser. If it does not come back by itself, type the code here: ", false, signal) });
      if (!answer.again || tries >= 4) return answer;
      console.log(answer.message);
    }
  } finally {
    claims.close();
  }
}

type Flags = { file?: string; version?: string; "secrets-file"?: string; yes?: string[]; new?: string[] };
type Command = (ctx: Context, arg: (i: number) => string, flags: Flags) => unknown;

const COMMANDS: Record<string, Command> = {
  targets: (ctx) => [...ctx.settings.targets.values()].map((t) => ({ name: t.name, n8nUrl: t.n8nUrl, ziffrUrl: t.ziffrUrl, workspaceId: t.workspaceId })),
  list: (ctx, arg) => automations.listAutomations(ctx, arg(0)),
  export: (ctx, arg, flags) => automations.exportToFile(ctx, arg(0), arg(1), flags.file),
  kit: (ctx, arg) => automations.exportToKit(ctx, arg(0), arg(1)),
  apply: (ctx, arg) => automations.applyAutomation(ctx, arg(0), arg(1)),
  import: (ctx, arg) => automations.applyAutomation(ctx, arg(0), arg(1)),
  versions: (ctx, arg) => automations.listSaved(ctx, arg(0), arg(1)),
  "put-back": (ctx, arg, flags) => automations.putBack(ctx, arg(0), arg(1), flags.version),
  link: (ctx, arg) => automations.linkAutomation(ctx, arg(0), arg(1), arg(2)),
  links: (ctx, arg) => automations.getLinks(ctx, arg(0)),
  "link-metric": (ctx, arg) => automations.setLinks(ctx, arg(0), { metrics: [{ from: arg(1), to: arg(2) }] }),
  compare: (ctx, arg, flags) => definitions.compare(ctx, arg(0), arg(1), { asNew: flags.new ?? [] }),
  "apply-definitions": (ctx, arg, flags) => definitions.applyDefinitions(ctx, arg(0), arg(1), { asNew: flags.new ?? [] }),
  "feed connect": (ctx, arg) => connectFeed(ctx, arg(0)),
  webhooks: (ctx, arg) => automations.webhookAddresses(ctx, arg(0), arg(1)),
  "credential list": (ctx, arg) => credentials.listCredentials(ctx, arg(0)),
  "credential fields": (ctx, arg) => credentials.credentialFields(ctx, arg(0), arg(1)),
  "credential create": async (ctx, arg, flags) => {
    const file = flags["secrets-file"];
    return credentials.createCredential(ctx, arg(0), arg(1), file ? credentials.readSecretsFile(file) : await typedSecrets(ctx, arg(0)));
  },
  "credential use": (ctx, arg) => credentials.useCredential(ctx, arg(0), arg(1), arg(2), arg(3)),
  "credential delete": (ctx, arg) => credentials.deleteCredential(ctx, arg(0), arg(1)),
};

/** At a terminal the helper asks itself; elsewhere the question comes back with its code for `--yes`. */
function context(flags: Flags): Context {
  const ask = async (q: Question) => flags.yes?.includes(q.code) || /^y(es)?$/i.test(await prompt(`${[q.text, ...q.lines].join("\n  ")}\nType y to say yes: `));
  return { settings: readSettings(), byCode: true, ...(flags.yes ? { yes: flags.yes } : {}), ...(process.stdin.isTTY ? { ask } : {}) };
}

async function run(words: string[], flags: Flags): Promise<unknown> {
  const name = words[0] === "credential" || words[0] === "feed" ? words.slice(0, 2).join(" ") : words[0]!;
  const rest = words.slice(name.split(" ").length);
  const command = COMMANDS[name];
  if (!command) throw new Error(`Unknown command.\n\n${HELP}`);
  return command(context(flags), (i) => {
    const value = rest[i];
    if (value === undefined) throw new Error(`Something is missing.\n\n${HELP}`);
    return value;
  }, flags);
}

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { help: { type: "boolean" }, file: { type: "string" }, version: { type: "string" }, "secrets-file": { type: "string" }, yes: { type: "string", multiple: true }, new: { type: "string", multiple: true } } });
  if (values.help || positionals.length === 0) console.log(HELP);
  else if (positionals[0] === "mcp") await createServer().connect(new StdioServerTransport());
  else {
    const answer = await run(positionals, values);
    console.log(JSON.stringify(answer, null, 2));
    if ((answer as { done?: boolean }).done === false) process.exitCode = 2;
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
