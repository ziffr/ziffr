// Claiming a Feed (spec 0142, ticket #3811; GLOSSARY: Feed, Feed Key, Feed Proposal). The helper makes the verifier; the
// assistant or the person proposes the Feed in Ziffr with its hash; the person confirms on screen; the helper exchanges
// the one-time code for the template and the key, puts the key into an n8n credential limited to Ziffr's host and imports
// the automation, switched off. Only a key of the Workspace the target's own settings name is installed, and the host is
// the one of the target's own Ziffr address: a proposal made elsewhere, or a server's word, changes neither. The verifier, the code and the key stay in memory: no answer, error, log or file holds one.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { apiBody, plan } from "./automation.js";
import { parseAutomation, remember } from "./automations.js";
import { CODE_SHAPE, listen, type Callback } from "./callback.js";
import { stack, visible, type Answer, type Context } from "./context.js";
import { createCredential } from "./credentials.js";
import { readLinks, writeLinks } from "./links.js";
import { send } from "./net.js";
import { target, type Target } from "./settings.js";
import type { N8n } from "./n8n.js";

const words = z.string().min(1).max(300);
const claimShape = z.object({
  template: z.object({ fileName: words, workflow: z.string().max(5_000_000), startSheet: z.string().max(100_000).nullable() }),
  credential: z.object({ name: words, type: z.literal("httpHeaderAuth"), header: z.literal("Authorization"), value: z.string().regex(/^Bearer \S{10,500}$/), allowedDomain: z.string().regex(/^[A-Za-z0-9.\-[\]:]{1,260}$/) }),
  key: z.object({ secret: z.string().min(10).max(500), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  feed: z.object({ id: z.string().regex(/^[A-Za-z0-9-]{1,80}$/), name: words }),
  workspace: z.object({ id: z.string().min(1).max(80), name: words }),
});
type Claim = z.infer<typeof claimShape>;

/** What to do when a key exists (or may exist) in Ziffr and did not reach n8n. */
const REVOKE = "In Ziffr, revoke that Feed Key (Connections, Coming in, Feeds), then open the proposal's page again, choose New code and claim once more.";

/** Opens a page in the person's own browser; if that fails, the answer holds the address. */
function openInBrowser(url: string): void {
  const [command, ...args] = process.platform === "darwin" ? ["open"] : process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler"] : ["xdg-open"];
  const child = spawn(command!, [...args, url], { stdio: "ignore", detached: true });
  child.on("error", () => undefined);
  child.unref();
}

type Pending = { verifier: string; callback: Callback; opened: Set<number> };

/** How one claim call waits: `typed` also takes the code at the helper's own prompt, ended when the browser brings it. */
export type ClaimOptions = { waitMs: number; typed?: (arrived: AbortSignal) => Promise<string | undefined>; /** Says what is about to be set up, before anything is made in n8n. */ note?: (text: string) => void };

/** A claim answer; `again` says that calling once more can still succeed. */
export type ClaimAnswer = Answer & { again?: boolean };

const ziffrOf = (t: Target) => {
  if (!t.ziffrUrl) throw new Error(`The target "${t.name}" has no Ziffr address: add ziffrUrl to the helper's settings.`);
  return t.ziffrUrl;
};

/** The target's Workspace id: a Feed Key of another Workspace is never installed. */
const workspaceOf = (t: Target) => {
  if (!t.workspaceId) throw new Error(`The target "${t.name}" has no Workspace id: add workspaceId to the helper's settings (the README says where to find it).`);
  return t.workspaceId;
};

/** A name from Ziffr as one line that hides nothing: it is data. */
const shown = (name: string) => visible(name).slice(0, 80);

/** Why a claimed key must not be installed here, if so. */
function misplaced(claim: Claim, ziffr: string, workspaceId: string): string | undefined {
  if (claim.workspace.id.toLowerCase() !== workspaceId) {
    return `This key belongs to the Workspace "${shown(claim.workspace.name)}" (${shown(claim.workspace.id)}), not to the one in the helper's settings for this target.`;
  }
  const own = new URL(ziffr);
  if (new URL(`${own.protocol}//${claim.credential.allowedDomain}`).host !== own.host) {
    return `Ziffr names "${shown(claim.credential.allowedDomain)}" as the host for the key, but the helper's settings name "${own.host}".`;
  }
  return undefined;
}

/** The two steps of claiming a Feed, holding what has to stay in memory between them. */
export function feedClaims(open: (url: string) => void = openInBrowser, ttlMs = 30 * 60_000) {
  const pending = new Map<string, Pending>();
  const live = (name: string) => {
    const found = pending.get(name);
    return found && !found.callback.closed ? found : undefined;
  };
  const end = (name: string) => {
    pending.get(name)?.callback.close();
    pending.delete(name);
  };

  /** n8n and the link file are tried before a key is made, so it is not made for nothing. */
  async function ready(ctx: Context, name: string): Promise<N8n> {
    const api = stack(ctx, name);
    await api.credentialSchema("httpHeaderAuth");
    await api.credentials();
    readLinks(ctx.settings.folder, name);
    return api;
  }

  return {
    /** Makes the verifier and the return address; answers what a proposal needs, never the verifier. */
    async prepare(ctx: Context, name: string): Promise<Answer> {
      ziffrOf(target(ctx.settings, name));
      workspaceOf(target(ctx.settings, name));
      await ready(ctx, name);
      let now = live(name);
      if (!now) {
        now = { verifier: randomBytes(48).toString("base64url"), callback: await listen(ttlMs), opened: new Set() };
        pending.set(name, now);
      }
      return {
        done: true,
        message: "Propose the Feed in Ziffr with this code_challenge and return_port (Ziffr's propose_feed tool, or POST /api/v1/feed-proposals), then claim it with the proposal's number. Both values hold for this run of the helper, for 30 minutes.",
        codeChallenge: createHash("sha256").update(now.verifier).digest("base64url"),
        returnPort: now.callback.port,
      };
    },

    /** Opens the confirm page, waits for the code, claims, and sets the automation up in n8n. */
    async claim(ctx: Context, name: string, proposal: number, options: ClaimOptions): Promise<ClaimAnswer> {
      const t = target(ctx.settings, name);
      const ziffr = ziffrOf(t);
      const workspaceId = workspaceOf(t);
      if (!Number.isSafeInteger(proposal) || proposal <= 0) throw new Error("A proposal is named by its number.");
      const now = live(name);
      if (!now) return { done: false, message: "The helper has no open claim for this target (it was restarted, or 30 minutes passed). Prepare the Feed again and propose it with the new values." };
      const api = await ready(ctx, name);
      const page = `${ziffr}/actions/feed/${proposal}`;
      if (!now.opened.has(proposal)) {
        now.opened.add(proposal);
        open(page);
      }
      // From here on the return address takes codes of this proposal only.
      now.callback.claiming(proposal);
      let codes = await now.callback.wait(proposal, 0);
      let typed: string | undefined;
      if (!codes.length && options.typed) {
        const stop = new AbortController();
        const first = await Promise.race([now.callback.wait(proposal, options.waitMs, stop.signal), options.typed(stop.signal).catch(() => undefined)]);
        stop.abort();
        if (typeof first === "string") typed = first.trim();
        else codes = first ?? [];
      } else if (!codes.length) {
        codes = await now.callback.wait(proposal, options.waitMs);
      }
      // The newest first. Anything on this machine can send a code, so each one held is tried.
      const tries = typed ? [typed] : [...codes].reverse();
      if (!tries.length) return { done: false, again: true, message: `No code yet. The person confirms at ${page} and follows "Return to the helper"; then claim again.`, page };
      if (!tries.some((c) => CODE_SHAPE.test(c))) return { done: false, again: true, message: "That does not look like a code of Ziffr. Copy it from the confirm page.", page };

      let answer: { status: number; text: string } | undefined;
      for (const code of tries.filter((c) => CODE_SHAPE.test(c))) {
        try {
          // No Authorization header: the code and the verifier are the whole proof.
          answer = await send(`${ziffr}/api/v1/feed-proposals/claim`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ proposal, code, codeVerifier: now.verifier }) });
        } catch (e) {
          now.callback.drop(proposal, code);
          return { done: false, message: `${(e as Error).message} The claim's answer was lost, so a key may have been made. If the proposal's page says it was collected: ${REVOKE}` };
        }
        if (answer.status === 200 || answer.status === 201) break;
        now.callback.drop(proposal, code);
        if (answer.status >= 500) return { done: false, message: `Ziffr failed (${answer.status}). If the proposal's page says the key was collected: ${REVOKE}` };
      }
      if (answer?.status !== 200 && answer?.status !== 201) {
        // Ziffr's words are not repeated: nothing of an answer to a request that held the code is shown.
        return { done: false, again: true, message: "Ziffr did not accept that code (it works once, for 10 minutes, and only for the proposal made with this helper's code_challenge). Choose New code on the proposal's page, then claim again.", page };
      }
      // From here a key exists. The verifier has done its work.
      end(name);
      let claim: Claim;
      try {
        claim = claimShape.parse(JSON.parse(answer.text));
      } catch {
        // The parsers' messages quote the answer, which holds the key.
        return { done: false, message: `Ziffr's answer could not be read. Nothing was made in n8n. ${REVOKE}` };
      }
      const wrong = misplaced(claim, ziffr, workspaceId);
      if (wrong) return { done: false, message: `${wrong} Nothing was made in n8n. Revoke that key: in Ziffr, open the Workspace "${shown(claim.workspace.name)}", then Connections, Coming in, Feeds. Check the target's workspaceId and ziffrUrl before you propose again.` };
      options.note?.(`Setting up the Feed "${shown(claim.feed.name)}" of the Workspace "${shown(claim.workspace.name)}" on the target "${name}".`);
      try {
        return await install(ctx, api, name, ziffr, claim);
      } catch (e) {
        const why = (e as Error).message.replaceAll(claim.key.secret, "[removed]");
        return { done: false, message: `n8n could not be set up: ${why} The key was made and is not in use. ${REVOKE}` };
      }
    },

    /** Stops listening and forgets every verifier. */
    close(): void {
      for (const name of [...pending.keys()]) end(name);
    },
  };
}

