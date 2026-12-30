// A new Workspace from an assistant or a program (spec 0134, section 3, ticket #3604; GLOSSARY: Workspace, Assistant Connection,
// Assistant Proposal). Security: the rules of the app's own New workspace apply; the key the connection gets there holds only what
// the person ticked beforehand; a program's rate limit is counted in the database, in the same
// transaction that makes the Workspace.
import { assertMayActAfterYes } from "./after-a-yes";
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { assertScope, ASSISTANT_SCOPES, creatorOf, Forbidden, Refused, SCOPE_LABEL, type Actor, type KeyActor, type Scope } from "./actor";
import { checkKeyRequest, revokeAccessKey } from "./access-keys";
import { keyParts } from "./assistant-connections";
import { proposeChange, refuse, type AssistantProposal, type AssistantProposalHandler } from "./assistant-proposals";
import { quoted } from "./assistant-invitation";
import { audit } from "./audit-log";
import { db } from "./db";
import { setYearStart } from "./fiscal-year";
import type { MailTransport } from "./mail";
import { sendProgramWorkspaceNotice } from "./assistant-notices";
import { sendingLimit } from "./sending-limit";
import { unlinked } from "./mail-links";
import { newWorkspacePlacement, NOT_YOUR_ORGANISATION } from "./new-workspace-placement";
import { createWorkspace } from "./page-data";
import { newWorkspaceOffer, TrialRefused } from "./trials";
import { personBlockedIn } from "./user-block";
import { workspaceAllowanceRefusal } from "./workspace-allowance";
import { knownTimeZone, setWorkspaceClock, workspaceClock } from "./workspace-clock";
import { checkProfile } from "./workspace-profile";
import { setWorkspaceProfile, workspaceProfile } from "./workspace-settings";

/** A program has made as many Workspaces as it may for now (429); `retryAfter` is the seconds until there is room. */
export class WorkspacesRateLimited extends Refused {
  constructor(message: string, readonly retryAfter: number) {
    super(message);
    this.name = "WorkspacesRateLimited";
  }
}

/** What a new Workspace is asked for, checked. `timeZone` is empty only where it was not given. */
export type NewWorkspaceArgs = { name: string; organisation: string | null; timeZone: string; weekStart: 0 | 1; yearStartMonth: number; currency: string | null };

/** What a program or a Connection sent, held to the one shape this takes (untrusted); null when it is not. Links are taken out of the name. */
export function parseWorkspaceArgs(input: unknown): NewWorkspaceArgs | null {
  const o = input as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Object.keys(o).some((k) => !["name", "organisation", "timeZone", "weekStart", "yearStartMonth", "currency"].includes(k))) return null;
  const text = (v: unknown, max: number) => (v === undefined || v === null || v === "" ? null : typeof v === "string" && v.length <= max ? v.trim() : undefined);
  const name = typeof o.name === "string" && o.name.length <= 200 ? unlinked(o.name.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim()).trim().slice(0, 80) : "";
  const organisation = text(o.organisation, 120);
  const timeZone = text(o.timeZone, 64);
  const currency = text(o.currency, 8);
  const week = o.weekStart ?? "monday";
  const month = o.yearStartMonth ?? 1;
  if (!name || organisation === undefined || timeZone === undefined || currency === undefined) return null;
  if ((week !== "monday" && week !== "sunday") || !Number.isInteger(month) || (month as number) < 1 || (month as number) > 12) return null;
  return { name, organisation, timeZone: timeZone ?? "", weekStart: week === "sunday" ? 0 : 1, yearStartMonth: month as number, currency };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHAPE = 'Give a name and the time zone (such as "Europe/Berlin"), and where wanted organisation, weekStart ("monday" or "sunday"), yearStartMonth (1 to 12) and currency (such as "EUR").';

/** The key a Workspace is asked for with. `id` is null for a connection that has no key yet (a first Workspace, ticket #3605). */
type Key = { id: number | null; kind: string; name: string; connectionId: string | null };
/** Who asks: a person with their key's role, or the person of a connection without a key (no role anywhere yet). */
type Maker = { personId: string; role: Actor["role"] | null; key: Key };

