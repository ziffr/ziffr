// Assistant Proposals (spec 0134, ticket 2; ADR 0024; GLOSSARY: Assistant Proposal): one exact change an assistant prepared, which runs when
// the person says yes and the assistant confirms it with a one-time id. This module keeps the rules that hold for every kind of change; what a
// kind checks and does is its handler, registered below by the ticket that adds it. Security: every function takes the KeyActor first, the
// rows are readable by the server only, and a confirm takes nothing but the id, so nothing the assistant says then can widen the change.
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { creatorOf, Forbidden, Refused, type KeyActor } from "./actor";
import { actorOfKey, KEY_ROW } from "./access-keys";
import { audit, auditedAsActor } from "./audit-log";
import { db } from "./db";
import { NOT_ALL_LOOK, stopAndDrop, takeBackAfterRun } from "./assistant-held";
import { sendActionNotice } from "./assistant-notices";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";
import { sendingLimit } from "./sending-limit";
import type { MailTransport } from "./mail";
import { openSecretRotating, sealSecret, secretsKey } from "./secrets";
import { openRow, sealRow } from "./sealed-columns";
import { workspaceCipher } from "./workspace-keys";

/** Sending of what waited for an invitation that has not ended after this long was broken off. */
export const FOLLOW_BROKEN_OFF = 15 * 60_000;

/** The proposals one person may make in 24 hours, over all connections and API calls (spec 0134, section 9). */
export const ASSISTANT_PROPOSALS_PER_DAY = 60;
/** The most the arguments of one proposal may take as JSON; a set-up round (spec 0135) holds several changes. */
export const MAX_ASSISTANT_PROPOSAL_ARGS = 100_000;
/** The most a first answer may take as JSON to be given again. */
const MAX_RESULT = 40_000;

/** The kinds of change. `setup_round` is one round of a set-up from a file (spec 0135): several changes under one id. */
export type AssistantProposalKind = "share" | "view_link" | "invitation" | "deck_mail" | "figures_message" | "workspace" | "members" | "setup_round";

/** What a handler answers when it has checked a change: what is read back, and the same facts as fields. */
export type CheckedChange = {
  /** The sentence the assistant says before asking for the yes. */
  readBack: string;
  /** Everything read back that must still hold at the confirm (recipient name and address, Metrics, Group members, end date): it is
   * fingerprinted, so list members in a stable order. Sent to the assistant, so only what the person may see. */
  facts: unknown;
  /** What must also still hold but is never sent to the assistant (which Metrics a dashboard holds): fingerprinted only. */
  unsaid?: unknown;
};

/** What one kind of change does. Both functions get the person as they are NOW, with the key's scopes. */
export type AssistantProposalHandler<A = unknown, R = unknown> = {
  kind: AssistantProposalKind;
  /** True for a change that has no Workspace yet (making one): its arguments are sealed with the Installation's key. */
  newWorkspace?: boolean;
  /** Runs every check the action makes (scope, role, limits, sight) and changes nothing; throws Refused or Forbidden. */
  check(actor: KeyActor, args: A): Promise<CheckedChange>;
  /** Makes the change. Called at most once for a proposal. Its answer is small: ids and words, kept for a repeated confirm. */
  run(actor: KeyActor, args: A, made?: (soFar: R) => Promise<void>): Promise<R>;
  /** What the confirm counts towards the day's limits (ASSISTANT_LIMITS). */
  uses?(args: A, facts: unknown): Partial<Record<AssistantLimit, number>>;
  /** Minutes the change waits after the yes before it runs, so it can be stopped: what goes to an outside address waits. */
  holdMinutes?: number | ((args: A) => number);
  /** What the notice says was done: `what` to the person, `owners` (no names of what only the person may see) to the Workspace's
   * Owners as well, when they are to be told. */
  notice?(args: A, facts: unknown): { what: string; owners?: string };
  /** Drops what a proposal left waiting elsewhere, when it is stopped before anything was made. */
  drop?(by: { personId: string; workspaceId: string | null }, args: A): Promise<void>;
  /** Takes back what `run` made, only narrowing access. Answers what stays. */
  undo?(by: { personId: string; workspaceId: string | null; connectionId?: string | null }, args: A, result: R): Promise<TakenBack>;
};

/** What `undo` answers: the words for the person, and `stays` (who it is) when someone who came in through it is still in. */
export type TakenBack = { words: string; stays?: string; /** `stays` is someone who joined, to be removed under Members and Groups. */ joined?: boolean; /** Something stays that only the person removes: the words are repeated by "This was not me". */ kept?: boolean };

