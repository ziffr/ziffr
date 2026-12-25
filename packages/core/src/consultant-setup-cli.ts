// The server command for a consultant (GLOSSARY: Installation, Access Key): `node docker/consultant-setup.mjs add|remove`.
// It prints one JSON line; with `add` that line holds the new key's secret, so whoever runs it must not log it.
import { addConsultant, removeConsultant } from "./consultant-setup";
import { readArgs, runIfMain, Usage } from "./server-cli";

/** How the command is called. */
export const USAGE = `Usage: node docker/consultant-setup.mjs add --admin <email> --email <email> [--role admin|member] [--workspace-name <name or id>]
       node docker/consultant-setup.mjs remove --admin <email> --email <email>`;

/** Reads the arguments; throws `Usage` for a wrong call. */
export function parseArgs(args: string[]) {
  const [action, ...rest] = args;
  if (action !== "add" && action !== "remove") throw new Usage("Say add or remove.");
  const { values } = readArgs(rest, ["--admin", "--email", "--role", "--workspace-name"], []);
  if (!values["--admin"] || !values["--email"]) throw new Usage("--admin and --email are needed.");
  return { action, admin: values["--admin"], email: values["--email"], role: values["--role"] as "admin" | "member" | undefined, workspaceName: values["--workspace-name"] };
}

/** Runs the command and prints its result; 1 when something is left for a person to do. */
export async function run(args: string[], print: (line: string) => void): Promise<number> {
  const { action, ...req } = parseArgs(args);
  if (action === "add") {
    print(JSON.stringify(await addConsultant(req)));
    return 0;
  }
  const out = await removeConsultant(req);
  print(JSON.stringify(out));
  return out.left.length ? 1 : 0;
}

runIfMain(import.meta.url, USAGE, run);
