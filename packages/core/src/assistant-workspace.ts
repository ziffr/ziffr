// A new Workspace from an assistant or a program (spec 0134, section 3, ticket #3604; GLOSSARY: Workspace, Assistant Connection,
// Assistant Proposal). Security: the rules of the app's own New workspace apply; the key the connection gets there holds only what
// the person ticked beforehand; limits are counted in the database, in the same transaction that makes the Workspace.
import { assertMayActAfterYes } from "./after-a-yes";
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { NEW_WORKSPACE_SCOPES, assertScope, ASSISTANT_SCOPES, Forbidden, Refused, SCOPE_LABEL, type Actor, type KeyActor, type Scope } from "./actor";
import { checkKeyRequest } from "./access-keys";
import { keyParts } from "./assistant-connections";
import { assistantLimits, proposeChange, refuse, type AssistantProposal, type AssistantProposalHandler } from "./assistant-proposals";
import { quoted } from "./assistant-invitation";
import { audit } from "./audit-log";
import { db } from "./db";
import { linkTo } from "./deliveries";
import { setYearStart } from "./fiscal-year";
import { unlinked } from "./mail-links";
import { newWorkspacePlacement, NOT_YOUR_ORGANISATION } from "./new-workspace-placement";
import { createWorkspace } from "./page-data";
import { sendingLimit } from "./sending-limit";
import { newWorkspaceOffer } from "./trials";
import { workspaceAllowanceRefusal } from "./workspace-allowance";
import { knownTimeZone, setWorkspaceClock, workspaceClock } from "./workspace-clock";
import { checkProfile } from "./workspace-profile";
import { setWorkspaceProfile, workspaceProfile } from "./workspace-settings";

/** The most Workspaces one connection reaches (spec 0089). */
const PER_CONNECTION = 10;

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

type Key = { id: number; kind: string; name: string; connectionId: string | null };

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
  const ticked = ((data.new_workspace_scopes as string[] | null) ?? NEW_WORKSPACE_SCOPES) as Scope[];
  const scopes = ticked.filter((s) => ASSISTANT_SCOPES.includes(s));
  return checkKeyRequest({ personId, workspaceId: "", role: "owner" }, scopes.length ? scopes : NEW_WORKSPACE_SCOPES, new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), { assistant: true }).scopes;
}

/** What is read back and compared again at the yes. */
type Facts = NewWorkspaceArgs & { organisationId: string | null; organisationName: string | null; trial: string | null; scopes: Scope[] | null };

