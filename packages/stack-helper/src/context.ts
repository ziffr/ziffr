// What every action of the stack helper shares (spec 0142, ticket #3812): the settings, the questions a person has to say
// yes to before something is changed or deleted, and finding one automation or credential. The questions are part of the
// safeguard: it sits here, not in an assistant's instructions.
import { hash } from "./automation.js";
import { n8n, type CredentialRef, type LiveWorkflow, type N8n } from "./n8n.js";
import { target, type Settings } from "./settings.js";

/** A yes the person has to give before something is changed: `code` stands for exactly what was shown. */
export type Question = { kind: "changedByHand" | "newHost" | "attach" | "delete"; code: string; text: string; lines: string[] };

/** Asks the person directly, where the way in can (the command line, or an assistant that shows the helper's questions). */
export type Ask = (question: Question) => Promise<boolean>;

/** What a call carries besides its arguments: the helper's settings and how a yes is got (`yes`: codes already given). */
export type Context = { settings: Settings; yes?: string[]; ask?: Ask };

/** What an action answers. `needsYes` means nothing was changed. */
export type Answer = { done: boolean; message: string; needsYes?: Question[]; [key: string]: unknown };

/** The questions not answered yet: asked directly when the way in can, else handed back with their codes. */
export async function unanswered(ctx: Context, questions: Question[]): Promise<Answer | undefined> {
  const open = questions.filter((q) => !ctx.yes?.includes(q.code));
  if (ctx.ask) {
    for (const q of open) if (!(await ctx.ask(q))) return { done: false, message: "You said no. Nothing was changed." };
    return undefined;
  }
  if (!open.length) return undefined;
  return { done: false, message: "Nothing was changed. Show the person every question below, word for word. Only when they say yes to one, call again and add its code to `yes`.", needsYes: open };
}

// Control, soft hyphen, zero-width and direction characters: they can hide or reorder what a person reads before a yes.
const UNSEEN = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u00ad\\u061c\\u180e\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u206f\\ufeff]", "g");

/** One line as a person can trust it: nothing unseen in it, and no line breaks of its own. */
export const visible = (text: string) => text.replace(/[\t\n\r]+/g, " ").replace(UNSEEN, "");

/** A question whose code is made of everything it is about, so a yes does not carry over to something else. */
export const question = (kind: Question["kind"], text: string, lines: string[], about: unknown): Question => ({ kind, text: visible(text), lines: lines.map(visible), code: hash([kind, about]).slice(0, 12) });

/** A target's n8n. */
export const stack = (ctx: Context, name: string): N8n => n8n(target(ctx.settings, name));

/** The one automation an id or exact name means. */
export async function find(api: N8n, idOrName: string): Promise<LiveWorkflow> {
  const all = await api.workflows();
  const byId = all.filter((w) => w.id === idOrName);
  const found = byId.length ? byId : all.filter((w) => w.name === idOrName && !w.isArchived);
  if (found.length === 1) return api.workflow(found[0]!.id);
  throw new Error(found.length ? `${found.length} automations have that name: give the id.` : "No automation with that id or name on the target.");
}

/** The one credential an id or exact name means. */
export async function findCredential(api: N8n, idOrName: string): Promise<CredentialRef> {
  const all = await api.credentials();
  const byId = all.filter((c) => c.id === idOrName);
  const found = byId.length ? byId : all.filter((c) => c.name === idOrName);
  if (found.length === 1) return found[0]!;
  throw new Error(found.length ? `${found.length} credentials have that name: give the id.` : "No credential with that id or name on the target.");
}
