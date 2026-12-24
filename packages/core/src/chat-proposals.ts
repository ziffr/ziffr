// Chat Proposals (GLOSSARY: Chat Proposal; spec 0123, ticket 2): a change Ask Ziffr has prepared for one person to confirm in a chat app.
// This is the core of it: the rows, their states and the one rule that matters, that a press of Yes runs a stored proposal at most once, for
// the person it was made for, in the conversation and on the message it was shown on, within ten minutes. What a proposal DOES when it runs
// (the executor) and how it is shown (the adapters) are other tickets: the executor arrives here as a dependency.
// The sealed arguments hold the person's numbers (Workspace Key); the table is reached by these functions only, never by a browser role.
import { randomUUID } from "node:crypto";
import type { Actor } from "./actor";
import { db } from "./db";
import { audit, recordAudit } from "./audit-log";
import { dayOf } from "./ask-usage";
import { openOne, sealRow } from "./sealed-columns";
import { workspaceCipher } from "./workspace-keys";
import { isMemberOf } from "./page-data";
import { personBlockedIn } from "./user-block";
import { trialEnded } from "./trials";
import { chatWritesRefusal } from "./model-key";
import { quickAddOf } from "./workspace-settings";
import { askZiffrInstallationOn } from "./ask-ziffr-switch";
import { refuseInDemo } from "./demo";
import { assertNotMadeUp } from "./made-up-person";

/** The chat apps that can show a Chat Proposal. */
export const CHAT_PROPOSAL_APPS = ["slack", "telegram", "teams", "whatsapp"] as const;
/** One of the chat apps. */
export type ChatProposalApp = (typeof CHAT_PROPOSAL_APPS)[number];
/** What a Chat Proposal can do (spec 0123: recording values and undoing one; spec 0138: changing many Metrics). */
export const CHAT_PROPOSAL_KINDS = ["record_values", "undo_value", "change_metrics"] as const;
/** One of the kinds of change. */
export type ChatProposalKind = (typeof CHAT_PROPOSAL_KINDS)[number];

/** How long a shown proposal can be confirmed. The database sets the time; this is for the words. */
export const CHAT_PROPOSAL_MINUTES = 10;
/** The daily limits of proposals and of values to be written, per person and per Workspace (spec 0123, Caps). */
export const CHAT_PROPOSAL_CAPS = { personProposals: 20, workspaceProposals: 200, personWrites: 30, workspaceWrites: 300 } as const;
/** The most values one proposal may hold. */
export const CHAT_PROPOSAL_MAX_VALUES = 10;

/** What one press names: the person is the acting one; the rest must be those of the message that carried the button. */
export type ChatPress = { app: ChatProposalApp; conversationId: string; messageId: string; eventId: string };

/** How long an earlier run of a proposal may make no progress before a retried press takes it over (as BATCH_STALE_SECONDS for a key). */
export const PROPOSAL_RUN_STALE_SECONDS = 60;

/** The hold a press has on a claimed proposal's run: its owner id (needed to end the proposal), the items an earlier run took, and whether it took one over. */
export type ChatRunHandle = { owner: string; done: { metric: string; status: string; period?: string; code?: string }[]; resumed: boolean };
/** Thrown by a run that is no longer the owner (another press took over): it must stop and end nothing. */
export class LostChatRun extends Error {}

/** What the executor does for a proposal that is claimed (chat-proposal-run.ts is the real one; tests may use a stub). */
export type ChatProposalExecutor = {
  /** Null while what the summary showed is still true, else the plain words for why it is not (the change is not run). */
  stale(actor: Actor, args: unknown, before: unknown, skip?: number): Promise<string | null>;
  /** Runs the change as the person; the sentence is what is said back, the result goes on the row (counts and ids, no values).
   * `outcome` "refused": nothing was written (the proposal ends refused and gives back what it held against the cap); "busy": an earlier
   * run of the same proposal still makes progress, so nothing runs and the proposal stays claimed for the retry. Default: "done". */
  run(actor: Actor, args: unknown, proposalId: string, handle: ChatRunHandle): Promise<{ sentence: string; result: Record<string, unknown>; outcome?: "done" | "refused" | "busy" }>;
};

/** A check that says no in plain words, or null where it has nothing against it. */
export type ChatProposalGuards = (actor: Actor) => Promise<string | null>;

