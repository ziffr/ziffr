// The server command for a consultant (GLOSSARY: Installation, Workspace, Access Key): `node docker/consultant-setup.mjs add|remove`.
// It prints one JSON line; with `add` and `workspace` that line holds new keys' secrets, so whoever runs it must not log it.
import { addConsultant, addConsultantWorkspace, consultantWorkspaces, removeConsultant } from "./consultant-setup";
import { readArgs, runIfMain, Usage } from "./server-cli";

/** How the command is called. */
export const USAGE = `Usage: node docker/consultant-setup.mjs add --admin <email> --email <email> [--role admin|member] [--workspace-name <name or id>]...
       node docker/consultant-setup.mjs workspace --admin <email> --email <email> --name <name>
       node docker/consultant-setup.mjs remove --admin <email> --email <email> [--person <id>]
       node docker/consultant-setup.mjs workspaces --admin <email>`;

/** Reads the arguments; throws `Usage` for a wrong call. */
export function parseArgs(args: string[]) {
  const [action, ...rest] = args;
  if (action !== "add" && action !== "workspace" && action !== "remove" && action !== "workspaces") throw new Usage("Say add, workspace, remove or workspaces.");
  // --workspace-name may be given several times; the other values once.
  const workspaceNames: string[] = [];
  const single: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] !== "--workspace-name") single.push(rest[i]);
    else if (rest[i + 1] === undefined || rest[i + 1].startsWith("--")) throw new Usage("--workspace-name needs one value.");
    else workspaceNames.push(rest[++i]);
  }
  const { values } = readArgs(single, ["--admin", "--email", "--role", "--name", "--person"], []);
  if (!values["--admin"] || (action !== "workspaces" && !values["--email"])) throw new Usage("--admin and --email are needed.");
  if (action === "workspace" && !values["--name"]) throw new Usage("--name is needed.");
  return { action, admin: values["--admin"], email: values["--email"], role: values["--role"] as "admin" | "member" | undefined, workspaceNames, name: values["--name"], person: values["--person"] };
}

/** Runs the command and prints its result; 1 when something is left for a person to do. */
export async function run(args: string[], print: (line: string) => void): Promise<number> {
  const { action, ...req } = parseArgs(args);
  if (action === "workspaces") {
    print(JSON.stringify(await consultantWorkspaces(req.admin)));
    return 0;
  }
  if (action === "add" || action === "workspace") {
    print(JSON.stringify(await (action === "add" ? addConsultant(req) : addConsultantWorkspace(req))));
    return 0;
  }
  const out = await removeConsultant(req);
  print(JSON.stringify(out));
  return out.left.length ? 1 : 0;
}

runIfMain(import.meta.url, USAGE, run);
