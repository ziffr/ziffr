// An assistant connected by a person who has no Workspace yet (spec 0134, section 3, ticket #3605; GLOSSARY: Assistant Connection,
// Assistant Proposal). Such a connection has no Access Key, so it is no Actor anywhere: only the functions here accept it, and all
// it can do is prepare the person's first Workspace and, after their yes, make it. Security: it needs the permission ticked on the
// consent screen, which the database clears as the Workspace is made; it ends with a membership, a block, a removal or its end date.
import { randomBytes, randomUUID } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { sendActionNotice } from "./assistant-notices";
import { ASSISTANT_PROPOSALS_PER_DAY, fingerprintOf, MAX_ASSISTANT_PROPOSAL_ARGS, refuse, seal, sha256, unseal, type AssistantProposal, type ConfirmedChange, type Envelope } from "./assistant-proposals";
import { checkFirstWorkspace, makeFirstWorkspace, workspaceHandler, type NewWorkspaceArgs, type NewWorkspaceMade } from "./assistant-workspace";
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { db } from "./db";
import type { MailTransport } from "./mail";
import { personBlocked } from "./user-block";

/** A connection without a key that may still make its person's first Workspace. Not an Actor: nothing else accepts it. */
export type FirstConnection = { personId: string; connectionId: string; name: string };

/** The connection as it is now, or null: not offered here, removed, ended, used already, or its person blocked or a member somewhere. */
export async function firstConnectionNow(connectionId: string): Promise<FirstConnection | null> {
  if (!AFTER_A_YES_OFFERED) return null;
  const { data: c, error } = await db().from("assistant_connections")
    .select("id, person_id, expires_on, revoked_at, may_make_first_workspace, oauth_clients(name)").eq("id", connectionId).maybeSingle();
  if (error || !c || c.revoked_at || !c.may_make_first_workspace || (c.expires_on as string) < new Date().toISOString().slice(0, 10)) return null;
  const personId = c.person_id as string;
  if (!(await hasNoWorkspace(personId)) || (await personBlocked(personId))) return null;
  return { personId, connectionId: c.id as string, name: ((c.oauth_clients as unknown as { name: string } | null)?.name ?? "Assistant").slice(0, 80) };
}

/** Whether the person is a member of no Workspace, in any role, their own practice workspace aside (`practice_for`, as
 * isPracticeWorkspace reads it). The database counts the same way. Throws when that cannot be read. */
export async function hasNoWorkspace(personId: string): Promise<boolean> {
  const { count, error } = await db().from("memberships").select("workspaces!inner(practice_for)", { count: "exact", head: true })
    .eq("user_id", personId).is("workspaces.practice_for", null);
  if (error || count === null) throw new Error("Your Workspaces could not be read. Try again.");
  return count === 0;
}

/** Prepares the first Workspace to read back. Nothing is made. A newer proposal replaces the older one. */
export async function proposeFirstWorkspace(c: FirstConnection, input: unknown): Promise<AssistantProposal> {
  const text = JSON.stringify(input ?? null);
  if (text.length > MAX_ASSISTANT_PROPOSAL_ARGS) throw refuse("too_large");
  // The day's limit is taken before the check runs.
  const taken = await db().rpc("assistant_first_attempt", { p_connection: c.connectionId, p_person: c.personId, p_daily: ASSISTANT_PROPOSALS_PER_DAY });
  if (taken.error) throw new Error("The change could not be prepared.");
  if (taken.data !== true) throw refuse("limit");
  const checked = await checkFirstWorkspace(c.personId, c.connectionId, c.name, JSON.parse(text));
  const id = randomBytes(16).toString("base64url");
  const stored = { ...checked.args, weekStart: checked.args.weekStart === 0 ? "sunday" : "monday", organisation: checked.args.organisation ?? undefined, currency: checked.args.currency ?? undefined };
  const { error } = await db().from("assistant_connections").update({
    first_code_hash: sha256(id), first_args: await seal({ id: c.connectionId, workspaceId: null }, "args", JSON.stringify(stored)),
    first_fingerprint: fingerprintOf(id, checked), first_proposed_at: new Date().toISOString(),
  }).eq("id", c.connectionId).eq("person_id", c.personId);
  if (error) throw new Error("The change could not be prepared.");
  return { id, readBack: checked.readBack, facts: checked.facts, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() };
}