/** Whether the Workspace's Chat writes switch is on (with Ask Ziffr on, a key and the plan), as plain words for "off", else null. Kept apart
 * from the checks below so that a test can replace it, but the default is the real check and says off on any error. */
export const defaultChatWritesOn: ChatProposalGuards = (actor) => chatWritesRefusal(actor);

/** Whether Quick add is on for the Workspace, as plain words for "off", else null (spec 0123, decision 5: with Quick add off the model proposes
 * no value to record; an Undo takes a value back and is not asked). A read that fails says off. */
export const defaultQuickAddOn: ChatProposalGuards = async (actor) => {
  try { return (await quickAddOf(actor.workspaceId)) ? null : "Sending values in chat is switched off for this Workspace."; } catch { return "Sending values in chat is switched off for this Workspace."; }
};

/** The checks every press of Yes passes, in this order and always: the person is a member now, is not blocked (account or Organisation Block),
 * the trial or plan has not ended, Ask Ziffr is on for the installation, then the Workspace's chat writes switch. An extra guard from the caller
 * runs only after them and can only add a refusal. */
export async function chatProposalRefusal(actor: Actor, deps: { chatWritesOn?: ChatProposalGuards; extraGuard?: ChatProposalGuards } = {}): Promise<string | null> {
  if (!(await isMemberOf(actor.personId, actor.workspaceId))) return "You are not a member of this Workspace.";
  if (await personBlockedIn(actor.personId, actor.workspaceId)) return "You can't do that in this Workspace right now.";
  if (await trialEnded(actor.workspaceId)) return "This Workspace's trial has ended, so nothing can be changed.";
  if (!(await askZiffrInstallationOn())) return "Ask Ziffr is switched off.";
  const off = await (deps.chatWritesOn ?? defaultChatWritesOn)(actor);
  if (off) return off;
  return (await deps.extraGuard?.(actor)) ?? null;
}

const SAID = {
  none: "I can't find that. Ask me again.",
  expired: "That took too long, so I did not do it. Ask me again.",
  replaced: "That was replaced by a newer question.",
  done: "That was already done.",
  busy: "That is being done right now.",
  failed: "That did not work. Nothing was done twice; check and ask again.",
  stale: "That changed in the meantime, so I did nothing. Ask me again.",
} as const;

const isApp = (v: unknown): v is ChatProposalApp => typeof v === "string" && (CHAT_PROPOSAL_APPS as readonly string[]).includes(v);
const isKind = (v: unknown): v is ChatProposalKind => typeof v === "string" && (CHAT_PROPOSAL_KINDS as readonly string[]).includes(v);
const shortText = (v: unknown, max = 200): v is string => typeof v === "string" && v.length >= 1 && v.length <= max;
const uuidLike = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

/** The keyed hash of a proposal's kind and arguments: a keyed (HMAC) hash under the Workspace Key, so it says nothing of the numbers. */
async function argsHash(workspaceId: string, kind: string, args: string): Promise<string> {
  const hash = (await workspaceCipher(workspaceId)).blindIndex("chat_proposals.args_hash", `${kind}\n${args}`);
  if (!hash) throw new Error("The change could not be prepared. Try again in a moment.");
  return hash;
}

/** Whether the stored hash is the keyed hash of these arguments under ANY valid key version: a Workspace Key change must not make an open
 * proposal refuse (the hash is taken under the version of the day it was made). */
async function argsHashMatches(workspaceId: string, kind: string, args: string, stored: string): Promise<boolean> {
  return (await workspaceCipher(workspaceId)).blindIndexes("chat_proposals.args_hash", `${kind}\n${args}`).includes(stored);
}

/** What is given to make a proposal: where it is shown, what it does, and what it shows as the state before. */
export type NewChatProposal = {
  app: ChatProposalApp;
  conversationId: string;
  /** The person's own message (an id, never its words). */
  sourceMessageId: string;
  kind: ChatProposalKind;
  /** The exact typed arguments of the change. */
  args: unknown;
  /** The state the summary shows. */
  before: unknown;
  /** How many values the change writes (1 to 10), counted against the daily write cap. */
  values: number;
};

/** Makes a proposal in state "preparing" and counts it against the daily caps in one step (spec 0123, Caps). It is not yet shown, so it
 * cannot be confirmed: `openChatProposal` follows the send. Says no in plain words where a cap is reached. */
