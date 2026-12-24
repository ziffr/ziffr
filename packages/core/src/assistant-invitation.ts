// Invite by spoken yes (spec 0134, section 4, ticket #3601; GLOSSARY: Assistant Proposal, Invitation): one invitation, as a Guest or a
// Member, with up to 10 Metrics or dashboards the person owns as views. Security: an address outside, so it waits 5 minutes after the
// yes; every check of the app's own invitation runs at the proposal, at the yes and when it leaves; the answer never holds the link.
// In the same yes the figures of the shared Metrics and one Task about one of them may wait until the person joins
// (assistant-after-joining.ts).
import { assertMayActAfterYes } from "./after-a-yes";
import { assertScope, can, creatorOf, Forbidden, type KeyActor } from "./actor";
import { MAX_ASK_TEXT } from "./api-actions";
import { db } from "./db";
import { getMetrics } from "./workspace-data";
import { isPeriodWord } from "./period-words";
import { periodLabel } from "./periods";
import { keyWords } from "./plain-words";
import { wordedPeriod } from "./worded-period";
import { yearStartFor } from "./fiscal-year";
import { isSealed } from "./workspace-keys";
import { openOne, UNREADABLE_METRIC } from "./sealed-columns";
import { assertMayInvite, inviteWithShares, myInvitations, withdrawOwnInvitation, type MyInvitation } from "./invitations";
import { unlinked } from "./mail-links";
import { assertMayShareWithInvitee, dashboardMetricIds } from "./sharing";
import { NEW_WORKSPACE_INVITATIONS, NEW_WORKSPACE_INVITATIONS_MAX, proposeChange, refuse, type AssistantProposalHandler, type AssistantProposal } from "./assistant-proposals";

/** The most Metrics and dashboards one invitation may carry. */
export const INVITE_SHARES_MAX = 10;

/** What an invitation proposal stores, checked. */
export type InvitationArgs = {
  email: string; role: "guest" | "member"; shares: { type: "metric" | "dashboard"; id: number }[];
  /** The latest figures of the shared Metrics, sent when they join. */
  figures?: boolean;
  /** A Task about one of the shared Metrics, asked when they join; its period is fixed at the proposal. */
  task?: { metric: number; text: string; period?: string; due?: string | null };
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** What a Connection sent, held to the one shape this takes (untrusted: sizes, types and no other fields); null when it is not. */
export function invitationArgs(input: unknown): InvitationArgs | null {
  const o = input as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Object.keys(o).some((k) => !["email", "role", "shares", "figures", "task"].includes(k))) return null;
  const email = typeof o.email === "string" ? o.email.trim().toLowerCase() : "";
  const role = o.role ?? "guest";
  const shares = o.shares ?? [];
  if (!email || email.length > 254 || (role !== "guest" && role !== "member") || !Array.isArray(shares) || shares.length > INVITE_SHARES_MAX) return null;
  const clean: InvitationArgs["shares"] = [];
  for (const x of shares as Record<string, unknown>[]) {
    if (!x || (x.type !== "metric" && x.type !== "dashboard") || !Number.isSafeInteger(x.id) || (x.id as number) < 1 || Object.keys(x).length !== 2) return null;
    clean.push({ type: x.type, id: x.id as number });
  }
  if (o.figures !== undefined && typeof o.figures !== "boolean") return null;
  const out: InvitationArgs = { email, role, shares: clean, ...(o.figures ? { figures: true } : {}) };
  if (o.task !== undefined && o.task !== null) {
    const t = o.task as Record<string, unknown>;
    if (typeof t !== "object" || Object.keys(t).some((k) => !["metric", "text", "period", "due"].includes(k))) return null;
    if (!Number.isSafeInteger(t.metric) || (t.metric as number) < 1 || typeof t.text !== "string" || t.text.length > MAX_ASK_TEXT) return null;
    if (t.period !== undefined && !isDay(t.period) && !isPeriodWord(t.period)) return null;
    if (t.due !== undefined && t.due !== null && !isDay(t.due)) return null;
    out.task = { metric: t.metric as number, text: t.text, ...(t.period === undefined ? {} : { period: t.period as string }), ...(t.due ? { due: t.due as string } : {}) };
  }
  return out;
}
type Facts = { email: string; role: "guest" | "member"; shares: { type: "metric" | "dashboard"; id: number; name: string; metrics: number | null }[]; figures?: boolean; task?: { metric: number; text: string; period: string; due: string | null } };

/** A name inside Ziffr's own words: one line, no control or direction characters, no links, at most 80 characters, quoted. */
export const quoted = (name: string) => `“${unlinked(name.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/["“”]/g, "'").replace(/\s+/g, " ").trim()).slice(0, 80)}”`;