/** The calling key's own row: what kind it is and which connection it belongs to. */
async function keyOf(actor: KeyActor): Promise<Key> {
  const { data, error } = await db().from("access_keys").select("id, kind, name, connection_id").eq("id", Number(actor.key.id)).eq("created_by", actor.personId).maybeSingle();
  if (error || !data) throw new Forbidden("This connection no longer works.");
  return { id: data.id as number, kind: data.kind as string, name: data.name as string, connectionId: (data.connection_id as string | null) ?? null };
}

/** What the key in a new Workspace of this connection may do: the person's ticks, checked as for any key of an Owner. */
async function scopesFor(personId: string, connectionId: string): Promise<Scope[]> {
  const { data, error } = await db().from("assistant_connections").select("new_workspace_scopes").eq("id", connectionId).eq("person_id", personId).is("revoked_at", null).maybeSingle();
  if (error || !data) throw new Forbidden("This connection no longer works.");
  // Never a default the person did not see: nothing stored, or nothing of it still offered, is refused.
  const scopes = ((data.new_workspace_scopes as Scope[] | null) ?? []).filter((s) => ASSISTANT_SCOPES.includes(s) && s !== "workspaces:create");
  if (!scopes.length) throw refuse("failed", "The person has not chosen what this assistant may do in Workspaces it creates. They choose it in Ziffr: Settings, Connected assistants, New workspaces.");
  return checkKeyRequest({ personId, workspaceId: "", role: "owner" }, scopes, new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), { assistant: true }).scopes;
}

/** What is read back and compared again at the yes. */
type Facts = NewWorkspaceArgs & { organisationId: string | null; organisationName: string | null; trial: string | null; scopes: Scope[] | null };

/** Every check of a new Workspace for this person and key, and what would be made. */
async function checked(actor: Omit<Maker, "key">, keyOfActor: () => Promise<Key>, input: unknown): Promise<{ key: Key; facts: Facts }> {
  const args = parseWorkspaceArgs(input);
  if (!args) throw refuse("invalid", SHAPE);
  if (actor.role === "guest") throw new Forbidden("A Guest creates nothing, so no Workspace either.");
  if (!args.timeZone) throw refuse("invalid", 'Ask the person which time zone the Workspace should use (such as "Europe/Berlin"): it decides what day it is and when people are asked.');
  if (!knownTimeZone(args.timeZone)) throw refuse("invalid", 'That time zone is not known. Give one such as "Europe/Berlin" or "America/New_York".');
  if (args.currency && !checkProfile({ currency: args.currency }).ok) throw refuse("invalid", 'That currency is not on the list. Give a code such as "EUR" or "USD", or leave it out.');
  const key = await keyOfActor();
  if (key.kind === "assistant" && !key.connectionId) throw refuse("failed", "This connection is an older one. Connect the assistant again in Ziffr, then it can create Workspaces.");
  const placement = await newWorkspacePlacement(actor.personId);
  if (placement.kind === "full") throw refuse("limit", workspaceAllowanceRefusal(placement.allowance, placement.allowance));
  const choices = placement.kind === "pick" ? placement.organisations : placement.kind === "one" ? [placement.organisation] : [];
  const wanted = args.organisation?.toLowerCase();
  const found = choices.filter((o) => o.id === args.organisation || o.name.toLowerCase() === wanted);
  if (args.organisation && found.length !== 1) throw refuse("invalid", choices.length ? `${NOT_YOUR_ORGANISATION} The choices: ${choices.map((o) => `${quoted(o.name)} (${o.id})`).join(", ")}.` : NOT_YOUR_ORGANISATION);
  if (!args.organisation && placement.kind === "pick") throw refuse("invalid", `Ask the person which Organisation it joins: ${choices.map((o) => `${quoted(o.name)} (${o.id})`).join(", ")}.`);
  const organisation = found[0] ?? (placement.kind === "one" ? placement.organisation : null);
  const offer = await newWorkspaceOffer(actor.personId, organisation?.id);
  if (offer.refused) throw refuse("limit", offer.words ?? "You cannot create a Workspace now.");
  return {
    key,
    facts: {
      ...args, organisationId: organisation?.id ?? null, organisationName: organisation?.name ?? (placement.kind === "new" ? placement.name : null), trial: offer.words,
      scopes: key.connectionId ? await scopesFor(actor.personId, key.connectionId) : null,
    },
  };
}

