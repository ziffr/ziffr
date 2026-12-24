// The command whoever holds the server runs inside the app container to set up Ziffr operations (GLOSSARY: Installation,
// Installation Admin, Usage Feed): `docker compose exec app node docker/usage-setup.mjs --admin <email>`. Bundled into
// docker/usage-setup.mjs by the image build. One JSON object goes to stdout; it holds no secret.
import { checkUsageFill, setUpOwnZiffr, OWN_WORKSPACE_NAME, type CallJob, type UsageSetUpRequest, type UsageSetUpResult } from "./usage-server-set-up";
import { readArgs, runIfMain, Usage } from "./server-cli";

/** The words shown for a wrong call. */
export const USAGE = `Usage: node docker/usage-setup.mjs --admin <email> [--workspace-name "${OWN_WORKSPACE_NAME}"] [--check]
--admin is an Installation Admin's address. --check also runs the nightly job now and proves it fills the set-up.`;

export { Usage };

/** Reads the arguments. */
export function parseArgs(args: string[]): UsageSetUpRequest & { check: boolean } {
  const { values, flags } = readArgs(args, ["--admin", "--workspace-name"], ["--check"]);
  if (!values["--admin"]) throw new Usage("--admin <email> is needed.");
  return { admin: values["--admin"], workspaceName: values["--workspace-name"], check: flags.has("--check") };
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

runIfMain(import.meta.url, USAGE, run);
