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
  asNow, fingerprintOf, refuse, seal, sha256, unseal,
  type AssistantProposalHandler, type AssistantProposalKind, type Envelope,
} from "./assistant-proposals";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";

type Handlers = typeof ASSISTANT_PROPOSAL_HANDLERS;
type Row = {
  id: string; person_id: string; access_key_id: number; connection_id: string | null; workspace_id: string | null; kind: AssistantProposalKind;
  args: string; fingerprint: string; result: string | null; state: string; confirmed_at: string | null; hold_until: string | null; undone_at: string | null;
};
const UNDO_FOR = 86_400_000;
const at = (r: Row) => ({ id: r.id, workspaceId: r.workspace_id });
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
    try {
      const { data: key } = await db().from("access_keys").select(KEY_ROW).eq("id", row.access_key_id).maybeSingle();
      const actor = key && key.created_by === row.person_id && key.workspace_id === row.workspace_id ? await actorOfKey(key, { touch: false }) : null;
      if (!actor || "feed" in actor) throw new Forbidden("The connection that prepared it no longer works.");
      const handler = handlerOf(handlers, row.kind);
      if (!handler) throw refuse("failed");
      const args = await unseal(at(row), "args", row.args);
      const checked = await handler.check(actor, args);
      if (fingerprintOf(row.id, checked.facts) !== row.fingerprint) throw refuse("changed", "Something about it changed after your yes. Propose it again.");
      ran = true;
      answer = await auditedAsActor(actor, () => handler.run(actor, args));
    } catch (e) {
      why = e instanceof Refused || e instanceof Forbidden ? e.message : ran ? "It is not certain whether this was done. Check in Ziffr." : "It could not be done.";
    }
    const stored = await seal(at(row), "result", JSON.stringify(why ? { refusal: why, ran, w: kept?.w } : { a: answer, w: kept?.w })).catch(() => null);
    await db().rpc("assistant_proposal_finish", { p_id: row.id, p_state: why ? "failed" : "done", p_result: stored });
    if (why) {
      counts.refused++;
      if (row.workspace_id) await sendNotSentNotice(row.person_id, row.workspace_id, kept?.w ?? "a change", why, transport);
    } else counts.sent++;
  }
  return counts;
}

/** What became of one action that was stopped or undone. */
export type Undone = { outcome: "stopped" | "undone" | "nothing"; words: string };

/** Stops a held action, or takes back a done one of the last 24 hours. Claimed once, so two presses undo once. */
async function undoRow(row: Row, handlers: Handlers, accessKeyId: number): Promise<Undone> {
  const log = async (kind: "assistant_proposal.stopped" | "assistant_proposal.undone") => {
    if (!row.workspace_id) return;
    await recordAudit(row.workspace_id, row.person_id, { kind, details: { change: row.kind }, accessKeyId }).catch(() => {});
  };
  if ((row.state === "held" || row.state === "confirmed") && (await db().rpc("assistant_proposal_stop", { p_id: row.id })).data === true) {
    await log("assistant_proposal.stopped");
    return { outcome: "stopped", words: "Stopped. Nothing was sent." };
  }
  const { data: fresh } = await db().from("assistant_proposals").select("*").eq("id", row.id).maybeSingle();
  const r = fresh as Row | null;
  const nothing: Undone = { outcome: "nothing", words: "There is nothing to undo here." };
  const handler = r && handlerOf(handlers, r.kind);
  if (!r || r.state !== "done" || r.undone_at || !handler?.undo || !r.confirmed_at || Date.parse(r.confirmed_at) < Date.now() - UNDO_FOR) return nothing;
  const { data: claimed } = await db().from("assistant_proposals").update({ undone_at: new Date().toISOString() }).eq("id", r.id).is("undone_at", null).select("id");
  if (!claimed?.length) return nothing;
  try {
    const stays = await handler.undo({ personId: r.person_id, workspaceId: r.workspace_id }, await unseal(at(r), "args", r.args), (await envelope(r))?.a);
    await log("assistant_proposal.undone");
    return { outcome: "undone", words: stays };
  } catch (e) {
    await db().from("assistant_proposals").update({ undone_at: null }).eq("id", r.id);
    throw e;
  }
}

/** `undo_confirmed`: the confirm id of something this connection did in the last 24 hours. */
export async function undoConfirmed(actor: KeyActor, id: unknown, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<Undone> {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) throw refuse("unknown");
  const now = await asNow(actor);
  const { data } = await db().from("assistant_proposals").select("*").eq("code_hash", sha256(id)).eq("person_id", now.actor.personId).maybeSingle();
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
      canUndo: state === "held" || (state === "done" && recent && Boolean(handlerOf(handlers, r.kind)?.undo)),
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

/** "This was not me": stops everything held from that connection, undoes what can be undone of its last 24 hours, ends its open
 * proposal and takes the permissions for acting after a yes from it. */
export async function thisWasNotMe(actor: Actor, rowId: unknown, handlers: Handlers = ASSISTANT_PROPOSAL_HANDLERS): Promise<{ stopped: number; undone: number }> {
  const row = await own(actor, rowId);
  const column = row.connection_id ? "connection_id" : "access_key_id";
  const value = row.connection_id ?? row.access_key_id;
  // The permissions go first, so nothing new can be confirmed while the rest is taken back.
  const { data: keys, error } = await db().from("access_keys").select("id, workspace_id, scopes").eq(row.connection_id ? "connection_id" : "id", value).eq("created_by", actor.personId);
  if (error) throw new Error("The connection could not be read. Try again.");
  for (const k of keys ?? []) {
    const scopes = (k.scopes as string[]).filter((s) => !(AFTER_YES_SCOPES as string[]).includes(s));
    if (scopes.length === (k.scopes as string[]).length) continue;
    // A key keeps at least one scope: one that had nothing else is ended.
    const { error: e } = await db().from("access_keys").update(scopes.length ? { scopes } : { revoked_at: new Date().toISOString() }).eq("id", k.id);
    if (e) throw new Error("The permissions could not be taken away. Try again.");
  }
  await db().from("assistant_proposals").update({ state: "expired" }).eq("person_id", actor.personId).eq(column, value).eq("state", "open");
  const { data: rows } = await db().from("assistant_proposals").select("*").eq("person_id", actor.personId).eq(column, value)
    .gt("confirmed_at", new Date(Date.now() - UNDO_FOR).toISOString()).in("state", ["held", "confirmed", "done"]);
  const counts = { stopped: 0, undone: 0 };
  for (const r of (rows ?? []) as Row[]) {
    const out = await undoRow(r, handlers, r.access_key_id);
    if (out.outcome !== "nothing") counts[out.outcome]++;
  }
  return counts;
}