/** Every check of a new Workspace for this person and key, and what would be made. */
async function checked(actor: KeyActor, input: unknown): Promise<{ key: Key; facts: Facts }> {
  const args = parseWorkspaceArgs(input);
  if (!args) throw refuse("invalid", SHAPE);
  if (actor.role === "guest") throw new Forbidden("A Guest creates nothing, so no Workspace either.");
  if (!args.timeZone) throw refuse("invalid", 'Ask the person which time zone the Workspace should use (such as "Europe/Berlin"): it decides what day it is and when people are asked.');
  if (!knownTimeZone(args.timeZone)) throw refuse("invalid", 'That time zone is not known. Give one such as "Europe/Berlin" or "America/New_York".');
  if (args.currency && !checkProfile({ currency: args.currency }).ok) throw refuse("invalid", 'That currency is not on the list. Give a code such as "EUR" or "USD", or leave it out.');
  const key = await keyOf(actor);
  if (key.kind === "assistant" && !key.connectionId) throw refuse("failed", "This connection is an older one. Connect the assistant again in Ziffr, then it can create Workspaces.");
  if (key.connectionId) {
    const { count, error } = await db().from("access_keys").select("id", { count: "exact", head: true }).eq("connection_id", key.connectionId).is("revoked_at", null);
    if (error || count === null) throw new Error("The connection could not be read.");
    if (count >= PER_CONNECTION) throw refuse("limit", `This connection reaches ${PER_CONNECTION} Workspaces already, the most it can. Remove one from it in Ziffr first.`);
  }
  const placement = await newWorkspacePlacement(actor.personId);
  if (placement.kind === "full") throw refuse("limit", workspaceAllowanceRefusal(placement.allowance, placement.allowance));
  const choices = placement.kind === "pick" ? placement.organisations : placement.kind === "one" ? [placement.organisation] : [];
  const wanted = args.organisation?.toLowerCase();
  const found = choices.filter((o) => o.id === args.organisation || o.name.toLowerCase() === wanted);
  if (args.organisation && found.length !== 1) throw refuse("invalid", choices.length ? `${NOT_YOUR_ORGANISATION} The choices: ${choices.map((o) => `${quoted(o.name)} (${o.id})`).join(", ")}.` : NOT_YOUR_ORGANISATION);
  if (!args.organisation && placement.kind === "pick") throw refuse("invalid", `Ask the person which Organisation it joins: ${choices.map((o) => `${quoted(o.name)} (${o.id})`).join(", ")}.`);
  const organisation = found[0] ?? (placement.kind === "one" ? placement.organisation : null);
  const offer = await newWorkspaceOffer(actor.personId);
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
async function make(actor: KeyActor, key: Key, f: Facts, made?: (soFar: NewWorkspaceMade) => Promise<void>): Promise<NewWorkspaceMade> {
  const limits = await assistantLimits();
  const monthly = await sendingLimit("assistantWorkspacesPerMonth");
  const parts = key.connectionId ? keyParts() : null;
  let keyId: number | null = null;
  const workspaceId = await createWorkspace(actor.personId, f.name, f.organisationId ?? undefined, async (w) => {
    const { data, error } = await db().rpc("assistant_workspace_make", {
      p_person: actor.personId, p_name: w.name, p_org: w.org, p_trial_days: w.trial?.days ?? null, p_trial_max: w.trial?.max ?? null, p_allowance: w.allowance,
      p_daily: limits.workspaces, p_monthly: monthly, p_connection: key.connectionId, p_key_name: key.name, p_prefix: parts?.prefix ?? null, p_secret_hash: parts?.secret_hash ?? null, p_scopes: f.scopes,
    });
    if (error) return { data: null, error };
    const r = data as { answer: string; workspace_id?: string; key_id?: number | null };
    if (r.answer === "daily") throw refuse("limit", "That is as many Workspaces as a day allows. Try again tomorrow, or create it in Ziffr.");
    if (r.answer === "monthly") throw refuse("limit", `That is as many Workspaces as 30 days allow (${monthly}). Create it in Ziffr.`);
    if (r.answer === "ten") throw refuse("limit", `This connection reaches ${PER_CONNECTION} Workspaces already, the most it can.`);
    keyId = r.key_id ?? null;
    return { data: r.answer === "ok" ? `ok:${r.workspace_id}` : r.answer, error: null };
  });
  await made?.({ workspaceId, name: f.name, reached: keyId !== null, note: "" });
  const owner: Actor = { personId: actor.personId, workspaceId, role: "owner" };
  let saved = true;
  try {
    const clock = await workspaceClock(owner);
    await setWorkspaceClock(owner, { ...clock, timeZone: f.timeZone, weekStart: f.weekStart });
    if (f.yearStartMonth !== 1) await setYearStart(owner, f.yearStartMonth);
    if (f.currency) await setWorkspaceProfile(owner, { ...(await workspaceProfile(owner)), currency: f.currency });
  } catch (e) {
    saved = false;
    console.error("The new Workspace's settings could not all be saved:", (e as Error).message);
  }
  if (keyId) await audit(owner, { kind: "assistant.connected", object: { type: "access_key", id: keyId, name: key.name }, details: { scopes: f.scopes ?? [], added_later: true } });
  await audit(owner, { kind: "assistant.workspace_created", object: { type: "workspace", id: workspaceId }, accessKeyId: key.id });
  const reach = keyId
    ? "This connection reaches it now: name it by its id in the next calls."
    : "The key used here does not reach it: connect an assistant or make a key in the new Workspace.";
  return { workspaceId, name: f.name, reached: Boolean(keyId), note: `${reach}${saved ? "" : " Some of its settings could not be saved: check them in the Workspace's settings."}` };
}

/** `propose_workspace` and its confirm. An assistant never deletes a Workspace, so there is nothing to undo: the notice says where
 * its Owner does. */
export const workspaceHandler: AssistantProposalHandler<NewWorkspaceArgs, NewWorkspaceMade> = {
  kind: "workspace",
  newWorkspace: true,
  /** Checks the request and answers what to read back. */
  async check(actor: KeyActor, input) {
    await assertMayActAfterYes(actor, "workspaces:create");
    // What was checked and stored once is checked again here: back to the shape a caller sends.
    const stored = input as unknown as { weekStart?: unknown };
    const wire = typeof stored?.weekStart === "number" ? { ...(input as object), weekStart: stored.weekStart === 0 ? "sunday" : "monday" } : input;
    const { facts } = await checked(actor, wire);
    return { readBack: readBack(facts), facts };
  },
  /** One Workspace of the day's limit. */
  uses: () => ({ workspaces: 1 }),
  /** What the person is told by email. */
  notice: (args) => ({ what: `created the Workspace ${quoted(args.name)}. If you did not want it, you delete it in that Workspace's settings: ${linkTo("/settings/workspace")}` }),
  /** Makes the Workspace after the yes. */
  async run(actor, args, made) {
    const wire = { ...args, weekStart: args.weekStart === 0 ? "sunday" : "monday" };
    const { key, facts } = await checked(actor, wire);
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
 * proposes and confirms instead. The same rules and limits apply; the key does not reach the new Workspace. */
export async function createWorkspaceByProgram(actor: KeyActor, input: unknown): Promise<NewWorkspaceMade> {
  if (!AFTER_A_YES_OFFERED) throw new Forbidden("Creating a Workspace by key is not offered yet. Create it in Ziffr.");
  assertScope(actor, "workspaces:create");
  const key = await keyOf(actor);
  if (key.kind === "assistant") throw new Refused("An assistant asks first: use propose_workspace, then confirm_proposal.");
  const { facts } = await checked(actor, input);
  return make(actor, key, facts);
}