/** The most one person's confirms may do in 24 hours, over all connections (spec 0134, section 9). */
export const ASSISTANT_LIMITS = { invitations: 5, shares: 20, figures: 20, outside_figures: 5, new_addresses: 5, workspaces: 1 } as const;
/** A kind of change counted against a day's limit. */
export type AssistantLimit = keyof typeof ASSISTANT_LIMITS;

/** The most invitations by spoken yes into a Workspace in its first 24 hours, when an assistant made it. */
export const NEW_WORKSPACE_INVITATIONS_MAX = 3;
/** Why such an invitation is refused. */
export const NEW_WORKSPACE_INVITATIONS = `A Workspace an assistant made takes ${NEW_WORKSPACE_INVITATIONS_MAX} invitations by spoken yes in its first 24 hours. Wait a day, or invite in Ziffr.`;

/** The limits in force: an Installation Admin may lower some (never switch one off). */
export async function assistantLimits(): Promise<Record<AssistantLimit, number>> {
  const [invitations, shares, new_addresses] = await Promise.all([sendingLimit("assistantInvitationsPerPerson"), sendingLimit("assistantSharesPerPerson"), sendingLimit("assistantAddressesPerPerson")]);
  return { ...ASSISTANT_LIMITS, invitations, shares, new_addresses };
}

/** What a row's `result` holds once confirmed: the answer, the words of the notice, and while held the key of its fingerprint. */
export type Envelope = { a: unknown; w?: string; k?: string };

/** Why a proposal or a confirm was refused, for the assistant to act on. */
export type AssistantProposalRefusal = "unknown" | "expired" | "too_soon" | "limit" | "changed" | "busy" | "too_large" | "failed" | "unsure" | "invalid" | "address" | "member";

/** A refusal of an Assistant Proposal, in words for the person. */
export class AssistantProposalRefused extends Refused {
  constructor(readonly reason: AssistantProposalRefusal, message: string) {
    super(message);
  }
}

const WORDS = {
  unknown: "That confirm id is not one of yours, or is no longer known. Propose the change again.",
  expired: "That took too long, or a newer proposal replaced it. Propose the change again.",
  too_soon: "That was confirmed before the person could have heard it. Read it back, then confirm.",
  limit: "You have made as many proposals as a day allows. Try again tomorrow, or make the change in Ziffr.",
  changed: "Something about this changed since it was read back. Propose it again and read it back.",
  busy: "This change is already being made.",
  too_large: "That is too much for one change.",
  failed: "That change could not be made.",
  // The change was started: never say it was not made.
  unsure: "It is not certain whether this was done. Check before proposing it again.",
  invalid: "That is not a change that can be proposed.",
  address: "That address cannot be used here.",
  member: "That person is in this Workspace already.",
} as const;
/** A refusal in the words of its reason. */
export const refuse = (reason: AssistantProposalRefusal, message: string = WORDS[reason]) => new AssistantProposalRefused(reason, message);

/** The hash an id and a fingerprint are stored as. */
export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** JSON with object keys in order, so the same facts always fingerprint the same. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v) ?? "null";
}

/** Keyed with the confirm id, which is not stored: the fingerprint in the database cannot be used to guess a name or address. */
export const fingerprintOf = (key: string, checked: Pick<CheckedChange, "facts" | "unsaid">) =>
  createHmac("sha256", key).update(stable(checked.unsaid === undefined ? checked.facts : [checked.facts, checked.unsaid])).digest("hex");

/** Where a sealed value belongs: its row and Workspace. */
export type Place = { id: string; workspaceId: string | null };

/** Seals a JSON text for its row: the Workspace Key, or without a Workspace the Installation's key (in clear only where the
 * Installation has none, as everything else there is). */
export async function seal(at: Place, column: "args" | "result", text: string): Promise<string> {
  if (at.workspaceId) return (await sealRow("assistant_proposals", at.workspaceId, { id: at.id, [column]: text }))[column] as string;
  return secretsKey() ? sealSecret(text, `assistant-proposal:${at.id}:${column}`) : text;
}

/** Opens what `seal` sealed. */
export async function unseal(at: Place, column: "args" | "result", stored: string | null): Promise<unknown> {
  if (stored === null) return null;
  let text: string | null = stored;
  if (at.workspaceId) text = openRow(await workspaceCipher(at.workspaceId), "assistant_proposals", { id: at.id, [column]: stored })[column] as string | null;
  // Without a Workspace: sealed with the Installation's key ("v1."), or plain JSON where there is none.
  else if (stored.startsWith("v1.")) text = openSecretRotating(stored, `assistant-proposal:${at.id}:${column}`)?.plain ?? null;
  if (text === null) throw refuse("failed");
  return JSON.parse(text);
}

