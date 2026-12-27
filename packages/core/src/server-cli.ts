// What the commands whoever holds the server runs inside the app container have in common (GLOSSARY: Installation,
// Installation Admin): reading their arguments, loading the container's settings and ending with the right exit code.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

/** A wrong call: exit 2 with the usage. */
export class Usage extends Error {}

/** Splits the arguments into the options that take one value and the switches. */
export function readArgs(args: string[], valued: string[], switches: string[]): { values: Record<string, string>; flags: Set<string> } {
  const values: Record<string, string> = {};
  const flags = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (switches.includes(a)) flags.add(a);
    else if (valued.includes(a)) {
      const v = args[++i];
      if (a in values || v === undefined || v.startsWith("--")) throw new Usage(`${a} needs one value.`);
      values[a] = v;
    } else throw new Usage(`Unknown argument ${a}.`);
  }
  return { values, flags };
}

// `docker compose exec` skips the image's entrypoint, so the settings docker/init.mjs wrote are loaded by running through it once.
function throughEntrypoint(moduleUrl: string): number | null {
  const entry = "/app/docker/entrypoint.sh";
  if (process.env.SUPABASE_URL || !existsSync(entry)) return null;
  const child = spawnSync(entry, [process.execPath, fileURLToPath(moduleUrl), ...process.argv.slice(2)], { stdio: "inherit" });
  return child.status ?? 1;
}

/** Runs the command if `moduleUrl` (the caller's `import.meta.url`) is the file Node was started with, and exits. */
export function runIfMain(moduleUrl: string, usage: string, run: (args: string[], print: (line: string) => void) => Promise<number>): void {
  if (!process.argv[1] || moduleUrl !== pathToFileURL(process.argv[1]).href) return;
  const done = throughEntrypoint(moduleUrl);
  if (done !== null) process.exit(done);
  run(process.argv.slice(2), (line) => console.log(line)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e instanceof Usage ? `${e.message}\n${usage}` : (e as Error).message);
      process.exit(e instanceof Usage ? 2 : 1);
    },
  );
}
