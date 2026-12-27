// The Owner's side of Recipients (spec 0081, ticket #1711; GLOSSARY: Recipient, Release List, Publisher Domain, Feature Access):
// invite an address to a list, revoke it (its view freezes at that moment, or the Owner hides everything now), erase its data,
// and see who is on a list. Owner only; nobody else's Actor passes assertOwner, and a Recipient is not an Actor at all. Lapse
// (decision 7): inviting calls assertFeature and stops when access is missing; revoking, hiding, erasing and reading never do.
// Inviting needs a verified Publisher Domain whose DNS record is looked up again at that moment, counts the address among the
// distinct Recipients the Owner may tell (pending ones too), and is limited per hour. The address is sealed with the
// Workspace Key; what finds it again is the hash of its mailbox.
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { randomUUID } from "node:crypto";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { signInvitationStopToken } from "@ziffr/core/invitation-stop";
import { isAddress, mailboxKey, sendMail, type MailTransport } from "@ziffr/core/mail";
import { mailName } from "@ziffr/core/mail-links";
import { claimTrialReleaseMail } from "@ziffr/core/trial-release-lists";
import { assertMayLeave, neverRouted } from "@ziffr/core/practice";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { sendingLimit } from "@ziffr/core/sending-limit";
import { assertOwner, ownList } from "./release-lists";
import { assertPublisherDomainLive, type TxtResolver } from "./publisher-domain";
import { addressHashOf, exactAddress, exactHashOf, INVITES_PER_ADDRESS_PER_DAY, INVITES_PER_HOUR } from "./recipient-rules";

const UNIQUE_VIOLATION = "23505";
const UUID = /^[0-9a-f-]{36}$/;

/** What the Owner sees of one Recipient of a list. */
export type RecipientView = { id: string; email: string; status: "pending" | "active" | "revoked"; invitedAt: string; activatedAt: string | null; revokedAt: string | null; hidden: boolean; confirmations: number; invitationSent: boolean };

/** Every list of this Owner in this Workspace. Erasing is scoped to the Workspace it is asked in: the same address on the Owner's lists in another Workspace stays. */
async function ownerListIds(actor: Actor): Promise<string[]> {
  const { data, error } = await db().from("release_lists").select("id").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId);
  if (error) throw new Error("The lists could not be read.");
  return (data ?? []).map((l) => l.id as string);
}

/** The Recipient's row, if it is on a list of this Owner; Forbidden otherwise, the same for one that does not exist. */
async function ownRecipient(actor: Actor, recipientId: unknown): Promise<{ id: string; list_id: string; exact_hash: string; status: string }> {
  if (typeof recipientId !== "string" || !UUID.test(recipientId)) throw new Forbidden();
  const { data, error } = await db().from("release_list_recipients").select("id, list_id, exact_hash, status").eq("workspace_id", actor.workspaceId).eq("id", recipientId).maybeSingle();
  if (error) throw new Error("The Recipient could not be read.");
  if (!data) throw new Forbidden();
  await ownList(actor, data.list_id, { allowEnded: true });
  return data as { id: string; list_id: string; exact_hash: string; status: string };
}

/** Invites an address to one of the Owner's lists and tells it, by email, where to ask for its sign-in link. Needs the Release
 * Lists feature, a verified Publisher Domain (its DNS record is looked up again here) and room among the Recipients the
 * Owner may tell. The mail goes the way an Invitation of a person does: an address that asked not to be invited again gets
 * none, every mail carries the one-click stop link, and the mail is counted in a ledger that erasing never deletes (the
 * Owner's hourly limit, and the Workspace's and the address's daily limits). Cap and limits are checked and the Recipient made
 * in one database step, so invitations at once cannot pass them. Returns whether a message went out: the invitation stands
 * either way, and a stopped address is answered like a limit, so nothing says who asked to be left alone. */