/** The person and their key as they are now, never as the request found them: revoked, ended, left, blocked, a Guest or an ended
 * trial stop here. The scopes are those the request's actor has AND the key still has. */
export async function asNow(actor: KeyActor): Promise<{ actor: KeyActor; keyId: number; connectionId: string | null }> {
  const keyId = Number(actor.key?.id);
  if (!Number.isSafeInteger(keyId)) throw new Forbidden("Only an Access Key proposes and confirms changes for an assistant.");
  const { data: row, error } = await db().from("access_keys").select(`${KEY_ROW}, connection_id`).eq("id", keyId).maybeSingle();
  if (error) throw new Error("The Access Key could not be read.");
  const fresh = row && row.created_by === actor.personId && row.workspace_id === actor.workspaceId ? await actorOfKey(row, { touch: false }) : null;
  if (!row || !fresh || "feed" in fresh) throw new Forbidden("This connection no longer works.");
  const scopes = fresh.key.scopes.filter((s) => actor.key.scopes.includes(s));
  return { actor: { ...fresh, key: { id: fresh.key.id, scopes } }, keyId, connectionId: (row.connection_id as string | null) ?? null };
}

/** What a proposal answers: the one-time id, what to say, the same facts as fields, and until when the id holds. */
export type AssistantProposal = { id: string; readBack: string; facts: unknown; expiresAt: string };

/** Prepares one change: runs every check the change makes, stores the exact arguments and answers the id to confirm it with. The
 * id works once, for ten minutes, for this key, person and Workspace; a newer proposal of the same connection or key ends it. Every
 * attempt counts towards the day's limit, also one the check refuses, so refusals cannot be used to probe without end. */
export async function proposeChange<A>(actor: KeyActor, handler: AssistantProposalHandler<A, unknown>, args: A): Promise<AssistantProposal> {
  const now = await asNow(actor);
  const text = JSON.stringify(args ?? null);
  if (text.length > MAX_ASSISTANT_PROPOSAL_ARGS) throw refuse("too_large");
  const id = randomBytes(16).toString("base64url");
  const at: Place = { id: randomUUID(), workspaceId: handler.newWorkspace ? null : now.actor.workspaceId };
  // The day's limit is taken before the check runs.
  const { data, error } = await db().rpc("assistant_proposal_create", {
    p_id: at.id, p_code_hash: sha256(id), p_person: now.actor.personId, p_key: now.keyId, p_connection: now.connectionId, p_workspace: at.workspaceId,
    p_kind: handler.kind, p_args: await seal(at, "args", text), p_daily: ASSISTANT_PROPOSALS_PER_DAY,
  });
  if (error) throw new Error("The change could not be prepared.");
  if (data === "limit") throw refuse("limit");
  // What is stored is what is checked: a handler never sees anything that would not survive being written down.
  const checked = await handler.check(now.actor, JSON.parse(text) as A);
  const opened = await db().rpc("assistant_proposal_open", { p_id: at.id, p_fingerprint: fingerprintOf(id, checked) });
  if (opened.error || opened.data !== true) throw new Error("The change could not be prepared.");
  await audit(creatorOf(now.actor), { kind: "assistant_proposal.proposed", details: { change: handler.kind }, accessKeyId: now.keyId });
  return { id, readBack: checked.readBack, facts: checked.facts, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() };
}

/** Writes down what a run has made as soon as it exists (ids only), so it can be undone even if the run then fails. */
export const noteMade = (rowId: string) => async (soFar: unknown): Promise<void> => {
  const { error } = await db().from("assistant_proposals").update({ made: soFar }).eq("id", rowId);
  if (error) throw new Error("What was made could not be written down.");
};

/** Whether the person asked to stop it while it was being run. Throws when that cannot be read. */
export async function cancelRequested(rowId: string): Promise<boolean> {
  const { data, error } = await db().from("assistant_proposals").select("cancel_requested_at").eq("id", rowId).single();
  if (error) throw new Error("It could not be checked whether this was stopped.");
  return Boolean(data.cancel_requested_at);
}

/** Writes how a claimed proposal ended, trying again when that does not work. Never throws: a change that has run, or been
 * refused, stays so even when how it ended cannot be sealed or written. False: not written, the row may still read as claimed
 * or held, so whoever ran it carries out a stop itself. */