export async function createChatProposal(actor: Actor, input: NewChatProposal): Promise<{ ok: true; id: string } | { ok: false; words: string }> {
  refuseInDemo(actor, "ask Ziffr to prepare a change");
  await assertNotMadeUp(actor, "prepare a change in chat");
  if (!isApp(input.app) || !isKind(input.kind) || !shortText(input.conversationId) || !shortText(input.sourceMessageId)
    || !Number.isInteger(input.values) || input.values < 1 || input.values > CHAT_PROPOSAL_MAX_VALUES) throw new Error("That change cannot be prepared.");
  const args = JSON.stringify(input.args ?? null);
  const before = JSON.stringify(input.before ?? null);
  if (args.length > 30_000 || before.length > 30_000) throw new Error("That change is too big to prepare.");
  const id = randomUUID();
  const { day, timeZone } = await dayOf(actor.workspaceId, new Date());
  const sealed = await sealRow("chat_proposals", actor.workspaceId, { id, args, before });
  const { data, error } = await db().rpc("chat_proposal_create", {
    p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_app: input.app, p_conversation: input.conversationId, p_source: input.sourceMessageId,
    p_kind: input.kind, p_args: sealed.args, p_before: sealed.before, p_args_hash: await argsHash(actor.workspaceId, input.kind, args), p_values: input.values, p_day: day, p_provider: "anthropic",
    p_cap_person_proposals: CHAT_PROPOSAL_CAPS.personProposals, p_cap_workspace_proposals: CHAT_PROPOSAL_CAPS.workspaceProposals,
    p_cap_person_writes: CHAT_PROPOSAL_CAPS.personWrites, p_cap_workspace_writes: CHAT_PROPOSAL_CAPS.workspaceWrites,
  });
  if (error) throw new Error("The change could not be prepared. Try again in a moment.");
  const reset = `They reset at midnight (${timeZone}).`;
  if (data === "person_proposals") return { ok: false, words: `You have used today's prepared changes (${CHAT_PROPOSAL_CAPS.personProposals}). ${reset}` };
  if (data === "workspace_proposals") return { ok: false, words: `Your Workspace has used today's prepared changes (${CHAT_PROPOSAL_CAPS.workspaceProposals}). ${reset}` };
  if (data === "person_writes") return { ok: false, words: `You have reached today's limit of values recorded in chat (${CHAT_PROPOSAL_CAPS.personWrites}). ${reset}` };
  if (data === "workspace_writes") return { ok: false, words: `Your Workspace has reached today's limit of values recorded in chat (${CHAT_PROPOSAL_CAPS.workspaceWrites}). ${reset}` };
  if (data !== "ok") throw new Error("The change could not be prepared. Try again in a moment.");
  await audit(actor, { kind: "ask_ziffr.proposal_made", object: { type: "person", id: actor.personId }, details: { app: input.app, change: input.kind, values: input.values } });
  return { ok: true, id };
}

/** The summary was sent: records the message the buttons are on (once) and makes the proposal confirmable for ten minutes. An older open
 * proposal of the person becomes "replaced" in the same step. False where this one is no longer "preparing". */
export async function openChatProposal(actor: Actor, id: string, messageId: string): Promise<boolean> {
  if (!uuidLike(id) || !shortText(messageId)) return false;
  const { data, error } = await db().rpc("chat_proposal_open", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_message: messageId });
  if (error) throw new Error("The change could not be shown. Try again in a moment.");
  if (!data) return false;
  // One open proposal per person spans Workspaces: the line for a replaced one goes to ITS Workspace's Audit Log, not to this one's.
  const replaced = ((data as { replaced?: unknown }).replaced as { id: string; workspace_id: string }[] | undefined) ?? [];
  for (const old of replaced) await recordAudit(old.workspace_id, actor.personId, { kind: "ask_ziffr.proposal_replaced", object: { type: "person", id: actor.personId }, details: { replaced: old.id } });
  return true;
}

/** The send failed: the proposal ends as "not shown", what it held against the cap is given back and an older open proposal stays. */
export async function markChatProposalNotShown(actor: Actor, id: string): Promise<boolean> {
  if (!uuidLike(id)) return false;
  const { data, error } = await db().rpc("chat_proposal_not_shown", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId });
  if (error) throw new Error("That could not be saved. Try again in a moment.");
  return data === true;
}

type Claim = { outcome: string; id?: string; kind?: string; args?: string; before?: string; args_hash?: string; ended_now?: boolean };

