// The automation flows kept with a Pack Draft (spec 0142; GLOSSARY: Pack Draft, Starter Kit): the file n8n exports is
// cleaned on the way in, the values its author wrote into it are confirmed or replaced, and both go with the Hand-over.
// Visibility: the draft's creator's alone. A flow's text never goes to the browser here, only what it is and does, the
// words for what was removed and the creator's own values from their own file. Security: every flow is untrusted input.
import { createHash } from "node:crypto";
import { type Actor, Refused } from "./actor";
import { attachedFlows, flowEntries, shownFlows, type ShownFlow } from "./kit-flow-files";
import { cleanFlow, keptFileName, keptMark, ownValues, renamedFileName, withValues, type OwnValue } from "./kit-flow-clean";
import { assertMayHaveDrafts, readPackDraft } from "./pack-drafts";
import { workspaceName } from "./workspace-settings";
import { keepPublishing, readPublishing, type Publishing } from "./pack-draft-record";

type Flow = { file: string; text: string };

/** The kept flows as shown, the values their author wrote into them, and whether those were confirmed. */
export type PackDraftFlows = { flows: ShownFlow[]; values: OwnValue[]; confirmed: boolean; fingerprint: string };

// Raised whenever the review lists more than before, so a confirmation given for less no longer counts.
const REVIEW_VERSION = 3;
const mark = (flows: Flow[]) => createHash("sha256").update(JSON.stringify([REVIEW_VERSION, ...flows.map(({ file, text }) => [file, text])])).digest("hex");
// Flows an earlier release kept go through today's cleaning before anything lists or publishes them.
const tidied = (flows: Flow[]) => flows.map(({ file, text }) => ({ file, text: cleanFlow(text).text }));
const confirmed = (kept: Publishing) => !kept.flows?.length || kept.flowsConfirmed === mark(kept.flows ?? []);

async function own(actor: Actor, id: string) {
  assertMayHaveDrafts(actor);
  await readPackDraft(actor, id);
  const { publishing } = await readPublishing(actor, id);
  return publishing.flows ? { ...publishing, flows: tidied(publishing.flows) } : publishing;
}

/** What "What's in it" and the send page show of the flows of the actor's own draft. */
export async function packDraftFlows(actor: Actor, id: string): Promise<PackDraftFlows> {
  const kept = await own(actor, id);
  const flows = kept.flows ?? [];
  return { flows: flows.length ? await shownFlows(await checked(flows)) : [], values: ownValues(flows), confirmed: confirmed(kept), fingerprint: mark(flows) };
}

async function checked(flows: Flow[]) {
  try {
    return await attachedFlows(Object.fromEntries(flows.map((f) => [f.file, f.text])));
  } catch (e) {
    throw new Refused(e instanceof Error ? e.message : "The flows cannot be read.");
  }
}

async function keep(actor: Actor, id: string, change: (flows: Flow[]) => Flow[], flowsConfirmed?: (flows: Flow[]) => string) {
  const before = (await own(actor, id)).flows ?? [];
  const next = change(before);
  // All of them are held to the limits and the kit check together, and kept as what an install would get.
  const stored = next.length ? (await checked(next)).map(({ file, text }) => ({ file, text })) : [];
  await keepPublishing(actor, id, (was) => {
    if (mark(tidied(was.publishing.flows ?? [])) !== mark(before)) throw new Refused("The flows were changed just now. Try again.");
    return { ...was, publishing: { ...was.publishing, flows: stored, ...(flowsConfirmed ? { flowsConfirmed: flowsConfirmed(stored) } : {}) } };
  });
}

/** Adds the files n8n exported, `{"name.json": text}`, to the actor's own draft, each cleaned first; a file of the same
 * name is replaced. Answers what was removed from each. Refused, and nothing kept, when something is left that no
 * Starter Kit may hold. */
export async function addPackDraftFlows(actor: Actor, id: string, input: unknown): Promise<{ file: string; removed: string[] }[]> {
  let sent: (readonly [string, string])[];
  try {
    // Longer names than a kit takes are let in: every file is renamed below.
    sent = flowEntries(input, 400) ?? [];
  } catch (e) {
    throw new Refused(e instanceof Error ? e.message : "The flows cannot be read.");
  }
  if (!sent.length) throw new Refused("Choose the file n8n exported.");
  const workspace = await workspaceName(actor);
  const cleaned = sent.map(([, text]) => {
    const out = cleanFlow(text, { workspace });
    return { file: keptFileName(text, out.text), text: out.text, removed: out.removed };
  });
  const names = new Set(cleaned.map((f) => f.file));
  // By the mark too: a flow renamed since it was added is still the same one.
  const marks = new Set(cleaned.map((f) => keptMark(f.file)));
  await keep(actor, id, (flows) => [...flows.filter((f) => !names.has(f.file) && !marks.has(keptMark(f.file))), ...cleaned.map(({ file, text }) => ({ file, text }))]);
  return cleaned.map(({ file, removed }) => ({ file, removed }));
}

/** Takes one flow out of the actor's own draft. */
export async function removePackDraftFlow(actor: Actor, id: string, file: string): Promise<void> {
  await keep(actor, id, (flows) => flows.filter((f) => f.file !== file));
}

/** Writes the new values, by the id of each place, into the kept flows and confirms all that stay: the creator has seen
 * every value and said it may be published. `reviewed` is the fingerprint the values were listed with: a confirmation
 * counts for those flows only. */
export async function confirmPackDraftValues(actor: Actor, id: string, replace: unknown, reviewed: unknown): Promise<void> {
  if (!replace || typeof replace !== "object" || Array.isArray(replace)) throw new Refused("Say which values to replace.");
  const entries = Object.entries(replace as Record<string, unknown>);
  if (entries.some(([, v]) => typeof v !== "string") || JSON.stringify(entries).length > 1_000_000) throw new Refused("The new values are too long.");
  const next = new Map(entries as [string, string][]);
  await keep(actor, id, (flows) => {
    if (reviewed !== mark(flows)) throw new Refused("The automations changed since you looked at them. Reload the page and check the values again.");
    const listed = new Set(ownValues(flows).filter((v) => !v.fixed).map((v) => v.id));
    if (entries.some(([key]) => !listed.has(key))) throw new Refused("One of the values to replace is not in your automations.");
    // A new value is as untrusted as the file was: the same cleaning goes over the result.
    const taken = new Set(flows.map((f) => f.file));
    return flows.map(({ file, text }) => {
      const out = cleanFlow(withValues(file, text, next)).text;
      // A changed workflow name renames the file too, which may still carry what the creator just took out.
      const named = renamedFileName(file, text, out, taken);
      taken.add(named);
      return { file: named, text: out };
    });
  }, mark);
}

/** The flows a Hand-over takes: refused while the creator has not confirmed the values written into them. */
export async function flowsToPublish(actor: Actor, id: string): Promise<Flow[]> {
  const kept = await own(actor, id);
  if (!confirmed(kept)) throw new Refused("Check what your automation holds under “What’s in it” and confirm it before you publish.");
  return (await checked(kept.flows ?? [])).map(({ file, text }) => ({ file, text }));
}
