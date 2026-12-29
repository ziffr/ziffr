// `ziffr-pack install-flows` (spec 0005; GLOSSARY: Starter Kit, Kit Offer): the step of a repository's release job that puts
// the accepted flows of a kit into the client's own n8n, switched off. Node only.
// Security: the n8n key stays in this job (a GitHub Environment secret) and is never sent to Ziffr. Only flows whose hash
// was accepted in Ziffr are installed. A workflow somebody changed or switched on is left alone. No key and no answer's
// text is ever printed, and redirects are refused so that a key cannot be sent elsewhere.
import { flowReport, flowReportLines } from "./flow-report.js";
import { canonical, flowHash, flowPayload, installedHash, nodeHosts, type FlowPayload } from "./flow-facts.js";
import { checkKit } from "./kit-check.js";
import { readKitFolder } from "./kit-folder.js";
import { printedFile, printedMessage } from "./kit-secrets.js";

/** A line holding a flow's own names, printed so that a CI log reads no command in it (`##[…]`, a leading `::`). */
const forCiLog = (line: string) => line.replace(/##\[/g, "## [").replace(/^(\s*)::/gm, "$1: :");

/** What Ziffr answers about a kit's flows: what became of the offer, what was accepted, and what was installed before. */
export type KitFlowState = {
  state: "waiting" | "accepted" | "declined" | "withdrawn" | "replaced" | "none";
  flows: { file: string; hash: string }[];
  installed: { file: string; workflowId: string | null; hash: string | null }[];
};
/** What the job says it did with one flow. */
export type FlowInstallResult = "installed" | "updated" | "unchanged" | "changed" | "switched_on";

/** The environment the command reads. */
export const INSTALL_ENV = ["ZIFFR_URL", "ZIFFR_KIT_KEY", "N8N_URL", "N8N_API_KEY"] as const;

type Fetch = typeof fetch;
type Workflow = Record<string, unknown> & { id: string; name: string; active?: boolean; activeVersionId?: string | null; isArchived?: boolean; nodes: Record<string, unknown>[] };

/** An address a key may be sent to: https, or http on this machine only; no sign-in in the address. */
function address(value: string, variable: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${variable} is not a web address.`);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) throw new Error(`${variable} must start with https://.`);
  if (url.username || url.password || url.search || url.hash) throw new Error(`${variable} must be an address without sign-in, “?” or “#”.`);
  return url.href.replace(/\/+$/, "");
}

/** One JSON call; null for a 404. The error names the service and the status, never the answer's text. */
async function call<T>(fetcher: Fetch, service: string, url: string, headers: Record<string, string>, method = "GET", body?: unknown): Promise<T | null> {
  let res: Response;
  try {
    res = await fetcher(url, { method, redirect: "error", signal: AbortSignal.timeout(30_000), headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw new Error(`${service} could not be reached.`);
  }
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw new Error(`${service} answered ${res.status}${res.status === 401 || res.status === 403 ? ": check the key and its scopes" : ""}.`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new Error(`${service} did not answer with JSON.`);
  }
}

/** The new content with the sign-ins the person added kept, only on a node whose type and settings are exactly what they were
 * and whose address is not decided at run time: anything else could send a sign-in somewhere new. */
function keepSignIns(next: FlowPayload, had: Workflow): { body: FlowPayload; signInAgain: string[] } {
  const signInAgain: string[] = [];
  const nodes = next.nodes.map((node) => {
    const before = had.nodes.find((n) => n.name === node.name);
    if (!before?.credentials) return node;
    const same = before.type === node.type && before.typeVersion === node.typeVersion && canonical(before.parameters ?? {}) === canonical(node.parameters ?? {});
    if (!same || nodeHosts(node).dynamic) {
      signInAgain.push(String(node.name));
      return node;
    }
    return { ...node, credentials: before.credentials };
  });
  return { body: { ...next, nodes }, signInAgain };
}

const WORDS: Record<FlowInstallResult, string> = {
  installed: "installed, switched off. Add its sign-ins in n8n, look it over and switch it on.",
  updated: "updated; it stays switched off.",
  unchanged: "is up to date.",
  changed: "was skipped: the workflow in n8n was changed there, so it is not overwritten.",
  switched_on: "was skipped: the workflow is switched on. Switch it off in n8n and run the job again to update it.",
};

/** Installs the accepted flows of one kit folder; what it prints and the code it ends with. */
export async function installFlows(args: string[], env: Record<string, string | undefined>, fetcher: Fetch = fetch): Promise<{ out: string[]; code: number }> {
  const [folder, ...rest] = args;
  if (!folder || rest.length) return { out: ["Usage: ziffr-pack install-flows <kit folder>"], code: 2 };
  const missing = INSTALL_ENV.filter((name) => !env[name]);
  if (missing.length) return { out: [`Set ${missing.join(", ")} in the environment.`], code: 2 };
  const out: string[] = [];
  try {
    const ziffr = address(env.ZIFFR_URL!, "ZIFFR_URL");
    const n8n = `${address(env.N8N_URL!, "N8N_URL")}/api/v1/workflows`;
    const asZiffr = { authorization: `Bearer ${env.ZIFFR_KIT_KEY}` };
    const asN8n = { "x-n8n-api-key": env.N8N_API_KEY! };
    const n8nCall = <T>(path: string, method?: string, body?: unknown) => call<T>(fetcher, "n8n", `${n8n}${path}`, asN8n, method, body);

    const { files, refused } = readKitFolder(folder);
    const kit = checkKit(files);
    if (refused.length || !kit.ok) return { out: [`${folder} is not a sound kit. Run: ziffr-pack check-kit`], code: 1 };
    if (!kit.flows.length) return { out: ["This kit has no flows."], code: 0 };
    const { id: pack, version } = kit.pack;

    const url = `${ziffr}/api/v1/kit-offers/flows`;
    const state = await call<KitFlowState>(fetcher, "Ziffr", `${url}?${new URLSearchParams({ pack, version })}`, asZiffr);
    if (!state) throw new Error("Ziffr answered 404: check ZIFFR_URL.");
    if (state.state !== "accepted") {
      return {
        out: [{
          waiting: "The offer waits for an Owner or Admin to accept it in Ziffr. Nothing is installed; run the job again afterwards.",
          declined: "The offer was declined. Nothing is installed.",
          withdrawn: "The offer was taken back. Nothing is installed.",
          replaced: "A newer offer of this kit replaced this one. Nothing is installed.",
          none: "This key has not offered this kit version with flows. Offer it first.",
        }[state.state] ?? "Ziffr answered with a state this command does not know."],
        code: 0,
      };
    }

    let failed = false;
    for (const { file, hash } of state.flows) {
      const local = Object.hasOwn(files, `flows/${file}`) ? (JSON.parse(files[`flows/${file}`]) as unknown) : undefined;
      if (local === undefined || (await flowHash(local, file)) !== hash) {
        out.push(`${printedFile(file)}: not installed: the file here is not the one accepted in Ziffr.`);
        failed = true;
        continue;
      }
      const next = flowPayload(local, file);
      const wanted = await installedHash(next);
      const record = state.installed.find((r) => r.file === file);
      let found = record?.workflowId ? await n8nCall<Workflow>(`/${encodeURIComponent(record.workflowId)}`) : null;
      let known = found ? record!.hash : null;
      if (!found) {
        // Nothing recorded, or the workflow is gone: one of the same name may be there already.
        const listed = await n8nCall<{ data: Workflow[] }>(`?${new URLSearchParams({ name: next.name, limit: "100" })}`);
        const named = (listed?.data ?? []).filter((w) => w.name === next.name);
        for (const w of named) if ((await installedHash(w)) === wanted) found = w;
        known = found ? wanted : null;
        found ??= named[0] ?? null;
      }

      let result: FlowInstallResult;
      let workflowId: string | null = found?.id ?? null;
      let kept: string | null = known;
      let signInAgain: string[] = [];
      if (!found) {
        const made = await n8nCall<Workflow>("", "POST", next);
        workflowId = made!.id;
        kept = await installedHash((await n8nCall<Workflow>(`/${encodeURIComponent(workflowId)}`)) ?? next);
        result = "installed";
      } else {
        const now = await installedHash(found);
        if (now === wanted) [result, kept] = ["unchanged", now];
        else if (found.isArchived || now !== known) result = "changed";
        else if (found.active || found.activeVersionId) result = "switched_on";
        else {
          const merged = keepSignIns(next, found);
          signInAgain = merged.signInAgain;
          await n8nCall(`/${encodeURIComponent(found.id)}`, "PUT", merged.body);
          kept = await installedHash((await n8nCall<Workflow>(`/${encodeURIComponent(found.id)}`)) ?? next);
          result = "updated";
        }
      }
      out.push(`${printedFile(file)}: ${WORDS[result]}`);
      // The fixed-rule report of what was installed (spec 0142): the person reads it before switching the flow on.
      if (result === "installed" || result === "updated") out.push(...flowReportLines(flowReport(local, file, { ziffr: [new URL(ziffr).hostname] })).map((line) => `  ${forCiLog(line)}`));
      for (const node of signInAgain) out.push(forCiLog(`${printedFile(file)}: add the sign-in of “${printedMessage(node)}” again: the node has changed, or its address is decided when it runs.`));
      // A skipped flow keeps the hash of what was installed, so that it stays recognised as changed.
      const skipped = result === "changed" || result === "switched_on";
      await call(fetcher, "Ziffr", url, asZiffr, "POST", { pack, version, installed: [{ file, result, ...(skipped ? {} : { workflowId, hash: kept }) }] });
    }
    return { out, code: failed ? 1 : 0 };
  } catch (e) {
    return { out: [...out, e instanceof Error && !("code" in e) && !(e instanceof SyntaxError) ? e.message : "The flows could not be installed."], code: 1 };
  }
}