const sentenceFor = (outcome: string): string => (outcome === "expired" ? SAID.expired : outcome === "replaced" ? SAID.replaced : outcome === "done" ? SAID.done : outcome === "running" ? SAID.busy : SAID.none);

/** What a press of No or Yes comes back with: the words to say, and whether the change was made. */
export type ChatPressAnswer = { sentence: string; ran: boolean; ignored: boolean };

/** The press of No: ends the proposal if the press is by the person it is for, on its message; gives back what it held against the cap. */
export async function declineChatProposal(actor: Actor, id: string, press: ChatPress): Promise<ChatPressAnswer> {
  if (!uuidLike(id) || !isApp(press.app) || !shortText(press.conversationId) || !shortText(press.messageId) || !shortText(press.eventId)) return { sentence: SAID.none, ran: false, ignored: true };
  const { data, error } = await db().rpc("chat_proposal_decline", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_app: press.app, p_conversation: press.conversationId, p_message: press.messageId, p_event: press.eventId });
  if (error) throw new Error("That could not be saved. Try again in a moment.");
  const r = data as Claim;
  if (r.outcome === "declined") {
    await audit(actor, { kind: "ask_ziffr.proposal_declined", object: { type: "person", id: actor.personId }, details: { change: r.kind ?? "" } });
    return { sentence: "Okay, I did not do it.", ran: false, ignored: false };
  }
  if (r.ended_now) await audit(actor, { kind: "ask_ziffr.proposal_expired", object: { type: "person", id: actor.personId }, details: { change: r.kind ?? "" } });
  return { sentence: sentenceFor(r.outcome), ran: false, ignored: r.outcome === "none" };
}

/** The press of Yes (spec 0123, "Confirm"): ONE conditional update claims the proposal, only if it is open, not past its time and bound to this
 * person, Workspace, app, conversation and message; then the switches are checked again, the sealed arguments are opened and their keyed hash is
 * compared with the stored one, the change is checked for staleness, and only then the executor runs. A press that finds nothing to claim does
 * nothing and says why in plain words. The executor never runs twice for one proposal. */