/** Confirms the first Workspace with nothing but its id: claimed in one statement, checked again, made at most once. */
export async function confirmFirstWorkspace(c: FirstConnection, id: unknown, transport?: MailTransport): Promise<ConfirmedChange> {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) throw refuse("unknown");
  const { data: row, error } = await db().from("assistant_connections").select("first_code_hash, first_args, first_fingerprint, first_proposed_at")
    .eq("id", c.connectionId).eq("person_id", c.personId).maybeSingle();
  if (error) throw new Error("The change could not be confirmed.");
  if (!row || row.first_code_hash !== sha256(id)) throw refuse("unknown");
  const age = Date.now() - new Date(row.first_proposed_at as string).getTime();
  if (age > 10 * 60_000) throw refuse("expired");
  if (age < 5_000) throw refuse("too_soon");
  const claimed = await db().from("assistant_connections").update({ first_code_hash: null }).eq("id", c.connectionId).eq("first_code_hash", sha256(id)).select("id");
  if (claimed.error) throw new Error("The change could not be confirmed.");
  if (!claimed.data?.length) throw refuse("busy");

  const input = await unseal({ id: c.connectionId, workspaceId: null }, "args", row.first_args as string);
  const checked = await checkFirstWorkspace(c.personId, c.connectionId, c.name, input);
  if (fingerprintOf(id, checked) !== row.first_fingerprint) throw refuse("changed");

  // Kept as an Assistant Proposal of the new key, so it is listed, can be undone and a repeated confirm answers the same.
  const rowId = randomUUID();
  let exists: { keyId: number; workspaceId: string } | null = null;
  let kept = false;
  const note = async (soFar: NewWorkspaceMade, keyId: number | null) => {
    if (keyId === null || kept) return;
    exists = { keyId, workspaceId: soFar.workspaceId };
    const now = new Date().toISOString();
    const { error: e } = await db().from("assistant_proposals").insert({
      id: rowId, code_hash: sha256(id), person_id: c.personId, access_key_id: keyId, connection_id: c.connectionId, workspace_id: null, kind: "workspace",
      args: await seal({ id: rowId, workspaceId: null }, "args", JSON.stringify(checked.args)), fingerprint: row.first_fingerprint as string,
      state: "confirmed", decided_at: now, confirmed_at: now, uses: { workspaces: 1 }, made: soFar,
    });
    if (e) throw new Error("What was made could not be written down.");
    kept = true;
  };
  let result: NewWorkspaceMade | null = null;
  let failure: unknown;
  try {
    result = await makeFirstWorkspace(c.personId, c.connectionId, c.name, input, note);
  } catch (e) {
    failure = e;
  }
  // Once the Workspace and its key exist, the person is told and the log is written however the rest went.
  const done = exists as { keyId: number; workspaceId: string } | null;
  if (done) {
    const what = workspaceHandler.notice!(checked.args as NewWorkspaceArgs, checked.facts).what;
    if (kept) {
      const outcome = result ? ({ a: result, w: what } satisfies Envelope) : { refusal: refuse("unsure").message, ran: true, w: what };
      const ended = await db().rpc("assistant_proposal_finish", { p_id: rowId, p_state: result ? "done" : "failed", p_result: await seal({ id: rowId, workspaceId: null }, "result", JSON.stringify(outcome)) });
      if (ended.error) console.error("Assistant Proposals: how one ended could not be written.");
    }
    const owner: Actor = { personId: c.personId, workspaceId: done.workspaceId, role: "owner" };
    const record = (kind: "assistant_proposal.confirmed" | "assistant_proposal.failed", details: Record<string, string> = {}) =>
      audit(owner, { kind, details: { change: "workspace", ...details }, accessKeyId: done.keyId }).catch(() => console.error("Assistant Proposals: a confirm could not be logged."));
    await record("assistant_proposal.confirmed");
    if (!result) await record("assistant_proposal.failed", { outcome: "unknown" });
    await sendActionNotice({ kind: "workspace", rowId, personId: c.personId, workspaceId: done.workspaceId, keyId: done.keyId, what, until: null }, transport)
      .catch(() => console.error("Assistant Proposals: a notice could not be sent."));
  }
  if (!result) {
    if (!done && (failure instanceof Refused || failure instanceof Forbidden)) throw failure;
    throw refuse("unsure");
  }
  return { kind: "workspace", state: "done", result, repeated: false };
}

/** The person's connections that still wait to make their first Workspace, so they can see and end them before they have one. */
export async function listMyFirstConnections(personId: string): Promise<{ id: string; name: string; expiresOn: string }[]> {
  const { data, error } = await db().from("assistant_connections").select("id, expires_on, oauth_clients(name)")
    .eq("person_id", personId).eq("may_make_first_workspace", true).is("revoked_at", null).gte("expires_on", new Date().toISOString().slice(0, 10)).order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error("Your assistants could not be read. Try again.");
  return (data ?? []).map((c) => ({ id: c.id as string, name: ((c.oauth_clients as unknown as { name: string } | null)?.name ?? "Assistant").slice(0, 80), expiresOn: c.expires_on as string }));
}

/** Ends one of the person's own waiting connections: its tokens are forgotten with it. Another person's id does nothing. */
export async function disconnectFirstConnection(personId: string, connectionId: unknown): Promise<void> {
  const id = String(connectionId ?? "");
  if (!(await listMyFirstConnections(personId)).some((c) => c.id === id)) throw new Forbidden();
  const { error } = await db().rpc("end_assistant_connection", { p_connection: id });
  if (error) throw new Error("The assistant could not be disconnected. Try again.");
}
