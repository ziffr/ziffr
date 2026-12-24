// The command whoever holds the server runs inside the app container to set up Ziffr operations (GLOSSARY: Installation,
// Installation Admin, Usage Feed): `docker compose exec app node docker/usage-setup.mjs --admin <email>`. Bundled into
// docker/usage-setup.mjs by the image build. One JSON object goes to stdout; it holds no secret.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkUsageFill, setUpOwnZiffr, OWN_WORKSPACE_NAME, type CallJob, type UsageSetUpRequest, type UsageSetUpResult } from "./usage-server-set-up";

/** The words shown for a wrong call. */
export const USAGE = `Usage: node docker/usage-setup.mjs --admin <email> [--workspace-name "${OWN_WORKSPACE_NAME}"] [--check]
--admin is an Installation Admin's address. --check also runs the nightly job now and proves it fills the set-up.`;

/** A wrong call: exit 2 with the usage. */
export class Usage extends Error {}

/** Reads the arguments. */
export function parseArgs(args: string[]): UsageSetUpRequest & { check: boolean } {
  const values: Record<string, string> = {};
  let check = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--check") check = true;
    else if (a === "--admin" || a === "--workspace-name") {
      const v = args[++i];
      if (a in values || v === undefined || v.startsWith("--")) throw new Usage(`${a} needs one value.`);
      values[a] = v;
    } else throw new Usage(`Unknown argument ${a}.`);
  }
  if (!values["--admin"]) throw new Usage("--admin <email> is needed.");
  return { admin: values["--admin"], workspaceName: values["--workspace-name"], check };
}

// The app in this container, as the clock calls it.
const callOverHttp: CallJob = async () => (await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/jobs/usage-rollup`, {
  method: "POST", headers: { authorization: `Bearer ${process.env.ZIFFR_JOB_SECRET ?? ""}` }, signal: AbortSignal.timeout(10 * 60_000),
})).status;

/** Runs the command and returns the exit code; `print` gets the one JSON line. */
export async function run(args: string[], print: (line: string) => void, call: CallJob = callOverHttp): Promise<number> {
  const req = parseArgs(args);
  const out: UsageSetUpResult = {};
  try {
    const actor = await setUpOwnZiffr(req, out);
    if (req.check) out.check = await checkUsageFill(actor, call);
  } finally {
    if (Object.keys(out).length) print(JSON.stringify(out));
  }
  return out.check && !out.check.ok ? 1 : 0;
}

// `docker compose exec` skips the image's entrypoint, so the settings docker/init.mjs wrote are loaded by running through it once.
function throughEntrypoint(): number | null {
  const entry = "/app/docker/entrypoint.sh";
  if (process.env.SUPABASE_URL || !existsSync(entry)) return null;
  const child = spawnSync(entry, [process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit" });
  return child.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const done = throughEntrypoint();
  if (done !== null) process.exit(done);
  run(process.argv.slice(2), (line) => console.log(line)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e instanceof Usage ? `${e.message}\n${USAGE}` : (e as Error).message);
      process.exit(e instanceof Usage ? 2 : 1);
    },
  );
}