const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);
const named = (s: Facts["shares"][number]) => (s.type === "metric" ? quoted(s.name) : `the dashboard ${quoted(s.name)} (${s.metrics} ${s.metrics === 1 ? "Metric" : "Metrics"})`);
const as = (role: Facts["role"]) => (role === "guest" ? "a Guest" : "a Member");

/** The invitations by spoken yes so far into a Workspace an assistant made in the last 24 hours; 0 for any other. */
async function newWorkspaceInvitations(workspaceId: string): Promise<number> {
  const { data: made, error } = await db().from("assistant_workspace_creations").select("id").eq("workspace_id", workspaceId).gt("created_at", new Date(Date.now() - 24 * 3600_000).toISOString()).limit(1);
  if (error) throw new Error("The day's limits could not be read.");
  if (!made?.length) return 0;
  const { data, error: e } = await db().from("assistant_proposals").select("uses").eq("workspace_id", workspaceId).not("confirmed_at", "is", null);
  if (e) throw new Error("The day's limits could not be read.");
  return (data ?? []).reduce((n, r) => n + Number((r.uses as { invitations?: number } | null)?.invitations ?? 0), 0);
}

/** `propose_invitation` and its confirm. */
export const invitationHandler: AssistantProposalHandler<InvitationArgs, { invitationId: number; emailed: boolean }> = {
  kind: "invitation",
  holdMinutes: 5,
  /** Every check of the invitation and the words to read back. */
  async check(actor: KeyActor, input) {
    const args = invitationArgs(input);
    if (!args) throw refuse("invalid", `Give an email address, the role "guest" or "member", and at most ${INVITE_SHARES_MAX} Metrics or dashboards by id. A task needs a Metric id and its words; dates are YYYY-MM-DD.`);
    await assertMayActAfterYes(actor, "people:invite");
    if (args.shares.length) await assertMayActAfterYes(actor, "shares:confirm");
    // What waits needs its own permission now as well as when it leaves.
    if (args.figures) await assertMayActAfterYes(actor, "figures:send");
    if (args.task) assertScope(actor, "actions:ask");
    const sharedMetrics = args.shares.filter((s) => s.type === "metric").map((s) => s.id);
    if (args.figures && !sharedMetrics.length) throw refuse("invalid", "Figures go only for Metrics shared in the same invitation. Name those Metrics.");
    if (args.task && !sharedMetrics.includes(args.task.metric)) throw refuse("invalid", "A task is about one of the Metrics shared in the same invitation.");
    // Letters that only look like others could not be told apart when read aloud.
    if (!/^[\x21-\x7e]+$/.test(args.email)) throw refuse("address", "That address has letters that cannot be checked by ear. Invite it in Ziffr.");
    const person = creatorOf(actor);
    // Refused early where a new Workspace has had its three; the confirm counts again under a lock.
    if ((await newWorkspaceInvitations(person.workspaceId)) >= NEW_WORKSPACE_INVITATIONS_MAX) throw refuse("limit", NEW_WORKSPACE_INVITATIONS);
    const email = await assertMayInvite(person, { email: args.email, role: args.role });
    const { data: known } = await db().from("profiles").select("id").eq("email", email);
    if (known?.length) {
      const { data: member } = await db().from("memberships").select("user_id").eq("workspace_id", person.workspaceId).in("user_id", known.map((k) => k.id as string)).limit(1);
      if (member?.length) throw refuse("member", "That address belongs to someone who is in this Workspace already. Share with them instead.");
    }
    const shares: Facts["shares"] = [];
    const within: [number, number[]][] = [];
    const seen = new Set<string>();
    for (const s of args.shares) {
      if (seen.has(`${s.type}:${s.id}`)) continue;
      seen.add(`${s.type}:${s.id}`);
      if (!can(person, "share")) throw new Forbidden();
      await assertMayShareWithInvitee(person, s.type, s.id, "viewer", args.role === "guest");
      const table = s.type === "metric" ? "metrics" : "dashboards";
      const { data: row } = await db().from(table).select("id, name").eq("id", s.id).eq("workspace_id", person.workspaceId).maybeSingle();
      if (!row) throw new Forbidden();
      // The name is read back and emailed: never ciphertext or a placeholder in its place.
      const data = await openOne(table, person.workspaceId, row).catch(() => null);
      const name = data?.name as string | null | undefined;
      if (!name || isSealed(name) || name === UNREADABLE_METRIC) throw refuse("failed", "The name of one of these could not be read, so it cannot be read back to you. Share it in Ziffr.");
      const ids = s.type === "dashboard" ? [...new Set(await dashboardMetricIds(person.workspaceId, s.id))].sort((a, b) => a - b) : null;
      // The count is read out; which Metrics they are must still hold too, and is not sent.
      if (ids) within.push([s.id, ids]);
      const metrics = ids?.length ?? null;
      shares.push({ type: s.type, id: s.id, name, metrics });
    }
    let after = "";
    let task: Facts["task"];
    if (args.figures) after += `the latest figures of ${list(shares.filter((s) => s.type === "metric").map(named))}`;
    if (args.task) {
      const t = args.task;
      const words = keyWords(t.text).trim();
      const metric = (await getMetrics(person.workspaceId)).find((m) => m.id === t.metric);
      if (!words || !metric || !isDay(t.period)) throw refuse("invalid", "Say what the task is, in words.");
      const about = shares.find((s) => s.type === "metric" && s.id === t.metric)!;
      const label = periodLabel(t.period, metric.period, await yearStartFor(person.workspaceId, metric.period));
      task = { metric: t.metric, text: words, period: t.period, due: t.due ?? null };
      after += `${after ? ", and " : ""}a Task about ${quoted(about.name)} for ${label}: “${words.replace(/["“”]/g, "'")}”${t.due ? `, due ${t.due}` : ""}`;
    }
    const later = after ? ` Once they have joined, they also get ${after}. Nothing of that goes before they join, and you are told if it cannot go then.` : "";
    const see = shares.length ? ` They will see ${list(shares.map(named))}.` : "";
    const everyone = args.role === "member" ? " As a Member they also see everything shared with Everyone." : "";
    const readBack = `Invite ${email} as ${as(args.role)}.${see}${everyone}${later} The email leaves 5 minutes after your yes; until then you can stop it.`;
    return { readBack, facts: { email, role: args.role, shares, ...(args.figures ? { figures: true } : {}), ...(task ? { task } : {}) } satisfies Facts, unsaid: within };
  },
  // What is stored is what the Connection sent, held to its shape again here: a role left out is Guest, shares left out are none.
  /** Makes the invitation and its Shares. */
  async run(actor, stored, made) {
    const args = invitationArgs(stored)!;
    const shares = [...new Map(args.shares.map((s) => [`${s.type}:${s.id}`, s])).values()];
    return inviteWithShares(creatorOf(actor), { email: args.email, role: args.role, shares }, undefined, made && ((invitationId) => made({ invitationId, emailed: false })));
  },
  /** What it counts against the day's limits. */
  uses(stored) {
    const a = invitationArgs(stored)!;
    return { invitations: 1, new_addresses: 1, shares: new Set(a.shares.map((s) => `${s.type}:${s.id}`)).size, ...(a.figures ? { figures: 1 } : {}) };
  },
  /** The words of the emails to the person and to Owners. */
  notice(_args, facts) {
    const f = facts as Facts;
    const things = f.shares.length ? `, with ${list(f.shares.map(named))}` : "";
    const count = f.shares.length ? `, with ${f.shares.length} ${f.shares.length === 1 ? "thing" : "things"} shared` : "";
    const later = [f.figures ? "figures" : "", f.task ? "a Task" : ""].filter(Boolean).join(" and ");
    const then = later ? ` Once they join, they also get ${later}.` : "";
    return { what: `an invitation of ${f.email} as ${as(f.role)}${things}.${then}`, owners: `an invitation of ${f.email} as ${as(f.role)}${count}.${then} It leaves after 5 minutes.` };
  },
  /** Revokes the invitation while nobody accepted it. */
  async undo(by, _args, result) {
    if (!by.workspaceId || !result?.invitationId) return { words: "The invitation could not be found from here. Look under Members.", stays: "whoever it went to" };
    return withdrawOwnInvitation({ personId: by.personId, workspaceId: by.workspaceId }, result.invitationId);
  },
};