function readBack(f: Facts): string {
  const where = f.organisationName ? ` in the Organisation ${quoted(f.organisationName)}` : "";
  const reach = f.scopes ? `In it, this assistant may: ${f.scopes.map((s) => SCOPE_LABEL[s]).join(", ")}.` : "The key used here will not reach it.";
  return [
    `Create the Workspace ${quoted(f.name)}${where}, with you as its Owner.`,
    `Time zone ${f.timeZone}, the week starts on ${f.weekStart === 0 ? "Sunday" : "Monday"}, the year starts in ${MONTHS[f.yearStartMonth - 1]}${f.currency ? `, currency ${f.currency}` : ""}.`,
    f.trial ?? "",
    "No plan is started and nothing is bought.",
    reach,
  ].filter(Boolean).join(" ");
}

/** What making one answers. `reached`: whether the caller's own connection has it now. */
export type NewWorkspaceMade = { workspaceId: string; name: string; reached: boolean; note: string };

/** Makes the Workspace by the app's own rules, with the connection's key in the same transaction, then its settings. */
async function make(actor: Pick<Maker, "personId">, key: Key, f: Facts, made?: (soFar: NewWorkspaceMade, keyId: number | null) => Promise<void>): Promise<NewWorkspaceMade> {
  const parts = key.connectionId ? keyParts() : null;
  let keyId: number | null = null;
  // A trial refused by the database (someone was quicker) is a limit like the others, not a fault.
  const trialAsLimit = (e: unknown): never => { throw e instanceof TrialRefused ? refuse("limit", e.message) : e; };
  // The key's two Audit Log lines, written as soon as the Workspace stands, also when a later step throws.
  let existing: string | null = null;
  const logMade = async (workspaceId: string) => {
    const owner: Actor = { personId: actor.personId, workspaceId, role: "owner" };
    if (keyId) await audit(owner, { kind: "assistant.connected", object: { type: "access_key", id: keyId, name: key.name }, details: { scopes: f.scopes ?? [], added_later: true } });
    await audit(owner, { kind: "assistant.workspace_created", object: { type: "workspace", id: workspaceId }, accessKeyId: key.id ?? (keyId === null ? undefined : keyId) });
  };
  const logAndThrow = async (e: unknown): Promise<never> => {
    if (existing) await logMade(existing);
    return trialAsLimit(e);
  };
  const workspaceId = await createWorkspace(actor.personId, f.name, f.organisationId ?? undefined, async (w) => {
    // Without a key yet, the database also checks that this is still the one first Workspace of this connection.
    const what = { p_person: actor.personId, p_name: w.name, p_org: w.org, p_trial_days: w.trial?.days ?? null, p_trial_max: w.trial?.max ?? null, p_allowance: w.allowance };
    // A program's key is rate limited per person over all their keys; an assistant and the app are not.
    const limits = key.kind === "program" ? { perHour: await sendingLimit("programWorkspacesPerHour"), perDay: await sendingLimit("programWorkspacesPerDay") } : null;
    const { data, error } = limits
      ? await db().rpc("program_workspace_make", { ...what, p_per_hour: limits.perHour, p_per_day: limits.perDay })
      : await db().rpc(key.id === null ? "assistant_first_workspace_make" : "assistant_workspace_make", {
        ...what, p_daily: null, p_monthly: null, p_connection: key.connectionId, p_key_name: key.name, p_prefix: parts?.prefix ?? null, p_secret_hash: parts?.secret_hash ?? null, p_scopes: f.scopes,
      });
    if (error) return { data: null, error };
    const r = data as { answer: string; workspace_id?: string; key_id?: number | null; retry_after?: number };
    if (r.answer === "have_one") throw refuse("failed", "You have a Workspace by now. Connect the assistant again in Ziffr.");
    if (limits && (r.answer === "hourly" || r.answer === "daily")) {
      const [most, per] = r.answer === "hourly" ? [limits.perHour, "an hour"] : [limits.perDay, "a day"];
      const wait = r.retry_after ?? 3600;
      throw new WorkspacesRateLimited(`Programs may create ${most} Workspaces ${per} for one person, over all their keys, and that many have been created. Try again in ${wait < 120 ? "2 minutes" : wait < 7200 ? `${Math.ceil(wait / 60)} minutes` : `${Math.ceil(wait / 3600)} hours`}.`, wait);
    }
    keyId = r.key_id ?? null;
    if (r.answer === "ok") existing = r.workspace_id!;
    // Written down as soon as it exists, so it can be taken back even if what follows fails.
    if (r.answer === "ok") await made?.({ workspaceId: r.workspace_id!, name: w.name, reached: keyId !== null, note: "" }, keyId).catch(() => console.error("Assistant Proposals: what was made could not be written down."));
    return { data: r.answer === "ok" ? `ok:${r.workspace_id}` : r.answer, error: null };
  }).catch(logAndThrow);
  await made?.({ workspaceId, name: f.name, reached: keyId !== null, note: "" }, keyId).catch(logAndThrow);
  const owner: Actor = { personId: actor.personId, workspaceId, role: "owner" };
  let saved = true;
  try {
    // The Organisation the new Workspace joined may have paused this person (Organisation Block): nothing is then set as them.
    if (await personBlockedIn(actor.personId, workspaceId)) throw new Error("The person is paused in this Organisation.");
    const clock = await workspaceClock(owner);
    await setWorkspaceClock(owner, { ...clock, timeZone: f.timeZone, weekStart: f.weekStart });
    if (f.yearStartMonth !== 1) await setYearStart(owner, f.yearStartMonth);
    if (f.currency) await setWorkspaceProfile(owner, { ...(await workspaceProfile(owner)), currency: f.currency });
  } catch (e) {
    saved = false;
    console.error("The new Workspace's settings could not all be saved:", (e as Error).message);
  }
  await logMade(workspaceId);
  const reach = keyId
    ? "This connection reaches it now: name it by its id in the next calls."
    : "The key used here does not reach it: connect an assistant or make a key in the new Workspace.";
  return { workspaceId, name: f.name, reached: Boolean(keyId), note: `${reach}${saved ? "" : " Some of its settings could not be saved: check them in the Workspace's settings."}` };
}

