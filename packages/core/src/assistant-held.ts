// What happens after the yes (spec 0134, section 8; GLOSSARY: Assistant Proposal): releasing what was held, stopping and undoing it,
// the person's list of it and "This was not me". Undoing only ever narrows access. Security: an assistant reaches only what its own
// connection did; the signed-in person reaches only their own rows.
import { AFTER_YES_SCOPES, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { actorOfKey, KEY_ROW } from "./access-keys";
import { auditedAsActor, recordAudit } from "./audit-log";
import { db } from "./db";
import type { MailTransport } from "./mail";
import { sendNotSentNotice } from "./assistant-notices";
import {
  asNow, cancelRequested, fingerprintOf, noteMade, refuse, seal, sha256, unseal,
  type AssistantProposalHandler, type AssistantProposalKind, type Envelope,
} from "./assistant-proposals";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";

type Handlers = typeof ASSISTANT_PROPOSAL_HANDLERS;
type Row = {
  cancel_requested_at: string | null; id: string; person_id: string; access_key_id: number; connection_id: string | null; workspace_id: string | null; kind: AssistantProposalKind;
  args: string; fingerprint: string; result: string | null; state: string; confirmed_at: string | null; hold_until: string | null; undone_at: string | null;
  notified_at: string | null; made: unknown;
};
const UNDO_FOR = 86_400_000;
/** How long past its hold a change may still leave: later than this the yes is too old (a release job that stood still). */
const LATE = 3_600_000;
const at = (r: Pick<Row, "id" | "workspace_id">) => ({ id: r.id, workspaceId: r.workspace_id });
const envelope = async (r: Row) => ((await unseal(at(r), "result", r.result).catch(() => null)) as (Envelope & { refusal?: string }) | null);
const handlerOf = (handlers: Handlers, kind: AssistantProposalKind) => handlers[kind] as AssistantProposalHandler<unknown, unknown> | undefined;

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
      // Stopped by the person before anything was made.
      const { error: e } = await db().from("assistant_proposals").update({ state: "stopped", decided_at: new Date().toISOString() }).eq("id", row.id).eq("state", "confirmed");
      if (e) console.error("Assistant Proposals: a stop could not be written.");
      await dropLeft(row, handlers);
      continue;
    }
    const stored = await seal(at(row), "result", JSON.stringify(why ? { refusal: why, ran, w: kept?.w } : { a: answer, w: kept?.w })).catch(() => null);
    await db().rpc("assistant_proposal_finish", { p_id: row.id, p_state: why ? "failed" : "done", p_result: stored });
    if (why) {
      counts.refused++;
      if (row.workspace_id) await sendNotSentNotice(row.person_id, row.workspace_id, kept?.w ?? "a change", why, transport);
    } else counts.sent++;
    // Read only after the row has left "confirmed": a later stop finds it done and undoes it itself.
    if (await cancelRequested(row.id).catch(() => false)) {
      await undoCancelled(row.id, handlers).catch(() => console.error("Assistant Proposals: one could not be taken back after its run."));
    }
  }
  return counts;
}

/** What became of one action that was stopped or undone. "stays": someone came in through it and is still in (`who`). */
export type Undone = { outcome: "stopped" | "undone" | "stays" | "pending" | "nothing"; words: string; who?: string };

const PENDING = "It is being done right now, so it is not undone yet. Ziffr takes it back as soon as it has run; check again in a moment.";

const NOT_ALL = "Not everything could be taken back. Try again.";

/** What dropping needs to know of a row. */
type Left = Pick<Row, "id" | "person_id" | "workspace_id" | "kind" | "args">;

/** Drops what a stopped one left waiting elsewhere; false when that did not work. Harmless to do twice. */
export async function dropLeft(row: Left, handlers: Handlers): Promise<boolean> {
  const handler = handlerOf(handlers, row.kind);
  if (!handler?.drop) return true;
  try {
    await handler.drop({ personId: row.person_id, workspaceId: row.workspace_id }, await unseal(at(row), "args", row.args));
  } catch {
    console.error("Assistant Proposals: what a stopped one left waiting could not be dropped.");
    return false;
  }
  return true;
}

/** Stops a held one and drops what it left waiting. Answers what the stop found; throws when either did not work. */
export async function stopAndDrop(row: Left, handlers: Handlers, stopped?: () => Promise<void>): Promise<string> {
  const { data, error } = await db().rpc("assistant_proposal_stop", { p_id: row.id });
  if (error) throw new Error("It could not be stopped. Try again.");
  if (data === "stopped") {
    await stopped?.();
    if (!(await dropLeft(row, handlers))) throw new Error(NOT_ALL);
  }
  return data as string;
}