export async function inviteRecipient(actor: Actor, listId: string, address: string, deps: { base: string; resolveTxt?: TxtResolver; transport?: MailTransport }): Promise<{ id: string; sent: boolean }> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const list = await ownList(actor, listId);
  // A Showcase Workspace invites nobody.
  await assertMayLeave(actor.workspaceId, "invitation");
  const to = exactAddress(String(address ?? ""));
  if (!isAddress(to) || neverRouted(to)) throw new Refused("Enter one email address.");
  const domain = await assertPublisherDomainLive(actor, { resolveTxt: deps.resolveTxt });
  const room = await assertFeature(actor, "release_list_recipients");
  const id = randomUUID();
  const row = await sealRow("release_list_recipients", actor.workspaceId, { id, workspace_id: actor.workspaceId, list_id: list.id, email: to, address_hash: addressHashOf(to), exact_hash: exactHashOf(to), status: "pending", invited_by: actor.personId });
  const stopToken = signInvitationStopToken(mailboxKey(to));
  const { data: claim, error } = await db().rpc("claim_recipient_invitation", {
    p_row: row, p_owner: actor.personId, p_mailbox_hash: addressHashOf(to), p_stop_key: mailboxKey(to), p_may_mail: stopToken !== null,
    p_cap: typeof room.value === "number" ? room.value : null, p_per_hour: INVITES_PER_HOUR, p_per_workspace: await sendingLimit("invitationsPerWorkspace"), p_per_address: INVITES_PER_ADDRESS_PER_DAY,
  });
  if (error?.code === UNIQUE_VIOLATION) throw new Refused("This address is already on the list.");
  if (error) throw new Error("The Recipient could not be invited.");
  if (claim === "duplicate") throw new Refused("This address is already on the list.");
  if (claim === "cap") throw new Refused(room.source === "trial" ? `A trial can tell ${room.value} Recipients. Revoke one, or upgrade.` : `Your plan allows ${room.value} Recipients. Revoke one, or ask for more.`);
  if (claim === "hourly") throw new Refused("Too many invitations for now. Wait a while, then invite again.");
  if (claim !== "ok" || !stopToken || !(await claimTrialReleaseMail(actor.workspaceId, true))) return { id, sent: false };
  const stopUrl = `${deps.base}/api/unsubscribe/invitations/${stopToken}`;
  try {
    await sendMail({
      to, subject: `${domain} shares numbers with you`, unsubscribe: stopUrl,
      text: `${domain} (verified) shares numbers with you on Ziffr, in the list "${mailName(list.name)}".\n\nTo see them, open ${deps.base}/r and ask for a sign-in link for this address. Open the link in the same browser you asked from.\n\nIf you did not expect this, ignore this message: nothing happens until you ask for the link.\n\nDo not invite me again (from any workspace on this Ziffr): ${stopUrl}`,
    }, actor.workspaceId, deps.transport);
    // Only now may notices go to this Recipient: an invitation that was held never makes them live for notices (spec 0081).
    await db().from("release_list_recipients").update({ invited_mail_at: new Date().toISOString() }).eq("id", id);
    return { id, sent: true };
  } catch {
    return { id, sent: false };
  }
}

/** Ends a Recipient's access. Their view freezes at this moment: they keep every Release up to now, and none later. With
 * `hideEverything` they see nothing from now on. One that never signed in had no view and sees nothing. Owner only; never
 * needs the feature. */
export async function revokeRecipient(actor: Actor, recipientId: string, opts: { hideEverything?: boolean } = {}): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const row = await ownRecipient(actor, recipientId);
  const now = new Date().toISOString();
  const { data, error } = await db().from("release_list_recipients").update({ status: "revoked", revoked_at: now, revoked_by: actor.personId, ...(opts.hideEverything === true ? { hidden_at: now } : {}) })
    .eq("id", row.id).in("status", ["pending", "active"]).select("id");
  if (error) throw new Error("The Recipient could not be revoked.");
  if (!data?.length) throw new Refused("This Recipient's access has ended already.");
  // "Hide everything" is for the address on this list, not for one row of it: an earlier, revoked invitation of the same address stays readable otherwise.
  if (opts.hideEverything === true) await hideRevokedRowsOf(row, now);
}

