// Cancelling a change that waits for a plain yes (glossary: Chat Action). Kept apart from chat-waiting.ts on purpose: every inbound path calls
// this, and chat-waiting reaches the workflow and delivery modules, so importing it from the adapters would make an import cycle.
import type { Actor } from "./actor";
import { cancelChange } from "./chat-act-state";
import { readActCommand } from "./chat-router";
import type { ActingChat } from "./chat-waiting";

/** Cancels this person's waiting change unless the message is a plain yes (called for every message of a linked person; never fails the message). */
export async function cancelWaitingChange(actor: Actor, app: ActingChat, text: string): Promise<void> {
  if (readActCommand(text)?.verb === "yes") return;
  // Twice at most; if the cancel still fails the message goes on, but the change cannot be confirmed: a yes must also mark it used, which
  // needs the same database, and a yes after the 10 minutes finds nothing (fail closed).
  await cancelChange(actor, app).catch(() => cancelChange(actor, app)).catch(() => undefined);
}

/** Cancels the waiting change of a person in every Workspace they are in, for a message that arrives at an adapter (before away, forget, Workspace choice, stop,
 * quoted reply or turn limit can answer it). Never throws; a plain yes cancels nothing. */
export async function cancelWaitingAmong(actors: readonly Actor[], app: ActingChat, text: string): Promise<void> {
  await Promise.all(actors.map((a) => cancelWaitingChange(a, app, text)));
}