export async function finishProposal(at: Place, state: "done" | "failed" | "stopped", answer: unknown): Promise<boolean> {
  let stored: string | null = null;
  try {
    const text = JSON.stringify(answer ?? null);
    if (text.length <= MAX_RESULT) stored = await seal(at, "result", text);
  } catch {
    console.error("Assistant Proposals: the answer of one could not be sealed.");
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // A row left as claimed is ended by the clean-up, and it is never run again.
      const { data, error } = await db().rpc("assistant_proposal_finish", { p_id: at.id, p_state: state, p_result: stored });
      if (!error) return data === true;
    } catch {
      // Tried again.
    }
  }
  console.error("Assistant Proposals: how one ended could not be written.");
  return false;
}

type Claimed = { id: string; workspace_id: string | null; kind: AssistantProposalKind; args: string; fingerprint: string; result: string | null };

/** How a confirm ended: the state, the handler's answer, and whether this is a repeated confirm. "held" and "stopped" are not "done". */
export type ConfirmedChange = { kind: AssistantProposalKind; state: "done" | "held" | "stopped"; result: unknown; repeated: boolean };

/** What is kept of a confirm that did not end well: the words for the person, and whether `run` had been entered. */
type Kept = { refusal?: string; ran?: boolean; w?: string };

/** Confirms a proposal with nothing but its id: claims it in one transaction, checks everything again as the person is now and
 * runs it at most once. A repeated confirm answers the first result. Refused (and not to be tried again with this id) when a
 * check fails or what was read back has changed ("failed": nothing ran), or when the run did not clearly finish ("unsure"). */
