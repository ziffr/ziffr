// The Owner's side of Recipients (spec 0081, ticket #1711; GLOSSARY: Recipient, Release List, Publisher Domain, Feature Access):
// invite an address to a list, revoke it (its view freezes at that moment, or the Owner hides everything now), erase its data,
// and see who is on a list. Owner only; nobody else's Actor passes assertOwner, and a Recipient is not an Actor at all. Lapse
// (decision 7): inviting calls assertFeature and stops when access is missing; revoking, hiding, erasing and reading never do.
// Inviting needs a verified Publisher Domain whose DNS record is looked up again at that moment, counts the address among the
// distinct Recipients the Owner may tell (pending ones too), and is limited per hour. The address is sealed with the
// Workspace Key; what finds it again is the hash of its mailbox.
import { randomUUID } from "node:crypto";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { isAddress, sendMail, type MailTransport } from "@ziffr/core/mail";
import { neverRouted } from "@ziffr/core/practice";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { assertOwner, ownList } from "./release-lists";
import { assertPublisherDomainLive, type TxtResolver } from "./publisher-domain";
import { addressHashOf, INVITES_PER_HOUR } from "./recipient-rules";

const UNIQUE_VIOLATION = "23505";
const UUID = /^[0-9a-f-]{36}$/;

/** What the Owner sees of one Recipient of a list. */
export type RecipientView = { id: string; email: string; status: "pending" | "active" | "revoked"; invitedAt: string; activatedAt: string | null; revokedAt: string | null; hidden: boolean; confirmations: number };

/** Every list of this Owner, in any Workspace they own: the Recipients are counted across all of them (decision 8). */
async function ownerListIds(actor: Actor): Promise<string[]> {
  const { data, error } = await db().from("release_lists").select("id").eq("owner_id", actor.personId);
  if (error) throw new Error("The lists could not be read.");
  return (data ?? []).map((l) => l.id as string);
}

/** The Recipient's row, if it is on a list of this Owner; Forbidden otherwise, the same for one that does not exist. */
async function ownRecipient(actor: Actor, recipientId: unknown): Promise<{ id: string; list_id: string; address_hash: string; status: string }> {
  if (typeof recipientId !== "string" || !UUID.test(recipientId)) throw new Forbidden();
  const { data, error } = await db().from("release_list_recipients").select("id, list_id, address_hash, status").eq("workspace_id", actor.workspaceId).eq("id", recipientId).maybeSingle();
  if (error) throw new Error("The Recipient could not be read.");
  if (!data) throw new Forbidden();
  await ownList(actor, data.list_id);
  return data as { id: string; list_id: string; address_hash: string; status: string };
}

/** Invites an address to one of the Owner's lists and tells it, by email, where to ask for its sign-in link. Needs the Release
 * Lists feature, a verified Publisher Domain (its DNS record is looked up again here) and room among the Recipients the
 * Owner may tell. Returns whether the message could be sent: the invitation stands either way. */
export async function inviteRecipient(actor: Actor, listId: string, address: string, deps: { base: string; resolveTxt?: TxtResolver; transport?: MailTransport }): Promise<{ id: string; sent: boolean }> {
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const list = await ownList(actor, listId);
  const to = String(address ?? "").trim().toLowerCase();
  if (!isAddress(to) || neverRouted(to)) throw new Refused("Enter one email address.");
  const domain = await assertPublisherDomainLive(actor, { resolveTxt: deps.resolveTxt });
  const hash = addressHashOf(to);
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const recent = await db().from("release_list_recipients").select("id", { count: "exact", head: true }).eq("invited_by", actor.personId).gte("created_at", since);
  if (recent.error) throw new Error("The invitations could not be counted.");
  if ((recent.count ?? 0) >= INVITES_PER_HOUR) throw new Refused("Too many invitations for now. Wait a while, then invite again.");
  const ids = await ownerListIds(actor);
  const live = await db().from("release_list_recipients").select("list_id, address_hash").in("list_id", ids).in("status", ["pending", "active"]);
  if (live.error) throw new Error("The Recipients could not be read.");
  if ((live.data ?? []).some((r) => r.list_id === list.id && r.address_hash === hash)) throw new Refused("This address is already on the list.");
  // The cap counts distinct addresses across all the Owner's lists; an address already counted costs nothing more.
  const room = await assertFeature(actor, "release_list_recipients");
  const distinct = new Set((live.data ?? []).map((r) => r.address_hash as string));
  if (typeof room.value === "number" && !distinct.has(hash) && distinct.size >= room.value) throw new Refused(`Your plan allows ${room.value} Recipients. Revoke one, or ask for more.`);
  const id = randomUUID();
  const row = await sealRow("release_list_recipients", actor.workspaceId, { id, workspace_id: actor.workspaceId, list_id: list.id, email: to, address_hash: hash, status: "pending", invited_by: actor.personId });
  const { error } = await db().from("release_list_recipients").insert(row);
  if (error?.code === UNIQUE_VIOLATION) throw new Refused("This address is already on the list.");
  if (error) throw new Error("The Recipient could not be invited.");
  try {
    await sendMail({
      to, subject: `${domain} shares numbers with you`,
      text: `${domain} (verified) shares numbers with you on Ziffr, in the list "${list.name}".\n\nTo see them, open ${deps.base}/r and ask for a sign-in link for this address. Open the link in the same browser you asked from.\n\nIf you did not expect this, ignore this message: nothing happens until you ask for the link.`,
    }, actor.workspaceId, deps.transport);
    return { id, sent: true };
  } catch {
    return { id, sent: false };
  }
}