export async function confirmChatProposal(actor: Actor, id: string, press: ChatPress, deps: { executor: ChatProposalExecutor; chatWritesOn?: ChatProposalGuards; extraGuard?: ChatProposalGuards; quickAddOn?: ChatProposalGuards }): Promise<ChatPressAnswer> {
  if (!uuidLike(id) || !isApp(press.app) || !shortText(press.conversationId) || !shortText(press.messageId) || !shortText(press.eventId)) return { sentence: SAID.none, ran: false, ignored: true };
  const { data, error } = await db().rpc("chat_proposal_claim", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_app: press.app, p_conversation: press.conversationId, p_message: press.messageId, p_event: press.eventId });
  if (error) throw new Error("That could not be saved. Try again in a moment.");
  const claim = data as Claim;
  // A retry of the very press that claimed it, while no result is on the row: the executor runs again, and its own `once`-like progress makes
  // that safe (what was written is not written again).
  if ((claim.outcome !== "claimed" && claim.outcome !== "resume") || !claim.id || !claim.args || !claim.before || !claim.args_hash || !isKind(claim.kind)) {
    if (claim.ended_now) await audit(actor, { kind: "ask_ziffr.proposal_expired", object: { type: "person", id: actor.personId }, details: { change: claim.kind ?? "" } });
    return { sentence: sentenceFor(claim.outcome), ran: false, ignored: claim.outcome === "none" };
  }
  // Ownership of the run comes before any step that can end the proposal: a retried press that meets a live run answers busy and ends nothing.
  const owner = randomUUID();
  const { data: held, error: heldError } = await db().rpc("chat_proposal_progress_start", { p_id: id, p_workspace: actor.workspaceId, p_owner: owner, p_stale: PROPOSAL_RUN_STALE_SECONDS });
  if (heldError) throw new Error("That could not be saved. Try again in a moment.");
  if (!held) return { sentence: SAID.busy, ran: false, ignored: false };
  const handle: ChatRunHandle = { owner, done: Array.isArray((held as { progress?: unknown }).progress) ? (held as { progress: ChatRunHandle["done"] }).progress : [], resumed: !!(held as { resumed?: boolean }).resumed };
  const finish = async (to: "confirmed" | "refused" | "failed", result: Record<string, unknown>) => {
    const { data: ended, error: endError } = await db().rpc("chat_proposal_finish", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_to: to, p_result: result, p_owner: owner });
    if (endError) throw new Error("That could not be saved. Try again in a moment.");
    // Not ours any more (taken over): the other run ends it; nothing here may end it or give its reservation back.
    if (!ended) throw new LostChatRun();
  };
  const refuse = async (reason: string, words: string): Promise<ChatPressAnswer> => {
    // An earlier run of this proposal may have written: the proposal then ends with what is known, and its reservation stays counted.
    const wrote = handle.done.filter((t) => t.status === "recorded" || t.status === "awaiting_approval" || t.status === "undone" || t.status === "unknown" || (t.status === "refused" && (t.code === "failed" || t.code === "locked")));
    if (wrote.length) {
      const recorded = handle.done.filter((t) => t.status === "recorded" || t.status === "awaiting_approval" || t.status === "undone").length;
      await finish("failed", { reason, recorded, unsure: wrote.length - recorded });
      await audit(actor, { kind: "ask_ziffr.proposal_confirmed", object: { type: "person", id: actor.personId }, details: { change: claim.kind ?? "", recorded } });
      return { sentence: `${words} ${recorded ? `${recorded} of the values were already recorded and stay recorded.` : ""} ${wrote.length > recorded ? "For some I could not confirm what happened." : ""} Please check in Ziffr.`.replace(/\s+/g, " ").trim(), ran: false, ignored: false };
    }
    await finish("refused", { reason });
    await audit(actor, { kind: "ask_ziffr.proposal_refused", object: { type: "person", id: actor.personId }, details: { change: claim.kind ?? "", reason } });
    return { sentence: words, ran: false, ignored: false };
  };
  try {
    const off = await chatProposalRefusal(actor, deps);
    if (off) return await refuse("switched_off", off);
    // A value to record needs Quick add on, now and not only when it was proposed; an Undo does not record a new value.
    const noQuickAdd = claim.kind === "record_values" ? await (deps.quickAddOn ?? defaultQuickAddOn)(actor) : null;
    if (noQuickAdd) return await refuse("switched_off", noQuickAdd);
    const row = await openOne("chat_proposals", actor.workspaceId, { id, args: claim.args, before: claim.before });
    const argsText = typeof row?.args === "string" ? row.args : null;
    const beforeText = typeof row?.before === "string" ? row.before : null;
    // What is run must be what was proposed: the keyed hash of the opened arguments must be the stored one.
    if (argsText === null || beforeText === null || !(await argsHashMatches(actor.workspaceId, claim.kind, argsText, claim.args_hash))) return await refuse("changed", SAID.none);
    // Every entry, the first and a retry, looks again before anything is written: a retry minutes later refuses what changed or ran out of time.
    // What an earlier run already took is not looked at again (it is no change).
    if (handle.resumed && handle.done.length === 0) {
      const { data: timing } = await db().from("chat_proposals").select("expires_at").eq("id", id).maybeSingle();
      if (timing && new Date(String(timing.expires_at)).getTime() < Date.now()) return await refuse("expired", SAID.expired);
    }
    const stale = await deps.executor.stale(actor, JSON.parse(argsText), JSON.parse(beforeText), handle.done.length);
    if (stale) return await refuse("stale", stale);
    const done = await deps.executor.run(actor, JSON.parse(argsText), id, handle);
    // Another run of this proposal is still at work: nothing was done here, and the proposal stays claimed.
    if (done.outcome === "busy") return { sentence: SAID.busy, ran: false, ignored: false };
    if (done.outcome === "refused") return await refuse("not_written", done.sentence);
    await finish("confirmed", done.result);
    const counts = Object.fromEntries(["recorded", "waiting", "refused"].flatMap((k) => (typeof done.result[k] === "number" ? [[k, done.result[k]]] : [])));
    await audit(actor, { kind: "ask_ziffr.proposal_confirmed", object: { type: "person", id: actor.personId }, details: { change: claim.kind, ...counts } });
    return { sentence: done.sentence, ran: true, ignored: false };
  } catch (e) {
    if (e instanceof LostChatRun) return { sentence: SAID.busy, ran: false, ignored: false };
    // The change may or may not have been made: it stays counted, is never run again, and the person is told to check.
    try { await finish("failed", { reason: "error" }); } catch (again) { if (!(again instanceof LostChatRun)) throw again; return { sentence: SAID.busy, ran: false, ignored: false }; }
    return { sentence: SAID.failed, ran: false, ignored: false };
  }
}