export async function confirmAssistantProposal(actor: KeyActor, id: unknown, handlers = ASSISTANT_PROPOSAL_HANDLERS, transport?: MailTransport): Promise<ConfirmedChange> {
  // 128 bits in base64url: anything else is refused before the database is asked.
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) throw refuse("unknown");
  const now = await asNow(actor);
  const { data, error } = await db().rpc("assistant_proposal_claim", { p_code_hash: sha256(id), p_person: now.actor.personId, p_key: now.keyId, p_workspace: now.actor.workspaceId });
  if (error || !data) throw new Error("The change could not be confirmed.");
  const claim = data as { status: string; row?: Claimed };
  if (claim.status === "unknown" || claim.status === "expired" || claim.status === "too_soon") throw refuse(claim.status);
  if (claim.status === "confirmed") throw refuse("busy");
  const row = claim.row!;
  const at: Place = { id: row.id, workspaceId: row.workspace_id };
  // The answer of an earlier confirm; one that cannot be opened any more does not change how it ended.
  const kept_ = () => unseal(at, "result", row.result).catch(() => null);
  const earlier = async () => ((await kept_()) as Envelope | null)?.a ?? null;
  if (claim.status === "failed") {
    // Nothing kept: the clean-up gave up on it, or its end could not be sealed.
    const kept = (await kept_()) as Kept | null;
    if (!kept?.refusal || kept.ran) throw refuse("unsure", kept?.refusal ?? WORDS.unsure);
    throw refuse("failed", kept.refusal);
  }
  if (claim.status !== "claimed") return { kind: row.kind, state: claim.status as ConfirmedChange["state"], result: await earlier(), repeated: true };

  const record = (kind: "assistant_proposal.confirmed" | "assistant_proposal.failed", details: Record<string, string> = {}) =>
    audit(creatorOf(now.actor), { kind, details: { change: row.kind, ...details }, accessKeyId: now.keyId });

  let result: unknown;
  let note: { what: string; owners?: string } | undefined;
  let held: Date | null = null;
  let ran = false;
  try {
    // Recorded before anything runs, so a confirm is in the log however it ends.
    await record("assistant_proposal.confirmed");
    const handler = handlers[row.kind] as AssistantProposalHandler<unknown, unknown> | undefined;
    if (!handler || handler.kind !== row.kind) throw refuse("failed");
    const args = await unseal(at, "args", row.args);
    const checked = await handler.check(now.actor, args);
    if (fingerprintOf(id, checked) !== row.fingerprint) throw refuse("changed");
    const taken = await db().rpc("assistant_limit_take", { p_id: row.id, p_uses: handler.uses?.(args, checked.facts) ?? {}, p_max: await assistantLimits() });
    if (taken.error) throw new Error("The day's limits could not be read.");
    if (taken.data === "new_workspace_invitations") throw refuse("limit", NEW_WORKSPACE_INVITATIONS);
    if (taken.data !== "ok") throw refuse("limit", "That is as many of these as a day allows. Try again tomorrow, or do it in Ziffr.");
    note = handler.notice?.(args, checked.facts);
    const minutes = typeof handler.holdMinutes === "function" ? handler.holdMinutes(args) : handler.holdMinutes;
    if (minutes) {
      // Nothing is made yet: the release job checks and runs it when the hold is over.
      // The confirm id is not kept, so the release job gets a key of its own, held only inside the sealed result.
      const k = randomBytes(32).toString("base64url");
      const { data: until, error: e } = await db().rpc("assistant_proposal_hold", {
        p_id: row.id, p_result: await seal(at, "result", JSON.stringify({ a: null, w: note?.what, k } satisfies Envelope)), p_fingerprint: fingerprintOf(k, checked), p_minutes: minutes,
      });
      if (e || !until) throw new Error("The change could not be held.");
      held = new Date(until as string);
    } else {
      ran = true;
      result = await auditedAsActor(now.actor, () => handler.run(now.actor, args, noteMade(row.id)));
    }
  } catch (e) {
    // Only words written for the person are kept; an unexpected fault reads as a plain failure, or as not certain once started.
    const words = e instanceof Refused || e instanceof Forbidden ? e.message : null;
    const refusal = ran ? (words ? `${words} ${WORDS.unsure}` : WORDS.unsure) : (words ?? WORDS.failed);
    const written = await finishProposal(at, "failed", { refusal, ran, w: note?.what } satisfies Kept);
    // What could not be taken back is said with the refusal.
    let left = "";
    // Not written before the run: it may have been held all the same, and what is refused here must not leave later.
    if (!written && !ran) await stopAndDrop({ ...row, person_id: now.actor.personId }, handlers).catch(() => { left = NOT_ALL_LOOK; });
    // Stopped meanwhile: what it left waiting goes, and what a half-done run made is taken back.
    if (await cancelRequested(row.id).catch(() => false)) {
      const back = await takeBackAfterRun(row.id, handlers, { ran });
      if (!back) left = NOT_ALL_LOOK;
      else if (back.outcome === "stays") left = back.words;
    }
    await record("assistant_proposal.failed", { outcome: ran ? "unknown" : "refused" });
    if (!ran && !left) throw e;
    const refused = refuse(ran ? "unsure" : "failed", left ? `${refusal} ${left}` : refusal);
    refused.cause = e;
    throw refused;
  }
  let takenBack = false;
  if (!held) {
    await finishProposal(at, "done", { a: result, w: note?.what } satisfies Envelope);
    // Run without a hold: a stop asked for meanwhile is carried out now that there is something to take back. What stays reads
    // as done, and the person's list says that the stop did not take it back.
    if (await cancelRequested(row.id).catch(() => false)) {
      const back = await takeBackAfterRun(row.id, handlers, { ran, answer: result });
      takenBack = back?.outcome === "undone" || back?.outcome === "stopped";
    }
  }
  let told = false;
  if (note) {
    try {
      told = await sendActionNotice({ kind: row.kind, rowId: row.id, personId: now.actor.personId, workspaceId: now.actor.workspaceId, keyId: now.keyId, what: note.what, owners: note.owners, until: held }, transport);
      // The release job sends nothing whose notice is not written down here.
      if (held && told) told = !(await db().from("assistant_proposals").update({ notified_at: new Date().toISOString() }).eq("id", row.id)).error;
    } catch {
      told = false;
      console.error("Assistant Proposals: a notice could not be sent.");
    }
  }
  // What waits to leave does not leave unless its person could be told, or if they stopped it before it was held.
  if (held && ((note && !told) || (await cancelRequested(row.id).catch(() => true)))) {
    // "confirmed": the release job has it already, finds the stop and does not run it.
    const found = await stopAndDrop({ ...row, person_id: now.actor.personId }, handlers);
    if (found === "stopped") takenBack = true;
    else if (found === null) {
      // It ended on its own meanwhile: answered as it ended, never as stopped when it has left.
      const { data: ended, error: e } = await db().from("assistant_proposals").select("state, result").eq("id", row.id).single();
      if (e) throw refuse("unsure");
      const kept = (await unseal(at, "result", ended.result).catch(() => null)) as (Envelope & Kept) | null;
      if (ended.state === "done") return { kind: row.kind, state: "done", result: kept?.a ?? null, repeated: false };
      if (ended.state === "failed" && (!kept?.refusal || kept.ran)) throw refuse("unsure", kept?.refusal ?? WORDS.unsure);
      takenBack = true;
    }
  }
  if (takenBack) return { kind: row.kind, state: "stopped", result: null, repeated: false };
  return held ? { kind: row.kind, state: "held", result: { heldUntil: held.toISOString() }, repeated: false } : { kind: row.kind, state: "done", result: result ?? null, repeated: false };
}
