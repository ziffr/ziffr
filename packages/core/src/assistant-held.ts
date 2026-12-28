// What happens after the yes (spec 0134, section 8; GLOSSARY: Assistant Proposal): releasing what was held, stopping and undoing it,
// the person's list of it and "This was not me". Undoing only ever narrows access. Security: an assistant reaches only what its own
// connection did; the signed-in person reaches only their own rows.
import { AFTER_YES_SCOPES, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { actorOfKey, KEY_ROW } from "./access-keys";
import { auditedAsActor, recordAudit } from "./audit-log";
import { db } from "./db";
import type { MailTransport } from "./mail";
import { sendCheckNotice, sendNotSentNotice } from "./assistant-notices";
import {
  asNow, cancelRequested, FOLLOW_BROKEN_OFF, finishProposal, fingerprintOf, noteMade, refuse, sha256, unseal,
  type AssistantProposalHandler, type AssistantProposalKind, type Envelope,
} from "./assistant-proposals";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";

type Handlers = typeof ASSISTANT_PROPOSAL_HANDLERS;
type Row = {
  cancel_requested_at: string | null; id: string; person_id: string; access_key_id: number; connection_id: string | null; workspace_id: string | null; kind: AssistantProposalKind;
  args: string; fingerprint: string; result: string | null; state: string; confirmed_at: string | null; hold_until: string | null; undone_at: string | null;
  notified_at: string | null; made: unknown; undo_started_at: string | null; drop_owed: boolean; follow_sending_at: string | null; followed_done_at: string | null;
};
const UNDO_FOR = 86_400_000;
/** How long past its hold a change may still leave: later than this the yes is too old (a release job that stood still). */
const LATE = 3_600_000;
const at = (r: Pick<Row, "id" | "workspace_id">) => ({ id: r.id, workspaceId: r.workspace_id });
const envelope = async (r: Row) => ((await unseal(at(r), "result", r.result).catch(() => null)) as (Envelope & { refusal?: string; ran?: boolean }) | null);
const handlerOf = (handlers: Handlers, kind: AssistantProposalKind) => handlers[kind] as AssistantProposalHandler<unknown, unknown> | undefined;

/** A notice that cannot be sent keeps nothing else of the run from being done; the person's list still says it. */
const untold = () => console.error("Assistant Proposals: how a held change ended could not be told by email.");

/** The release job: runs what was held and is now due, each checked again as the person and the key are now. What is refused is not
 * sent, and its person is told. Answers counts only. */
export async function releaseHeldProposals(handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS, transport?: MailTransport): Promise<{ sent: number; refused: number }> {
  const { data, error } = await db().rpc("assistant_proposal_release_claim", { p_limit: 20 });
  if (error) throw new Error("The held changes could not be claimed.");
  const counts = { sent: 0, refused: 0 };
  for (const row of (data ?? []) as Row[]) {
    const kept = await envelope(row);
    let ran = false;
    let answer: unknown;
    let why: string | null = null;
    let cancelled = false;
    try {
      if (!row.notified_at) throw new Refused("Ziffr could not email you the notice first, so it was not sent.");
      if (!row.hold_until || Date.now() - Date.parse(row.hold_until) > LATE) throw new Refused("It waited more than an hour past its time to leave, so it was not sent. Propose it again.");
      const { data: key } = await db().from("access_keys").select(KEY_ROW).eq("id", row.access_key_id).maybeSingle();
      const actor = key && key.created_by === row.person_id && key.workspace_id === row.workspace_id ? await actorOfKey(key, { touch: false }) : null;
      if (!actor || "feed" in actor) throw new Forbidden("The connection that prepared it no longer works.");
      const handler = handlerOf(handlers, row.kind);
      if (!handler) throw refuse("failed");
      const args = await unseal(at(row), "args", row.args);
      const checked = await handler.check(actor, args);
      if (!kept?.k || fingerprintOf(kept.k, checked) !== row.fingerprint) throw refuse("changed", "Something about it changed after your yes. Propose it again.");
      cancelled = await cancelRequested(row.id);
      if (!cancelled) {
        ran = true;
        answer = await auditedAsActor(actor, () => handler.run(actor, args, noteMade(row.id)));
      }
    } catch (e) {
      why = e instanceof Refused || e instanceof Forbidden ? e.message : ran ? "It is not certain whether this was done. Check in Ziffr." : "It could not be done.";
    }
    if (cancelled) {
      // Stopped by the person before anything was made. It reads as stopped only once nothing of it waits.
      if (await dropLeft(row, handlers)) await finishProposal(at(row), "stopped", { a: null, w: kept?.w });
      else await finishProposal(at(row), "failed", { refusal: STILL_WAITING, ran: false, w: kept?.w });
      continue;
    }
    await finishProposal(at(row), why ? "failed" : "done", why ? { refusal: why, ran, w: kept?.w } : { a: answer, w: kept?.w });
    if (why) {
      counts.refused++;
      if (row.workspace_id) await sendNotSentNotice(row.person_id, row.workspace_id, kept?.w ?? "a change", why, transport).catch(untold);
    } else counts.sent++;
    // Read only after the row has left "confirmed": a later stop finds it done and undoes it itself.
    if (await cancelRequested(row.id).catch(() => false)) {
      const back = await takeBackAfterRun(row.id, handlers, { ran, answer });
      // Nobody is waiting for this run's answer: what could not be taken back is said by email.
      if (row.workspace_id && (!back || back.outcome === "stays")) {
        await sendCheckNotice(row.person_id, row.workspace_id, "Not taken back: what you asked to stop", [`You asked to stop this while it was being done, and it was not taken back: ${kept?.w ?? "a change"}`, back?.words ?? NOT_ALL_LOOK], transport).catch(untold);
      }
    }
  }
  return counts;
}

/** What became of one action that was stopped or undone. "stays": someone came in through it and is still in (`who`). */
export type Undone = { outcome: "stopped" | "undone" | "stays" | "pending" | "nothing"; words: string; who?: string; joined?: boolean; kept?: boolean };

const PENDING = "It is being done right now, so it is not undone yet. Check again in a moment, and undo it if it is still listed as done.";
const NOTHING = "There is nothing to undo here.";
const NOT_CERTAIN = "It is not certain how far this got, so it cannot be taken back from here. Check in Ziffr.";
const NO_WAY_BACK = "This cannot be taken back. It stays as it is.";
const TOO_OLD = "It was done more than a day ago, so it can no longer be taken back from here. Look in Ziffr.";
const NOT_TAKEN_BACK = "You asked to stop this while it was being done. It was not taken back.";
const STILL_WAITING = "Stopped, so it was not sent. What it left waiting in Ziffr could not be removed. Decline it there.";

const CLEARED = "What it left waiting is removed.";
const STILL_OWED = "Something it left waiting in Ziffr could not be removed yet. Try again.";
const UNDO_UNFINISHED = "An undo of this was started and has not finished, so it may still be in place. Try again.";
const NOT_KNOWN = "It is not certain whether this was done. Check in Ziffr.";
const UNDO_UNFINISHED_LOOK = "An undo of this was started and has not finished, so it may still be in place. Look in Ziffr.";
const FOLLOW_CUT = "Sending the figures or the Task that waited for them was broken off, so it is not certain whether they left. Check in Ziffr.";
const NOT_ALL = "Not everything could be taken back. Try again.";
/** Said where trying the same again is not possible. */
export const NOT_ALL_LOOK = "Not everything could be taken back. Look in Ziffr.";

/** What dropping needs to know of a row. */
type Left = Pick<Row, "id" | "person_id" | "workspace_id" | "kind" | "args">;

/** Drops what a stopped one left waiting elsewhere; false when that did not work. Harmless to do twice. */
async function dropLeft(row: Left, handlers: Handlers): Promise<boolean> {
  // Remembered first, so that a clean-up that fails or is broken off is offered and tried again.
  const owe = async (owed: boolean) => {
    const { error } = await db().from("assistant_proposals").update(owed ? { drop_owed: true, drop_tried_at: new Date().toISOString() } : { drop_owed: false }).eq("id", row.id);
    if (error) console.error("Assistant Proposals: what is still to be removed could not be noted.");
  };
  await owe(true);
  // Figures and a Task that wait for an invitation go with every stop and undo (assistant-after-joining.ts).
  if (row.kind === "invitation") {
    const now = new Date().toISOString();
    const { error } = await db().from("assistant_proposals").update({ followed_at: now, followed_done_at: now }).eq("id", row.id).is("followed_done_at", null);
    if (error) return false;
  }
  const handler = handlerOf(handlers, row.kind);
  if (handler?.drop) {
    try {
      await handler.drop({ personId: row.person_id, workspaceId: row.workspace_id }, await unseal(at(row), "args", row.args));
    } catch {
      console.error("Assistant Proposals: what a stopped one left waiting could not be dropped.");
      return false;
    }
  }
  await owe(false);
  return true;
}

/** The release job's second try at what a stopped or undone one still left waiting. Answers how many were removed. */
export async function retryOwedDrops(handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<number> {
  const { data, error } = await db().from("assistant_proposals").select("id, person_id, workspace_id, kind, args").eq("drop_owed", true).in("state", ["stopped", "failed", "done"])
    // The longest untried first, so that ones that keep failing never hold the others back.
    .order("drop_tried_at", { nullsFirst: true }).limit(20);
  if (error) throw new Error("What is still to be removed could not be read.");
  let removed = 0;
  for (const row of (data ?? []) as Left[]) if (await dropLeft(row, handlers)) removed++;
  return removed;
}

/** Stops a held one and drops what it left waiting, whatever else it has become meanwhile. Answers what the stop found:
 * "stopped", "confirmed" (being run: the run is asked to take it back) or null. Throws when the stop or the drop did not work. */
export async function stopAndDrop(row: Left, handlers: Handlers, stopped?: () => Promise<void>): Promise<string | null> {
  const { data, error } = await db().rpc("assistant_proposal_stop", { p_id: row.id });
  if (error) throw new Error("It could not be stopped. Try again.");
  if (data === "stopped") await stopped?.();
  // Neither held nor being run: what has left keeps what goes with it, as no stop took hold.
  if (data === null) {
    const { data: now } = await db().from("assistant_proposals").select("state").eq("id", row.id).maybeSingle();
    if (now?.state === "done") return null;
  }
  if (data !== "confirmed" && !(await dropLeft(row, handlers))) throw new Error(NOT_ALL);
  return data as string | null;
}

/** What the run that holds the claim knows once it is over, also where the row could not be written. */
type Over = { ran: boolean; answer?: unknown };

/** Carries out a stop asked for while it was being run, now that the run is over. Answers what became of it, or null when it
 * could not be taken back: the caller never reports that as done with. */
export async function takeBackAfterRun(rowId: string, handlers: Handlers, over: Over): Promise<Undone | null> {
  try {
    const { data, error } = await db().from("assistant_proposals").select("*").eq("id", rowId).single();
    if (error) throw new Error("It could not be read.");
    return await undoRow(data as Row, handlers, (data as Row).access_key_id, over);
  } catch {
    console.error("Assistant Proposals: one could not be taken back after its run.");
    return null;
  }
}

/** Stops a held action, or takes back a done one of the last 24 hours. Claimed once, so two presses undo once. `over`: the
 * caller ran it and the run has ended, so a row that still reads "confirmed" is not being run. */
async function undoRow(row: Row, handlers: Handlers, accessKeyId: number, over?: Over): Promise<Undone> {
  const log = async (kind: "assistant_proposal.stopped" | "assistant_proposal.undone") => {
    if (!row.workspace_id) return;
    await recordAudit(row.workspace_id, row.person_id, { kind, details: { change: row.kind }, accessKeyId }).catch(() => {});
  };
  const pending: Undone = { outcome: "pending", words: PENDING };
  if (row.state === "held" || (row.state === "confirmed" && !over)) {
    const stop = await stopAndDrop(row, handlers, () => log("assistant_proposal.stopped"));
    if (stop === "stopped") return { outcome: "stopped", words: "Stopped. Nothing was sent." };
    // Being run right now: the same statement asked the run to take it back.
    if (stop === "confirmed") return pending;
  }
  const { data: fresh, error } = await db().from("assistant_proposals").select("*").eq("id", row.id).maybeSingle();
  if (error) throw new Error("It could not be read. Try again.");
  const r = fresh as Row | null;
  const nothing: Undone = { outcome: "nothing", words: NOTHING };
  // Never confirmed: nothing of it was done.
  if (!r || r.state === "open" || r.state === "checking" || r.state === "expired") return nothing;
  if (r.state === "held" || (r.state === "confirmed" && !over)) return pending;
  // Whatever became of it, what it left waiting goes. A drop that fails does not keep what was made from being taken back.
  const dropped = await dropLeft(r, handlers);
  const out = await takeBack(r, handlers, over);
  if (out.outcome === "undone") await log("assistant_proposal.undone");
  if (!dropped) throw new Error(NOT_ALL);
  return r.drop_owed && out.outcome === "nothing" ? { outcome: "stopped", words: CLEARED } : out;
}

/** Takes back what a run that is over made. Answers "nothing" only when nothing was made, or it is taken back already. */
async function takeBack(r: Row, handlers: Handlers, over?: Over): Promise<Undone> {
  const kept = await envelope(r);
  const answer = kept?.a ?? over?.answer ?? r.made ?? null;
  // A failed one without its own words is one the clean-up gave up on: it may have run.
  const ran = over ? over.ran : r.state === "failed" && (kept?.refusal ? Boolean(kept.ran) : true);
  const nothing: Undone = { outcome: "nothing", words: NOTHING };
  if (r.undone_at || (r.state !== "done" && answer === null && !ran)) return nothing;
  if (r.state !== "done" && answer === null) return { outcome: "stays", words: NOT_CERTAIN };
  const handler = handlerOf(handlers, r.kind);
  if (!handler?.undo) return { outcome: "stays", words: NO_WAY_BACK };
  if (!r.confirmed_at || Date.parse(r.confirmed_at) < Date.now() - UNDO_FOR) return { outcome: "stays", words: TOO_OLD };
  const { data: claimed, error } = await db().rpc("assistant_proposal_undo_claim", { p_id: r.id });
  if (error) throw new Error("It could not be undone. Try again.");
  if (!claimed) return { outcome: "pending", words: "It is being taken back right now. Check again in a moment." };
  // Marked undone only once it is: a run broken off before that reads as not certain and can be tried again. Written only while
  // this run's claim stands, so that a run that stalled cannot end the claim of the one that took over.
  const end = async (undone: boolean) => {
    const { error: e } = await db().from("assistant_proposals").update(undone ? { undone_at: new Date().toISOString() } : { undo_started_at: null }).eq("id", r.id).eq("undo_started_at", claimed as string);
    if (e) console.error("Assistant Proposals: how an undo ended could not be written.");
  };
  let back;
  try {
    back = await handler.undo({ personId: r.person_id, workspaceId: r.workspace_id, connectionId: r.connection_id }, await unseal(at(r), "args", r.args), answer);
  } catch (e) {
    await end(false);
    throw e;
  }
  await end(!back.stays);
  if (!back.stays) return { outcome: "undone", words: back.words, kept: back.kept };
  return { outcome: "stays", words: back.words, who: back.stays, joined: back.joined };
}

/** `undo_confirmed`: the confirm id of something this connection did in the last 24 hours. */
export async function undoConfirmed(actor: KeyActor, id: unknown, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<Undone> {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) throw refuse("unknown");
  const now = await asNow(actor);
  const { data, error } = await db().from("assistant_proposals").select("*").eq("code_hash", sha256(id)).eq("person_id", now.actor.personId).maybeSingle();
  if (error) throw new Error("It could not be read. Try again.");
  const row = data as Row | null;
  if (!row || !(row.access_key_id === now.keyId || (now.connectionId && row.connection_id === now.connectionId))) throw refuse("unknown");
  return undoRow(row, handlers, now.keyId);
}

/** One line of the person's list of what their assistants did. */
export type AssistantAction = { id: string; what: string; assistant: string; at: string; state: "held" | "done" | "stopped" | "failed" | "undone"; heldUntil: string | null; why: string | null; canUndo: boolean;
  /** Not known whether it was done, or whether an undo took it back. */
  uncertain: boolean;
  /** Stopped or undone, with something it left waiting still to be removed. */
  clearing: boolean };

/** What the person's assistants did after a yes, newest first (last 30 days, all Workspaces). Only the person's own, signed in:
 * no assistant can read or remove this list. */
export async function assistantActions(actor: Actor, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<AssistantAction[]> {
  if (actor.key) throw new Forbidden();
  const { data, error } = await db().from("assistant_proposals").select("*, access_keys(name)").eq("person_id", actor.personId).not("confirmed_at", "is", null).order("confirmed_at", { ascending: false }).limit(50);
  if (error) throw new Error("What your assistants did could not be read.");
  return Promise.all(((data ?? []) as (Row & { access_keys: { name: string } | null })[]).map(async (r) => {
    const kept = await envelope(r);
    const state = r.undone_at ? "undone" as const : r.state === "confirmed" ? "held" as const : r.state as "held" | "done" | "stopped" | "failed";
    const recent = Date.parse(r.confirmed_at!) > Date.now() - UNDO_FOR;
    const clearing = r.drop_owed && state !== "held";
    const unfinished = !r.undone_at && Boolean(r.undo_started_at);
    // Sending what waited for an invitation was noted as started and never as ended.
    const cut = Boolean(r.follow_sending_at) && (Boolean(r.followed_done_at) || Date.parse(r.follow_sending_at!) < Date.now() - FOLLOW_BROKEN_OFF);
    const uncertain = cut || (!r.undone_at && (unfinished || (r.state === "failed" && (!kept?.refusal || Boolean(kept.ran)))));
    const canUndo = state === "held" || clearing || ((state === "done" || (state === "failed" && Boolean(r.made))) && recent && Boolean(handlerOf(handlers, r.kind)?.undo));
    // What was said when the clean-up failed is no longer so once it has worked.
    const refusal = kept?.refusal === STILL_WAITING && !r.drop_owed ? "Stopped, so it was not sent." : kept?.refusal;
    const notTaken = r.cancel_requested_at && !r.undone_at && (r.state === "done" || Boolean(r.made)) ? NOT_TAKEN_BACK : null;
    return {
      id: r.id, what: kept?.w ?? "A change", assistant: r.access_keys?.name ?? "An assistant", at: r.confirmed_at!, state,
      heldUntil: state === "held" ? r.hold_until : null,
      why: unfinished ? (canUndo ? UNDO_UNFINISHED : UNDO_UNFINISHED_LOOK) : clearing ? STILL_OWED : cut ? FOLLOW_CUT : refusal ?? notTaken ?? (uncertain ? NOT_KNOWN : null),
      canUndo, uncertain, clearing,
    };
  }));
}

async function own(actor: Actor, rowId: unknown): Promise<Row> {
  if (actor.key || typeof rowId !== "string" || !/^[0-9a-f-]{36}$/.test(rowId)) throw new Forbidden();
  const { data } = await db().from("assistant_proposals").select("*").eq("id", rowId).eq("person_id", actor.personId).not("confirmed_at", "is", null).maybeSingle();
  if (!data) throw new Forbidden();
  return data as Row;
}

/** "Stop" or "Undo" on the person's own list. */
export async function undoAssistantAction(actor: Actor, rowId: unknown, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<Undone> {
  const row = await own(actor, rowId);
  return undoRow(row, handlers, row.access_key_id);
}

/** What "This was not me" did: `stays` counts what cannot be taken back, `stillIn` names who came in through it and is still
  * in, `kept` says what else stays, `failed` counts what could not be taken back and may work on a second try. */
export type NotMe = { stopped: number; undone: number; pending: number; stays: number; failed: number; stillIn: string[]; kept: string[] };

const WORKSPACE_BEING_MADE = "A Workspace being created right now stays. This assistant loses its access to it as soon as it is made. To delete it, switch to it, then open Settings, then Workspace.";

/** "This was not me": stops everything held from that connection, undoes what can be undone of its last 24 hours, ends its open
 * proposal and takes the permissions for acting after a yes from it. */
export async function thisWasNotMe(actor: Actor, rowId: unknown, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<NotMe> {
  const row = await own(actor, rowId);
  // A single key upgraded to a connection since: its older rows name no connection, so the key's connection of today counts too.
  const { data: key, error: keyError } = await db().from("access_keys").select("connection_id").eq("id", row.access_key_id).eq("created_by", actor.personId).maybeSingle();
  if (keyError) throw new Error("The connection could not be read. Try again.");
  const connection = row.connection_id ?? (key?.connection_id as string | null | undefined) ?? null;
  // The permissions go first, so nothing new can be confirmed while the rest is taken back.
  const { data: keys, error } = await db().from("access_keys").select("id, workspace_id, scopes").eq(connection ? "connection_id" : "id", connection ?? row.access_key_id).eq("created_by", actor.personId);
  if (error) throw new Error("The connection could not be read. Try again.");
  for (const k of keys ?? []) {
    const scopes = (k.scopes as string[]).filter((s) => !(AFTER_YES_SCOPES as string[]).includes(s));
    if (scopes.length === (k.scopes as string[]).length) continue;
    // A key keeps at least one scope: one that had nothing else is ended.
    const { error: e } = await db().from("access_keys").update(scopes.length ? { scopes } : { revoked_at: new Date().toISOString() }).eq("id", k.id);
    if (e) throw new Error("The permissions could not be taken away. Try again.");
  }
  const ids = [...new Set([row.access_key_id, ...(keys ?? []).map((k) => k.id as number)])];
  // What that connection left waiting for a confirmation in Ziffr goes too (a Share Proposal, which only narrows access).
  const dropped = await db().from("share_proposals").update({ status: "declined", decided_at: new Date().toISOString() }).eq("proposer_id", actor.personId).in("access_key_id", ids).eq("status", "open");
  // Its Feed Proposals too, and a code not yet claimed stops working.
  const feeds = await db().from("feed_proposals").update({ status: "declined", code_hash: null, decided_at: new Date().toISOString() }).eq("proposer_id", actor.personId).in("access_key_id", ids).in("status", ["open", "confirmed"]);
  const mails = await db().from("deck_mails").update({ status: "declined", decided_at: new Date().toISOString() }).eq("sender_id", actor.personId).in("access_key_id", ids).eq("status", "open");
  const expired = await db().from("assistant_proposals").update({ state: "expired" }).eq("person_id", actor.personId).in("access_key_id", ids).eq("state", "open");
  // Figures and Tasks still waiting for an invitation go too, however long ago it was made.
  const gone = new Date().toISOString();
  const later = await db().from("assistant_proposals").update({ followed_at: gone, followed_done_at: gone }).eq("person_id", actor.personId).in("access_key_id", ids).eq("kind", "invitation").is("followed_done_at", null);
  // Those being run right now, also before they were counted as confirmed.
  const running = await db().from("assistant_proposals").update({ cancel_requested_at: new Date().toISOString() }).eq("person_id", actor.personId).in("access_key_id", ids).eq("state", "confirmed").select("id, kind");
  const { data: rows, error: readError } = await db().from("assistant_proposals").select("*").eq("person_id", actor.personId).in("access_key_id", ids)
    .gt("confirmed_at", new Date(Date.now() - UNDO_FOR).toISOString()).in("state", ["held", "confirmed", "done", "failed", "stopped"]);
  if (running.error || readError) throw new Error(NOT_ALL);
  const waiting = new Set((running.data ?? []).map((r) => r.id as string));
  const counts: NotMe = { stopped: 0, undone: 0, pending: waiting.size, stays: 0, failed: 0, stillIn: [], kept: [] };
  if ((running.data ?? []).some((r) => r.kind === "workspace")) counts.kept.push(WORKSPACE_BEING_MADE);
  // What still waits or stays open is counted, and does not keep the rest from being taken back.
  counts.failed = [dropped, feeds, mails, expired, later].filter((q) => q.error).length;
  for (const r of (rows ?? []) as Row[]) {
    if (waiting.has(r.id)) continue;
    // One that cannot be taken back does not keep the others from being taken back.
    try {
      const out = await undoRow(r, handlers, r.access_key_id);
      if (out.outcome !== "nothing") counts[out.outcome]++;
      if (out.who && out.joined) counts.stillIn.push(out.who);
      // Stays without anyone having joined: said in its own words.
      if (out.kept || (out.who && !out.joined)) counts.kept.push(out.words);
    } catch {
      counts.failed++;
      console.error("Assistant Proposals: one could not be taken back.");
    }
  }
  return counts;
}
