#!/usr/bin/env node
// The Showcase kit's command (GLOSSARY: Showcase File, Showcase Key): `pnpm showcase check <folder>` prints what is wrong with each
// mistake's line and ends with 1 (see run.ts); `status`, `list`, `push`, `apply`, `verify`, `reset`, `teardown`, `extend` and `link`
// talk to a Showcase service with a Showcase Key (see remote.ts), as do the wrappers `run` and `doctor`; `new` makes a folder offline. `--local` keeps the old mode that builds on this machine.
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { REMOTE_COMMANDS, runRemote, type RemoteDeps } from "./remote.js";
import { run } from "./run.js";
import { runSkill } from "./skill-cmd.js";

const args = process.argv.slice(2);

/** Reads the key from the terminal without echoing it. */
function promptKey(): Promise<string> {
  let muted = false;
  const output = new Writable({ write(chunk, _enc, done) { if (!muted) process.stderr.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question("Showcase Key (not shown): ", (answer) => { rl.close(); process.stderr.write("\n"); resolve(answer); });
    muted = true;
  });
}

const tty = process.stderr.isTTY === true;
const deps: RemoteDeps = {
  fetch: globalThis.fetch,
  env: process.env,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  ...(process.stdin.isTTY ? { promptKey } : {}),
  progress: (line) => process.stderr.write(tty ? `\r\x1b[K${line}` : `${line}\n`),
  now: () => Date.now(),
  checkMode: process.platform !== "win32",
};

if (args[0] === "skill") {
  const r = await runSkill(args.slice(1), deps, process.cwd());
  for (const line of r.notes) console.error(line);
  for (const line of r.out) (r.code === 0 ? console.log : console.error)(line);
  process.exit(r.code);
}
if (REMOTE_COMMANDS.includes(args[0] as (typeof REMOTE_COMMANDS)[number]) && !args.includes("--local")) {
  const { out, code } = await runRemote(args, deps);
  if (tty) process.stderr.write("\r\x1b[K");
  for (const line of out) (code === 0 ? console.log : console.error)(line);
  process.exit(code);
}
const { out, code } = run(args.filter((a) => a !== "--local"));
for (const line of out) (code === 0 ? console.log : console.error)(line);
process.exit(code);
