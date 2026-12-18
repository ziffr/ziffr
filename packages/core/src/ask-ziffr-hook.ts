// The seam between the open core and the paid Ask Ziffr with a Workspace's own Model Key (GLOSSARY: Ask Ziffr, Model Key, Feature
// Access; spec 0119, "Free or paid"): step 5 of the chat router asks `askWithOwnKey`; `ee/ask-ziffr` registers the code that
// answers when the server starts. The open core only knows this table, never the package: with nothing registered, or the plan
// without `ask_with_own_key`, the answer is "not available" and step 5 gives its fixed reply. No database of its own, no model call.
import type { Actor } from "./actor";
import { featureAccess } from "./feature-access";
import type { CaptureChat } from "./capture-chat";
import { CHAT_QUESTION_CHARS } from "./chat-router";
import { askZiffrInstallationOn } from "./ask-ziffr-switch";
import { modelKeyStatus } from "./model-key";

/** What the registered code gets: the asker (who decides what may be read), their Workspace, the question and the chat app it came by. */
export type AskOwnKeyInput = { actor: Actor; workspaceId: string; question: string; app: CaptureChat | "whatsapp"; source?: AskSource };

/** The person's own message that started this turn, as the chat app proved it: a Chat Proposal is tied to it (spec 0123). Without it the model gets no `propose_` tool. */
export type AskSource = { app: "slack" | "telegram" | "teams" | "whatsapp"; conversationId: string; messageId: string };

/** What the registered code returns: the answer in words, or that it cannot answer (no key, a cap, a provider failure; never a reason from the provider). */
export type AskOwnKeyResult =
  | { kind: "answered"; text: string }
  | { kind: "not_available" }
  /** A Chat Proposal is prepared (spec 0123): the chat app shows `summary` (words composed by Ziffr) with its two buttons; `line` is Ziffr's one fixed line. */
  | { kind: "proposal"; proposalId: string; summary: { text: string; yes: string; no: string }; line: string };

/** The code `ee/ask-ziffr` registers. */
export type AskOwnKeyHook = (input: AskOwnKeyInput) => Promise<AskOwnKeyResult>;

// Kept on globalThis, like the Analyses runners: the start hook and the route handlers can be separate bundles with a module copy each.
const KEY = Symbol.for("ziffr.ask-own-key-hook");
const slot = (): { hook?: AskOwnKeyHook } => {
  const g = globalThis as Record<symbol, unknown>;
  return (g[KEY] ??= {}) as { hook?: AskOwnKeyHook };
};

/** Registers the answering code; called once at start by `ee/ask-ziffr`. A later call replaces the earlier. */
export function registerAskOwnKey(hook: AskOwnKeyHook): void {
  slot().hook = hook;
}

/** Takes the answering code out again, as an Installation without `ee/ask-ziffr` is; for tests. */
export function unregisterAskOwnKey(): void {
  delete slot().hook;
}

/** Asks the registered code to answer an open question, or says "not available": nothing registered, the Workspace's plan lacks
 * `ask_with_own_key`, the question is over 300 characters, or the code failed. Never throws, so step 5's fixed reply always follows. */
export async function askWithOwnKey(input: AskOwnKeyInput): Promise<AskOwnKeyResult> {
  const hook = slot().hook;
  if (!hook) return { kind: "not_available" };
  if (input.question.length > CHAT_QUESTION_CHARS) return { kind: "not_available" };
  try {
    // The operator's switch for the whole Installation (ZIFFR_ASK_ZIFFR), before the plan and before any key is touched.
    if (!(await askZiffrInstallationOn())) return { kind: "not_available" };
    // Checked here, in the open code, so a registered package can never answer where the plan does not include it.
    const access = await featureAccess(input.actor, "ask_with_own_key");
    if (access.kind !== "flag" || !access.value) return { kind: "not_available" };
    const result = await hook(input);
    if (result.kind === "proposal") return result.proposalId ? result : { kind: "not_available" };
    return result.kind === "answered" && result.text.trim() ? { kind: "answered", text: result.text } : { kind: "not_available" };
  } catch {
    return { kind: "not_available" };
  }
}

/** Whether a question of this person would be taken now: code registered, the Installation's switch on, the plan includes the feature and the
 * Workspace has a key switched on. Reads no key and counts nothing; false on any failure, so a chat app acknowledges only what can be answered. */
export async function askAvailableFor(actor: Actor): Promise<boolean> {
  try {
    if (!slot().hook) return false;
    if (!(await askZiffrInstallationOn())) return false;
    const access = await featureAccess(actor, "ask_with_own_key");
    if (access.kind !== "flag" || !access.value) return false;
    return (await modelKeyStatus(actor)).active;
  } catch {
    return false;
  }
}