/** Ends a Recipient's access. Their view freezes at this moment: they keep every Release up to now, and none later. With
 * `hideEverything` they see nothing from now on. One that never signed in had no view and sees nothing. Owner only; never
 * needs the feature. */
export async function revokeRecipient(actor: Actor, recipientId: string, opts: { hideEverything?: boolean } = {}): Promise<void> {
  assertOwner(actor);
  const row = await ownRecipient(actor, recipientId);
  const now = new Date().toISOString();
  const { data, error } = await db().from("release_list_recipients").update({ status: "revoked", revoked_at: now, revoked_by: actor.personId, ...(opts.hideEverything === true ? { hidden_at: now } : {}) })
    .eq("id", row.id).in("status", ["pending", "active"]).select("id");
  if (error) throw new Error("The Recipient could not be revoked.");
  if (!data?.length) throw new Refused("This Recipient's access has ended already.");
}

/** Hides everything from a Recipient whose access ended: they keep nothing, not even what they saw. Owner only; never needs
 * the feature. */
export async function hideRecipientView(actor: Actor, recipientId: string): Promise<void> {
  assertOwner(actor);
  const row = await ownRecipient(actor, recipientId);
  const { data, error } = await db().from("release_list_recipients").update({ hidden_at: new Date().toISOString() }).eq("id", row.id).eq("status", "revoked").is("hidden_at", null).select("id");
  if (error) throw new Error("The Recipient could not be hidden.");
  if (!data?.length) throw new Refused("Only a Recipient whose access has ended can be hidden, and once.");
}

/** Erases a Recipient's data from this Owner's lists: their address, their confirmations and their links and sessions go, and
 * with them all access. Owner only; never needs the feature. Returns how many lists they were on. */
export async function eraseRecipientData(actor: Actor, recipientId: string): Promise<number> {
  assertOwner(actor);
  const row = await ownRecipient(actor, recipientId);
  const ids = await ownerListIds(actor);
  const { data, error } = await db().from("release_list_recipients").delete().eq("address_hash", row.address_hash).in("list_id", ids).select("id");
  if (error) throw new Error("The Recipient's data could not be erased.");
  return data?.length ?? 0;
}

/** The Recipients of one of the Owner's lists, newest first, with who confirmed how much. Owner only; reading never needs the feature. */
export async function listRecipients(actor: Actor, listId: string): Promise<RecipientView[]> {
  assertOwner(actor);
  const list = await ownList(actor, listId);
  const { data, error } = await db().from("release_list_recipients").select("id, email, status, created_at, activated_at, revoked_at, hidden_at").eq("workspace_id", actor.workspaceId).eq("list_id", list.id).in("status", ["pending", "active", "revoked"]).order("created_at", { ascending: false }).order("id");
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
    activatedAt: (r.activated_at as string | null) ?? null, revokedAt: (r.revoked_at as string | null) ?? null, hidden: Boolean(r.hidden_at), confirmations: counts.get(r.id as string) ?? 0,
  }));
}