/** Suggests to Ziffr where the automation is called, for Run now; an Owner or Admin accepts it there. The answer is what to tell the person; it never fails the set-up. */
async function runAddress(ctx: Context, name: string, ziffr: string, claim: Claim, path: string): Promise<string> {
  const to = target(ctx.settings, name);
  const address = `${(to.webhookUrl ?? to.n8nUrl ?? "").replace(/\/+$/, "")}/webhook/${path.replace(/^\/+/, "")}`;
  const byHand = "For Run now, paste the address of the \"Ziffr asks\" step on the Feed in Ziffr (webhook_addresses shows it).";
  try {
    const answer = await send(`${ziffr}/api/v1/feed/run-address`, { method: "POST", headers: { "content-type": "application/json", authorization: claim.credential.value }, body: JSON.stringify({ url: address }) });
    return answer.status === 200 ? "For Run now: once the automation is on, an Owner or Admin accepts the suggested address on the Feed in Ziffr." : byHand;
  } catch {
    return byHand;
  }
}

/** The credential and the automation of a claimed Feed; a failure takes the credential away again. */
async function install(ctx: Context, api: N8n, name: string, ziffr: string, claim: Claim): Promise<Answer> {
  if (claim.template.workflow.includes(claim.key.secret)) throw new Error("The template holds the key, which it must not.");
  const incoming = parseAutomation(JSON.parse(claim.template.workflow));
  if (!incoming) throw new Error("The template is not an automation.");
  incoming.name = `${incoming.name} (${claim.feed.name})`.slice(0, 128);
  const uses = incoming.nodes.filter((n) => n.credentials?.httpHeaderAuth?.name === claim.credential.name).map((n) => n.name);
  if (!uses.length) throw new Error("The template has no node for the key.");

  const taken = new Set((await api.credentials()).map((c) => c.name));
  let credentialName = claim.credential.name;
  for (let i = 2; taken.has(credentialName); i++) credentialName = `${claim.credential.name} (${i})`;
  const fields = (await api.credentialSchema(claim.credential.type)).properties ?? {};
  // The helper's own setting, not the server's word. n8n compares host names, without the port.
  const host = new URL(ziffr).hostname;
  const limited = "allowedHttpRequestDomains" in fields;
  const made = await createCredential(ctx, name, credentialName, { type: claim.credential.type, data: { name: claim.credential.header, value: claim.credential.value }, ...(limited ? { allowedHosts: [host] } : {}) });
  if (!made.done) throw new Error(made.message);
  const credential = { id: made.id as string, name: credentialName };

  const left = [
    "Check the automation in n8n, then switch it on. It is off.",
    ...(limited ? [] : ["This n8n cannot limit a credential to a host: the key may be sent anywhere a node sends it."]),
  ];
  const feed = { id: claim.feed.id, name: claim.feed.name };
  const workspace = { id: claim.workspace.id, name: shown(claim.workspace.name) };
  const done = { feed, workspace, credential, keyExpiresOn: claim.key.expiresOn };
  try {
    const links = readLinks(ctx.settings.folder, name);
    const key = `template:feed-${claim.feed.id}`;
    const link = links.automations.find((a) => a.key === key);
    const there = (await api.workflows()).find((w) => !w.isArchived && (w.id === link?.id || w.name === incoming.name));
    if (there) {
      return { ...done, done: true, imported: false, message: `Workspace "${workspace.name}": the key is in the credential "${credential.name}". An automation for this Feed is already there ("${there.name}"), so nothing was imported or changed.`, id: there.id, leftToDo: [`Give the new credential to these nodes of "${there.name}" (use_credential): ${uses.join(", ")}.`, ...left] };
    }
    const p = plan(incoming, undefined);
    p.body.nodes = p.body.nodes.map((n) => (uses.includes(n.name) ? { ...n, credentials: { ...n.credentials, httpHeaderAuth: credential } } : n));
    const written = await api.workflow((await api.create(apiBody(p.body))).id);
    const missing = p.needCredentials.filter((c) => !(uses.includes(c.node) && c.type === "httpHeaderAuth"));
    left.unshift(
      ...missing.map((c) => `Give "${c.node}" a ${c.type} credential.`),
      ...p.emptySecrets.map((s) => `Fill in ${s.field} of "${s.node}".`),
      ...p.notes,
      ...(claim.template.startSheet ? ["Make the sheet the automation reads, starting with the lines in startSheet."] : []),
    );
    try {
      remember(ctx, links, key, written);
      const now = readLinks(ctx.settings.folder, name);
      const before = now.feeds.find((f) => f.name === claim.feed.name);
      writeLinks(ctx.settings.folder, { ...now, feeds: [...now.feeds.filter((f) => f !== before), { metrics: [], ...before, name: claim.feed.name.slice(0, 200), template: claim.template.fileName.slice(0, 200) }] });
    } catch {
      left.push("The link file could not be written.");
    }
    const asks = written.nodes.find((n) => n.name === "Ziffr asks" && n.type === "n8n-nodes-base.webhook" && typeof n.parameters?.path === "string" && !n.parameters.path.includes("REPLACE-WITH"));
    if (asks) left.push(await runAddress(ctx, name, ziffr, claim, String(asks.parameters?.path)));
    return { ...done, done: true, imported: true, message: `The Feed "${feed.name}" of the Workspace "${workspace.name}" is set up: the key is in the credential "${credential.name}"${limited ? `, which n8n sends only to ${host}` : ""}, and "${written.name}" was imported, switched off.`, id: written.id, on: written.active, leftToDo: left, ...(claim.template.startSheet ? { startSheet: claim.template.startSheet } : {}) };
  } catch (e) {
    await api.deleteCredential(credential.id).catch(() => undefined);
    throw e;
  }
}