/** Takes back one that was stopped while it was being run, now that the run is over. */
export async function undoCancelled(rowId: string, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<void> {
  const { data, error } = await db().from("assistant_proposals").select("*").eq("id", rowId).single();
  if (error) throw new Error("It could not be read.");
  await undoRow(data as Row, handlers, (data as Row).access_key_id);
}

/** Stops a held action, or takes back a done one of the last 24 hours. Claimed once, so two presses undo once. */
async function undoRow(row: Row, handlers: Handlers, accessKeyId: number): Promise<Undone> {
  const log = async (kind: "assistant_proposal.stopped" | "assistant_proposal.undone") => {
    if (!row.workspace_id) return;
    await recordAudit(row.workspace_id, row.person_id, { kind, details: { change: row.kind }, accessKeyId }).catch(() => {});
  };
  if (row.state === "held" || row.state === "confirmed") {
    const stop = await stopAndDrop(row, handlers, () => log("assistant_proposal.stopped"));
    if (stop === "stopped") return { outcome: "stopped", words: "Stopped. Nothing was sent." };
    // Being run right now: the same statement asked the run to take it back.
    if (stop === "confirmed") return { outcome: "pending", words: PENDING };
  }
  const { data: fresh, error } = await db().from("assistant_proposals").select("*").eq("id", row.id).maybeSingle();
  if (error) throw new Error("It could not be read. Try again.");
  const r = fresh as Row | null;
  const nothing: Undone = { outcome: "nothing", words: "There is nothing to undo here." };
  // One that was stopped may still have something waiting (a drop that did not work): it is dropped again.
  if (r && (r.state === "stopped" || (r.state === "failed" && r.cancel_requested_at)) && !(await dropLeft(r, handlers))) throw new Error(NOT_ALL);
  const handler = r && handlerOf(handlers, r.kind);
  if (!r || !(r.state === "done" || (r.state === "failed" && r.made)) || r.undone_at || !handler?.undo || !r.confirmed_at || Date.parse(r.confirmed_at) < Date.now() - UNDO_FOR) return nothing;
  const { data: claimed, error: claimError } = await db().from("assistant_proposals").update({ undone_at: new Date().toISOString() }).eq("id", r.id).is("undone_at", null).select("id");
  if (claimError) throw new Error("It could not be undone. Try again.");
  if (!claimed?.length) return nothing;
  try {
    const back = await handler.undo({ personId: r.person_id, workspaceId: r.workspace_id }, await unseal(at(r), "args", r.args), (await envelope(r))?.a ?? r.made);
    if (back.stays) {
      // Not undone, so it does not read as undone.
      const { error: e } = await db().from("assistant_proposals").update({ undone_at: null }).eq("id", r.id);
      if (e) console.error("Assistant Proposals: an undo that did not happen is still marked.");
      return { outcome: "stays", words: back.words, who: back.stays };
    }
    await log("assistant_proposal.undone");
    return { outcome: "undone", words: back.words };
  } catch (e) {
    await db().from("assistant_proposals").update({ undone_at: null }).eq("id", r.id);
    throw e;
  }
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
export type AssistantAction = { id: string; what: string; assistant: string; at: string; state: "held" | "done" | "stopped" | "failed" | "undone"; heldUntil: string | null; why: string | null; canUndo: boolean };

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
    return {
      id: r.id, what: kept?.w ?? "A change", assistant: r.access_keys?.name ?? "An assistant", at: r.confirmed_at!, state,
      heldUntil: state === "held" ? r.hold_until : null, why: kept?.refusal ?? null,
      canUndo: state === "held" || ((state === "done" || (state === "failed" && Boolean(r.made))) && recent && Boolean(handlerOf(handlers, r.kind)?.undo)),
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

/** What "This was not me" did: `stillIn` names who came in through it and stays, `failed` what could not be taken back. */
export type NotMe = { stopped: number; undone: number; pending: number; stays: number; failed: number; stillIn: string[] };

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
  const mails = await db().from("deck_mails").update({ status: "declined", decided_at: new Date().toISOString() }).eq("sender_id", actor.personId).in("access_key_id", ids).eq("status", "open");
  const expired = await db().from("assistant_proposals").update({ state: "expired" }).eq("person_id", actor.personId).in("access_key_id", ids).eq("state", "open");
  // Those being run right now, also before they were counted as confirmed.
  const running = await db().from("assistant_proposals").update({ cancel_requested_at: new Date().toISOString() }).eq("person_id", actor.personId).in("access_key_id", ids).eq("state", "confirmed").select("id");
  const { data: rows, error: readError } = await db().from("assistant_proposals").select("*").eq("person_id", actor.personId).in("access_key_id", ids)
    .gt("confirmed_at", new Date(Date.now() - UNDO_FOR).toISOString()).in("state", ["held", "confirmed", "done", "failed", "stopped"]);
  if (dropped.error || mails.error || expired.error || running.error || readError) throw new Error(NOT_ALL);
  const waiting = new Set((running.data ?? []).map((r) => r.id as string));
  const counts: NotMe = { stopped: 0, undone: 0, pending: waiting.size, stays: 0, failed: 0, stillIn: [] };
  for (const r of (rows ?? []) as Row[]) {
    if (waiting.has(r.id)) continue;
    // One that cannot be taken back does not keep the others from being taken back.
    try {
      const out = await undoRow(r, handlers, r.access_key_id);
      if (out.outcome !== "nothing") counts[out.outcome]++;
      if (out.who) counts.stillIn.push(out.who);
    } catch {
      counts.failed++;
      console.error("Assistant Proposals: one could not be taken back.");
    }
  }
  return counts;
}