/** `propose_invitation`: checked and read back, nothing made. */
export async function proposeInvitation(actor: KeyActor, input: unknown): Promise<AssistantProposal> {
  return proposeChange(actor, invitationHandler, (await withTaskPeriod(actor, input)) as InvitationArgs);
}

/** Fixes the Task's period at the proposal ("current" when none was given), so that joining later does not move it. Only for a
 * Metric the person owns, so that the words of a refusal tell nothing of another one; the check refuses every other. */
async function withTaskPeriod(actor: KeyActor, input: unknown): Promise<unknown> {
  const args = invitationArgs(input);
  if (!args?.task || isDay(args.task.period)) return input;
  const metric = (await getMetrics(actor.workspaceId)).find((m) => m.id === args.task!.metric && m.owner_id === actor.personId);
  if (!metric) return input;
  const word = args.task.period ?? "current";
  if (!isPeriodWord(word)) return input;
  const worded = await wordedPeriod(actor.workspaceId, metric, word, true);
  if (!worded.ok) throw refuse("invalid", worded.detail);
  return { ...args, task: { ...args.task, period: worded.period } };
}

/** `list_invitations`: the invitations this person made, with whether each was accepted. */
export async function assistantInvitations(actor: KeyActor): Promise<MyInvitation[]> {
  await assertMayActAfterYes(actor, "people:invite");
  return myInvitations(creatorOf(actor));
}