const DELETE_IT = "To delete it, switch to it, then open Settings, then Workspace.";

/** Takes this connection's key in the Workspace it made away again. Only narrows access: the Workspace stays. */
async function takeKeyBack(by: { personId: string; connectionId?: string | null }, made: NewWorkspaceMade): Promise<number> {
  if (!by.connectionId) return 0;
  const { data, error } = await db().from("access_keys").select("id").eq("connection_id", by.connectionId).eq("workspace_id", made.workspaceId).eq("created_by", by.personId).is("revoked_at", null);
  if (error) throw new Error("The connection could not be read. Try again.");
  for (const k of data ?? []) await revokeAccessKey({ personId: by.personId, workspaceId: made.workspaceId, role: "owner" }, k.id as number);
  return data?.length ?? 0;
}

/** `propose_workspace` and its confirm. An assistant never deletes a Workspace: undoing takes its own access to the new one away,
 * and the words say where its Owner deletes it. */
export const workspaceHandler: AssistantProposalHandler<NewWorkspaceArgs, NewWorkspaceMade> = {
  kind: "workspace",
  newWorkspace: true,
  /** Checks the request and answers what to read back. */
  async check(actor: KeyActor, input) {
    await assertMayActAfterYes(actor, "workspaces:create");
    // What was checked and stored once is checked again here: back to the shape a caller sends.
    const stored = input as unknown as { weekStart?: unknown };
    const wire = typeof stored?.weekStart === "number" ? { ...(input as object), weekStart: stored.weekStart === 0 ? "sunday" : "monday" } : input;
    const { facts } = await checked(actor, () => keyOf(actor), wire);
    return { readBack: readBack(facts), facts };
  },
  /** What the person is told by email. */
  // No link: Settings opens whichever Workspace the browser last had, so the words say to switch first.
  notice: (args) => ({ what: `created the Workspace ${quoted(args.name)}. If you did not want it, you delete it yourself: switch to the Workspace ${quoted(args.name)}, then open Settings, then Workspace.` }),
  /** The Workspace stays; this assistant's key in it goes. */
  async undo(by, args, made) {
    const gone = await takeKeyBack(by, made);
    return { kept: true, words: `${gone ? "This assistant no longer reaches the Workspace" : "Nothing of this assistant reaches the Workspace"} ${quoted(args.name)}. The Workspace stays. ${DELETE_IT}` };
  },
  /** Makes the Workspace after the yes. */
  async run(actor, args, made) {
    const wire = { ...args, weekStart: args.weekStart === 0 ? "sunday" : "monday" };
    const { key, facts } = await checked(actor, () => keyOf(actor), wire);
    return make(actor, key, facts, made);
  },
};