/** Hides every revoked row of this address on this list (it may have been invited and revoked more than once). Returns how many were newly hidden. */
async function hideRevokedRowsOf(row: { list_id: string; exact_hash: string }, at: string): Promise<number> {
  const { data, error } = await db().from("release_list_recipients").update({ hidden_at: at }).eq("list_id", row.list_id).eq("exact_hash", row.exact_hash).eq("status", "revoked").is("hidden_at", null).select("id");
  if (error) throw new Error("The Recipient could not be hidden.");
  return data?.length ?? 0;
}

/** Hides everything from a Recipient whose access ended: they keep nothing, not even what they saw. Owner only; never needs
 * the feature. */
export async function hideRecipientView(actor: Actor, recipientId: string): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const row = await ownRecipient(actor, recipientId);
  if (row.status !== "revoked" || (await hideRevokedRowsOf(row, new Date().toISOString())) === 0) throw new Refused("Only a Recipient whose access has ended can be hidden, and once.");
}

/** Erases a Recipient's data from this Owner's lists: their address, their confirmations and their links and sessions go, and
 * with them all access. Owner only; never needs the feature. Returns how many lists they were on. */
export async function eraseRecipientData(actor: Actor, recipientId: string): Promise<number> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const row = await ownRecipient(actor, recipientId);
  // The lists this Owner may manage: their own and the ended lists of this Workspace (ownRecipient passed for the row's list).
  const ended = await db().from("release_lists").select("id").eq("workspace_id", actor.workspaceId).is("owner_id", null);
  if (ended.error) throw new Error("The lists could not be read.");
  const ids = [...new Set([...(await ownerListIds(actor)), ...(ended.data ?? []).map((l) => l.id as string), row.list_id])];
  const { data, error } = await db().from("release_list_recipients").delete().eq("exact_hash", row.exact_hash).in("list_id", ids).select("id");
  if (error) throw new Error("The Recipient's data could not be erased.");
  // Nothing erased is no success: the Recipient must not be told, or believe, that their data went.
  if (!data?.length) throw new Refused("This Recipient's data could not be erased.");
  // Their notice rows (which hold the hash of the address) go with their Recipient rows, by a trigger; the ledger of notices (the budget) is never touched.
  return data?.length ?? 0;
}

/** The Recipients of one of the Owner's lists, newest first, with who confirmed how much. Owner only; reading never needs the feature. */
export async function listRecipients(actor: Actor, listId: string): Promise<RecipientView[]> {
  assertOwner(actor);
  const list = await ownList(actor, listId, { allowEnded: true });
  const { data, error } = await db().from("release_list_recipients").select("id, email, status, created_at, activated_at, revoked_at, hidden_at, invited_mail_at").eq("workspace_id", actor.workspaceId).eq("list_id", list.id).in("status", ["pending", "active", "revoked"]).order("created_at", { ascending: false }).order("id");
  if (error) throw new Error("The Recipients could not be read.");
  const rows = await openRows("release_list_recipients", actor.workspaceId, (data ?? []) as Record<string, unknown>[]);
  const ids = rows.map((r) => r.id as string);
  const counts = new Map<string, number>();
  if (ids.length) {
    const c = await db().from("release_confirmations").select("recipient_id").in("recipient_id", ids);
    if (c.error) throw new Error("The confirmations could not be read.");
    for (const r of c.data ?? []) counts.set(r.recipient_id as string, (counts.get(r.recipient_id as string) ?? 0) + 1);
  }
  return rows.map((r) => ({
    id: r.id as string, email: typeof r.email === "string" ? r.email : "", status: r.status as RecipientView["status"], invitedAt: r.created_at as string,
    activatedAt: (r.activated_at as string | null) ?? null, revokedAt: (r.revoked_at as string | null) ?? null, hidden: Boolean(r.hidden_at), confirmations: counts.get(r.id as string) ?? 0, invitationSent: Boolean(r.invited_mail_at),
  }));
}
