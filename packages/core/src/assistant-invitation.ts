// Invite by spoken yes (spec 0134, section 4, ticket #3601; GLOSSARY: Assistant Proposal, Invitation): one invitation, as a Guest or a
// Member, with up to 10 Metrics or dashboards the person owns as views. Security: an address outside, so it waits 5 minutes after the
// yes; every check of the app's own invitation runs at the proposal, at the yes and when it leaves; the answer never holds the link.
import { assertMayActAfterYes } from "./after-a-yes";
import { can, creatorOf, Forbidden, type KeyActor } from "./actor";
import { db } from "./db";
import { isSealed } from "./workspace-keys";
import { openOne, UNREADABLE_METRIC } from "./sealed-columns";
import { assertMayInvite, inviteWithShares, myInvitations, withdrawOwnInvitation, type MyInvitation } from "./invitations";
import { unlinked } from "./mail-links";
import { assertMayShareWithInvitee, dashboardMetricIds } from "./sharing";
import { NEW_WORKSPACE_INVITATIONS, NEW_WORKSPACE_INVITATIONS_MAX, proposeChange, refuse, type AssistantProposalHandler, type AssistantProposal } from "./assistant-proposals";

/** The most Metrics and dashboards one invitation may carry. */
export const INVITE_SHARES_MAX = 10;

/** What an invitation proposal stores, checked. */
export type InvitationArgs = { email: string; role: "guest" | "member"; shares: { type: "metric" | "dashboard"; id: number }[] };

/** What a Connection sent, held to the one shape this takes (untrusted: sizes, types and no other fields); null when it is not. */
function parseArgs(input: unknown): InvitationArgs | null {
  const o = input as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Object.keys(o).some((k) => !["email", "role", "shares"].includes(k))) return null;
  const email = typeof o.email === "string" ? o.email.trim().toLowerCase() : "";
  const role = o.role ?? "guest";
  const shares = o.shares ?? [];
  if (!email || email.length > 254 || (role !== "guest" && role !== "member") || !Array.isArray(shares) || shares.length > INVITE_SHARES_MAX) return null;
  const clean: InvitationArgs["shares"] = [];
  for (const x of shares as Record<string, unknown>[]) {
    if (!x || (x.type !== "metric" && x.type !== "dashboard") || !Number.isSafeInteger(x.id) || (x.id as number) < 1 || Object.keys(x).length !== 2) return null;
    clean.push({ type: x.type, id: x.id as number });
  }
  return { email, role, shares: clean };
}
type Facts = { email: string; role: "guest" | "member"; shares: { type: "metric" | "dashboard"; id: number; name: string; metrics: number | null }[] };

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
    const args = parseArgs(input);
    if (!args) throw refuse("invalid", `Give an email address, the role "guest" or "member", and at most ${INVITE_SHARES_MAX} Metrics or dashboards by id.`);
    await assertMayActAfterYes(actor, "people:invite");
    if (args.shares.length) await assertMayActAfterYes(actor, "shares:confirm");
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
    const see = shares.length ? ` They will see ${list(shares.map(named))}.` : "";
    const everyone = args.role === "member" ? " As a Member they also see everything shared with Everyone." : "";
    const readBack = `Invite ${email} as ${as(args.role)}.${see}${everyone} The email leaves 5 minutes after your yes; until then you can stop it.`;
    return { readBack, facts: { email, role: args.role, shares } satisfies Facts, unsaid: within };
  },
  // What is stored is what the Connection sent, held to its shape again here: a role left out is Guest, shares left out are none.
  /** Makes the invitation and its Shares. */
  async run(actor, stored, made) {
    const args = parseArgs(stored)!;
    const shares = [...new Map(args.shares.map((s) => [`${s.type}:${s.id}`, s])).values()];
    return inviteWithShares(creatorOf(actor), { email: args.email, role: args.role, shares }, undefined, made && ((invitationId) => made({ invitationId, emailed: false })));
  },
  /** What it counts against the day's limits. */
  uses: (stored) => ({ invitations: 1, new_addresses: 1, shares: new Set(parseArgs(stored)!.shares.map((s) => `${s.type}:${s.id}`)).size }),
  /** The words of the emails to the person and to Owners. */
  notice(_args, facts) {
    const f = facts as Facts;
    const things = f.shares.length ? `, with ${list(f.shares.map(named))}` : "";
    const count = f.shares.length ? `, with ${f.shares.length} ${f.shares.length === 1 ? "thing" : "things"} shared` : "";
    return { what: `an invitation of ${f.email} as ${as(f.role)}${things}.`, owners: `an invitation of ${f.email} as ${as(f.role)}${count}. It leaves after 5 minutes.` };
  },
  /** Revokes the invitation while nobody accepted it. */
  async undo(by, _args, result) {
    if (!by.workspaceId || !result?.invitationId) return { words: "The invitation could not be found from here. Look under Members.", stays: "whoever it went to" };
    return withdrawOwnInvitation({ personId: by.personId, workspaceId: by.workspaceId }, result.invitationId);
  },
};

/** `propose_invitation`: checked and read back, nothing made. */
export const proposeInvitation = (actor: KeyActor, input: unknown): Promise<AssistantProposal> => proposeChange(actor, invitationHandler, input as InvitationArgs);

/** `list_invitations`: the invitations this person made, with whether each was accepted. */
export async function assistantInvitations(actor: KeyActor): Promise<MyInvitation[]> {
  await assertMayActAfterYes(actor, "people:invite");
  return myInvitations(creatorOf(actor));
}