/** Prepares a new Workspace to read back. Nothing is made. */
export async function proposeWorkspace(actor: KeyActor, input: unknown): Promise<AssistantProposal> {
  // A shape that is not one is refused before it counts as a proposal; a missing time zone is asked for by the check.
  const args = parseWorkspaceArgs(input);
  if (!args) throw refuse("invalid", SHAPE);
  return proposeChange(actor, workspaceHandler, args);
}

/** A program makes a Workspace at once (POST /api/v1/workspaces): no spoken yes, so never for an assistant's connection, which
 * proposes and confirms instead. The same rules and limits apply, and a rate limit per person over all their keys
 * (`WorkspacesRateLimited`); the key does not reach the new Workspace. */
export async function createWorkspaceByProgram(actor: KeyActor, input: unknown, transport?: MailTransport): Promise<NewWorkspaceMade> {
  if (!AFTER_A_YES_OFFERED) throw new Forbidden("Creating a Workspace by key is not offered yet. Create it in Ziffr.");
  assertScope(actor, "workspaces:create");
  const key = await keyOf(actor);
  if (key.kind === "assistant") throw new Refused("An assistant asks first: use propose_workspace, then confirm_proposal.");
  const { facts } = await checked(actor, () => Promise.resolve(key), input);
  const done = await make(actor, key, facts);
  // In the key's own Workspace too, naming the key only: its Admins need not learn the new Workspace.
  await audit(creatorOf(actor), { kind: "assistant.workspace_created", object: { type: "access_key", id: key.id!, name: key.name }, accessKeyId: key.id! });
  await sendProgramWorkspaceNotice(actor.personId, actor.workspaceId, key.name, quoted(done.name), transport).catch(() => console.error("A notice about a new Workspace could not be sent."));
  return done;
}

/** The key a connection without one will have: named after the assistant's registration. */
const keyToBe = (name: string, connectionId: string): Key => ({ id: null, kind: "assistant", name, connectionId });

/** The checks of a first Workspace (no key yet) and what would be made. The arguments are as a caller or the store sends them. */
export async function checkFirstWorkspace(personId: string, connectionId: string, keyName: string, input: unknown): Promise<{ readBack: string; args: NewWorkspaceArgs; facts: Facts }> {
  const args = parseWorkspaceArgs(input);
  if (!args) throw refuse("invalid", SHAPE);
  const { facts } = await checked({ personId, role: null }, () => Promise.resolve(keyToBe(keyName, connectionId)), input);
  return { readBack: readBack(facts), args, facts };
}

/** Makes the first Workspace after the yes; every check runs again, and the database makes it at most once. */
export async function makeFirstWorkspace(personId: string, connectionId: string, keyName: string, input: unknown, made: (soFar: NewWorkspaceMade, keyId: number | null) => Promise<void>): Promise<NewWorkspaceMade> {
  const { key, facts } = await checked({ personId, role: null }, () => Promise.resolve(keyToBe(keyName, connectionId)), input);
  return make({ personId }, key, facts, made);
}
