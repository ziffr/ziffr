// Invitations, domain joining and roles (GLOSSARY: Invitation, Domain Joining, Workspace Role, Contact). Owners and
// Admins invite and change roles; only Owners make or remove Owners, an Owner can transfer ownership, and a workspace
// never loses its last Owner.
// Joining by domain is off until an Owner sets the domain, and every request is approved by an Owner or Admin.
import { sendWhatWaited } from "./assistant-after-joining";
import { reassignOwnForecastTasks } from "./forecast-values";
import { LAST_OWNER_MESSAGE } from "./last-owner-message";
import { GuestAllowanceReached } from "./guest-allowance";
import { assertRoomToInvite, assertPeopleRoomInWorkspace, PeopleAllowanceReached, withPeopleRoom } from "./people-allowance";

/** withPeopleRoom for someone who is not a member yet (accepting): a refusal carries no headcount. */
const acceptRoom: typeof withPeopleRoom = async (...a) => { try { return await withPeopleRoom(...a); } catch (e) { throw e instanceof PeopleAllowanceReached || e instanceof GuestAllowanceReached ? e.asPlain() : e; } };
import { track } from "./analytics";
import { randomBytes } from "node:crypto";
import { hashToken } from "./link-token";
import { endOperationsExemptions } from "./installation-admins";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { sendingLimit } from "./sending-limit";
import { sendingLimitDefault } from "./sending-limits";
import { mailName } from "./mail-links";
import { openNames } from "./sealed-columns";
import { assertCan, Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { revokeKeysForGuestChange } from "./access-keys";
import { DEMO_WORKSPACE_ID } from "./team";
import { linkTo } from "./deliveries";
import { addressIn, brandedParts, sentByLine, isAddress, mailboxKey, mailOn, sendMail, type MailTransport, MAIL_NOT_ARRIVING } from "./mail";
import { holdOf } from "./held-sending";
import { personBlockedIn, sendingHeldBack } from "./user-block";
import { assertMayLeave } from "./practice";
import { audit, recordAudit, sealedAuditRow } from "./audit-log";
import { forgetRunSecretsOnRoleLoss } from "./feeds";
import { grantedShares, applicableShareIds, dropExpiredPendingShares, finishGuestShares, pendingShareNames, type Accepted, type MadeShare } from "./invitation-shares";
import { assertMayShareWithInvitee } from "./sharing";
import type { ObjectType } from "./access";
import type { ShareRole } from "./types";
import { assertNotTrial, trialEnded, trialEndsAt, trialInvitationMessage, trialLimitMessage, trialThen } from "./trials";
import { settingsInEffect } from "./settings-in-effect";
import { trialInvitedWords } from "./trial-words";
import { signInvitationStopToken } from "./invitation-stop";
import { refuseInDemo } from "./demo";
import { recordPersonalWebhookEnds } from "./personal-webhooks";
import { applyImportPlan } from "./workspace-import-people";
import { assertGuestMayHold } from "./derived-offered";
import { askJoined, takeWaiting } from "./waiting-submitters";

const ROLES: WorkspaceRoleName[] = ["owner", "admin", "member", "guest"];
const DAY = 86_400_000;
/** Mail providers anyone may register at: never a company domain (the database's public_mail_domains holds the same list). */
export const PUBLIC_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "outlook.de", "hotmail.com", "hotmail.de", "live.com", "msn.com", "yahoo.com", "yahoo.de",
  "ymail.com", "icloud.com", "me.com", "mac.com", "gmx.de", "gmx.net", "gmx.at", "gmx.ch", "web.de", "freenet.de",
  "posteo.de", "mailbox.org", "proton.me", "protonmail.com", "pm.me", "aol.com", "mail.com", "t-online.de", "yandex.com", "yandex.ru",
  "mail.ru", "qq.com", "163.com", "zoho.com", "fastmail.com", "tutanota.com", "tuta.io", "hey.com", "bluewin.ch", "orange.fr",
  "free.fr", "libero.it", "seznam.cz", "wp.pl", "o2.pl", "rocketmail.com", "comcast.net", "verizon.net", "att.net", "sbcglobal.net",
  "bellsouth.net", "cox.net", "charter.net", "earthlink.net", "btinternet.com", "sky.com", "virginmedia.com", "talktalk.net", "ntlworld.com", "blueyonder.co.uk",
  "wanadoo.fr", "sfr.fr", "laposte.net", "neuf.fr", "bbox.fr", "alice.it", "virgilio.it", "tin.it", "tiscali.it", "fastwebnet.it",
  "arcor.de", "vodafone.de", "online.de", "kabelmail.de", "ewetel.net", "email.de", "mail.de", "telenet.be", "skynet.be", "ziggo.nl",
  "kpnmail.nl", "planet.nl", "home.nl", "xs4all.nl", "telia.com", "bigpond.com", "bigpond.net.au", "optusnet.com.au", "shaw.ca", "rogers.com",
  "sympatico.ca", "videotron.ca", "uol.com.br", "bol.com.br", "terra.com.br", "rediffmail.com", "naver.com", "daum.net", "hanmail.net", "126.com",
  "sina.com", "sohu.com", "yeah.net", "foxmail.com", "bk.ru", "list.ru", "inbox.ru", "ya.ru", "rambler.ru", "ukr.net",
  "interia.pl", "onet.pl", "centrum.cz", "email.cz", "abv.bg", "sunrise.ch", "aon.at", "a1.net", "chello.at", "inbox.com",
  "tutanota.de", "tutamail.com", "keemail.me", "duck.com", "privaterelay.appleid.com", "startmail.com", "runbox.com", "hushmail.com",
]);

/** Providers with a domain per country (hotmail.fr, yahoo.co.uk). The same pattern as in the SQL is_public_mail_domain(). */
const PUBLIC_FAMILIES = /^(hotmail|live|outlook|yahoo|ymail|gmx|msn|aol|yandex)\.([a-z]{2,3}|(co|com)\.[a-z]{2})$/;

/** Whether this is a free-mail or internet provider's domain, so never a company's. */
export const isPublicDomain = (domain: string) => PUBLIC_DOMAINS.has(domain) || PUBLIC_FAMILIES.test(domain);

/** A person who has signed in, with their proven address: confirmed through a way of signing in that proves it
 * (the email link, Google), null otherwise. Callers must never pass an address merely claimed by a provider. */
export type SignedIn = { personId: string; verifiedEmail: string | null };

/** Refuses the demo before anything is emailed: its made-up people's addresses reach nobody. */
function notDemo(actor: Actor) {
  refuseInDemo(actor);
}

/** Only Owners may grant or take away the Owner role. */
function assertMayGrant(actor: Actor, role: WorkspaceRoleName) {
  assertCan(actor, "manage-members");
  if (!ROLES.includes(role)) throw new Forbidden();
  if (role === "owner" && actor.role !== "owner") throw new Forbidden("Only Owners make Owners.");
}

const token = () => randomBytes(24).toString("base64url");
const domainOf = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";

/** How many times an invitation may be emailed, and how long between two. */
const MAX_SENDS = 3;
const RESEND_AFTER = 60_000;

const ROLE_LABEL: Record<WorkspaceRoleName, string> = { owner: "an Owner", admin: "an Admin", member: "a Member", guest: "a Guest" };

/** A name somebody chose, as it goes into an email: one line, no link, no quote marks of its own, at most 80
 * characters. Always put inside quotes after fixed text, never in a subject. */
const named = (s: string) => mailName(s).replace(/[“”"«»„]/g, "'");

/** Invitation emails one workspace may send in 24 hours, unless ZIFFR_LIMIT_INVITATION_EMAILS_PER_WORKSPACE_PER_DAY says otherwise (the default). With the next, it keeps an invitation from being a way to
 * mail strangers: anyone who may invite could otherwise send any address mail. */
export const INVITATION_EMAILS_PER_WORKSPACE = sendingLimitDefault("invitationsPerWorkspace");
/** Invitation emails one address may get in 24 hours, from all workspaces together. */
export const INVITATION_EMAILS_PER_ADDRESS = 3;
/** Invitation emails one person may cause in 24 hours (by inviting or resending), from all their workspaces. */
export const INVITATION_EMAILS_PER_SENDER = 50;

/** Emails an invitation with its link (spec 0004), and notes on it whether that worked. Never throws: the
 * invitation stands either way, and the Team page says whether it went out. A send is claimed first, in one
 * database transaction with the limits (claim_invitation_email), so sends at once cannot pass them. */
async function emailInvitation(id: number, sender: string, transport?: MailTransport, known?: string): Promise<boolean> {
  const { data: inv } = await db().from("invitations").select("id, workspace_id, email, role, expires_at, email_sends, workspaces(name), created_by, profiles!invitations_created_by_fkey(name, email)").eq("id", id).maybeSingle();
  if (!inv?.email || inv.email_sends >= MAX_SENDS) return false;
  // A trial says so, until when and what follows (spec 0040), and its mail must carry the one-click stop: an address
  // nobody proved gets this one email, and may end any more from every Workspace here. Where no key can sign the link,
  // a trial sends nothing (the Owner sends the link themselves); an ordinary Workspace sends without it.
  const trialEnds = await trialEndsAt(inv.workspace_id);
  const stopToken = signInvitationStopToken(mailboxKey(inv.email));
  if (trialEnds && !stopToken) {
    await db().from("invitations").update({ email_error: "Ziffr cannot send this email right now; send the link yourself." }).eq("id", id);
    return false;
  }
  // Claimed in the database under locks on the address and the workspace, counting the day's real sends there.
  const { data: claim, error } = await db().rpc("claim_invitation_email", {
    p_invitation: inv.id, p_sender: sender, p_address_key: mailboxKey(inv.email),
    p_per_workspace: await sendingLimit("invitationsPerWorkspace"), p_per_address: INVITATION_EMAILS_PER_ADDRESS, p_per_sender: INVITATION_EMAILS_PER_SENDER,
  });
  if (error) {
    // A trial's own limit (ZF436): kept on the invitation, never dropped; the Owner sends the link themselves.
    if (error.code === "ZF436") await db().from("invitations").update({ email_error: trialInvitationMessage(error) }).eq("id", id);
    return false;
  }
  if (claim === "limit") {
    await db().from("invitations").update({ email_error: "Too many invitation emails today; send the link yourself." }).eq("id", id);
    return false;
  }
  if (claim !== "ok") return false;
  // Names people chose go in the body, quoted, never in the subject, so the subject cannot pass for another sender's.
  // Each on one line, at most 80 characters, without quote marks of its own, and always inside quotes after fixed text.
  const workspace = named((inv.workspaces as unknown as { name: string } | null)?.name ?? "a workspace");
  const inviterRow = inv.profiles as unknown as { id?: string; name: string; email: string | null } | null;
  // Read through openNames, as the accept page does, so a sealed name is never mailed as its sealed form.
  const inviter = named((inviterRow ? (await openNames(inv.workspace_id, [{ id: inv.created_by, name: inviterRow.name }]))[0]?.name as string | undefined : undefined) ?? "someone");
  // Ziffr's own line about who is behind it, in the plain text and the HTML alike: the Workspace's brand never replaces it.
  const by = { name: inviter, email: inviterRow?.email, did: "invited you to" };
  const until = new Date(inv.expires_at).toISOString().slice(0, 10);
  const stopUrl = stopToken ? linkTo(`/api/unsubscribe/invitations/${stopToken}`) : undefined;
  // Only the hash is kept, so a send without the secret (a resend, a released import) makes a new one: the invitation's earlier link stops working,
  // but only once the mail has gone out and the new hash is stored (below), so a failed send leaves the earlier link valid.
  const secret = known ?? token();
  const join = linkTo(`/invite/${secret}`);
  // What the sender shared with this address, by its current name only: this mail goes to the invited address alone (never the Audit Log or a notice to anyone else).
  const sharedNames = (await pendingShareNames(id, inv.workspace_id).catch(() => [])).map(named);
  const sharedLine = sharedNames.length ? `${inviter} shared ${sharedNames.slice(0, 3).map((n) => `“${n}”`).join(", ")}${sharedNames.length > 3 ? ` and ${sharedNames.length - 3} more` : ""} with you.` : null;
  const stop = stopUrl ? { label: "Do not invite me again (from any workspace on this Ziffr)", link: "Do not invite me again from any workspace on this Ziffr", url: stopUrl } : undefined;
  try {
    const words = [
        "Hi,", "",
        trialEnds ? `${trialInvitedWords(`“${inviter}”`, trialEnds.toISOString(), trialThen(await settingsInEffect()) === "keep")} You are invited to join it as ${ROLE_LABEL[inv.role as WorkspaceRoleName] ?? "a Member"}.`
          : `You are invited to join the workspace “${workspace}” on Ziffr as ${ROLE_LABEL[inv.role as WorkspaceRoleName] ?? "a Member"}, by “${inviter}”.`, "",
        ...(sharedLine ? [sharedLine, ""] : []),
        `Join here: ${join}`, "",
        `The invitation works until ${until}, and only for this address (${inv.email}).`,
        "The names above were chosen by the people in that workspace. If you did not expect this, you can ignore it.",
      "", sentByLine(by, workspace),
      ].join("\n");
    // The HTML shows the stop link in its footer (brandedParts), so the words it is made from do not hold it twice.
    const action = { label: "Accept the invitation", url: join };
    const text = stop ? `${words}\n\n${stop.label}: ${stop.url}` : words;
    await sendMail({ to: inv.email, subject: trialEnds ? "You are invited to a trial of Ziffr" : "You are invited to a workspace on Ziffr", text, ...(stopUrl ? { unsubscribe: stopUrl } : {}), action, ...(await brandedParts(inv.workspace_id, { text: words, action, ...(stop ? { stop } : {}) }, by)) }, inv.workspace_id, transport);
    if (!known) {
      // One update, after the send: the earlier link stays valid until this new one is stored.
      const { error: saveError } = await db().from("invitations").update({ token_hash: hashToken(secret) }).eq("id", id);
      if (saveError) throw new Error("save");
    }
    return true;
  } catch (e) {
    // Only the kind of failure: the server's own words may hold addresses or settings.
    const code = (e as { code?: string }).code;
    // EBLOCKED comes only where this Workspace's own mail caused the block (mail.ts).
    await db().from("invitations").update({ email_error: code === "EBLOCKED" ? MAIL_NOT_ARRIVING : `The mail server refused it (${code ?? "error"}).` }).eq("id", id);
    return false;
  }
}

/** What inviting someone by email checks, for `inviteByEmail` and `inviteAndShare` alike: the role the actor may give, the address, the People Allowance and a Contact of this Workspace. Returns the address, made lower case. */
export async function assertMayInvite(actor: Actor, input: { email: string; role: WorkspaceRoleName; contactPersonId?: string | null }): Promise<string> {
  notDemo(actor);
  await assertNotMadeUp(actor, "invite anyone");
  await assertMayLeave(actor.workspaceId, "invitation");
  // A trial may invite (ADR 0015) while it runs, within the Trial Limits the database keeps.
  if (await trialEnded(actor.workspaceId)) throw new Forbidden("This trial has ended: nobody can be invited.");
  assertMayGrant(actor, input.role);
  const email = String(input.email ?? "").trim().toLowerCase();
  // The same check as sending, so an invitation is never made for an address mail cannot go to.
  if (!isAddress(email)) throw new Error("Enter a valid email address.");
  // The People Allowance (spec 0087 D9): told before anything is sent. The accept checks again.
  await assertRoomToInvite(actor.workspaceId, input.role, email, actor.personId);
  if (input.contactPersonId) {
    const { data } = await db().from("contacts").select("person_id").eq("workspace_id", actor.workspaceId).eq("person_id", input.contactPersonId).maybeSingle();
    if (!data) throw new Forbidden();
  }
  return email;
}

/** Invites someone by email with a role, for 14 days, and emails them the link once mail is set up. Inviting a
 * Contact makes them a member who keeps their history. Returns the token for the link the invitee follows, and whether the email really went out (false when mail is not set up, the daily limit held it back, or the mail server refused it).
 * `send` false makes the invitation and emails nothing, for a caller that hands over the link; no browser sets it. */
export async function inviteByEmail(actor: Actor, input: { email: string; role: WorkspaceRoleName; contactPersonId?: string | null }, transport?: MailTransport, send = true): Promise<{ token: string; emailed: boolean }> {
  const email = await assertMayInvite(actor, input);
  const t = token();
  const { data: made, error } = await db().from("invitations").insert({
    workspace_id: actor.workspaceId, token_hash: hashToken(t), email, role: input.role, contact_person_id: input.contactPersonId ?? null,
    created_by: actor.personId, expires_at: new Date(Date.now() + 14 * DAY).toISOString(), address_key: mailboxKey(email),
  }).select("id").single();
  // The trial's limits (people, one open invitation per address, no invitation before an Owner's or Admin's first value) are the database's.
  if (error?.code === "ZF436") throw new Error(trialInvitationMessage(error));
  if (error?.code === "ZF435" || error?.code === "ZF439") throw new Error(trialLimitMessage(error.code)!);
  if (error || !made) throw new Error("The invitation could not be made.");
  // A Contact is named, not addressed: their address is a contact detail and stays out of the record.
  const name = input.contactPersonId ? await personName(input.contactPersonId, actor.workspaceId) : email;
  await audit(actor, { kind: "invitation.created", object: { type: "invitation", id: made.id, name }, details: { role: input.role, by: "email", contact: Boolean(input.contactPersonId) } });
  track(actor, "invitation_sent", { role: input.role, by: "email" });
  const emailed = send && (await mailOn()) ? await emailInvitation(made.id, actor.personId, transport, t) : false;
  return { token: t, emailed };
}

/** Invites someone by email as a Member or Guest AND shares one Metric, dashboard or deck with them, in one step: the invitation and its pending share are made in one
 * database transaction, and the Share exists only once the invitation is accepted (the accept makes it in the same transaction as the membership). It checks what
 * `inviteByEmail` checks (the role, the address, the Allowances) and what a direct Share checks (the actor owns the thing and may share it; Viewer, or Editor for a Member;
 * a Guest only a view of what a Guest may receive). Returns the link token and whether the email really went out, as `inviteByEmail` does. */
export async function inviteAndShare(actor: Actor, input: { email: string; role: "member" | "guest"; type: ObjectType; id: number; access: ShareRole }, transport?: MailTransport, send = true): Promise<{ token: string; emailed: boolean }> {
  if (input.role !== "member" && input.role !== "guest") throw new Forbidden();
  const email = await assertMayInvite(actor, { email: input.email, role: input.role });
  const id = Number(input.id);
  if (!Number.isInteger(id)) throw new Forbidden();
  await assertMayShareWithInvitee(actor, input.type, id, input.access, input.role === "guest");
  const t = token();
  const { data: made, error } = await db().rpc("invite_and_share", {
    p_workspace: actor.workspaceId, p_token_hash: hashToken(t), p_email: email, p_role: input.role, p_created_by: actor.personId,
    p_expires: new Date(Date.now() + 14 * DAY).toISOString(), p_address_key: mailboxKey(email), p_type: input.type, p_object: id, p_share_role: input.access,
  });
  if (error?.code === "ZF436") throw new Error(trialInvitationMessage(error));
  if (error?.code === "ZF435" || error?.code === "ZF439") throw new Error(trialLimitMessage(error.code)!);
  if (error?.code === "ZF4S1") throw new Forbidden();
  if (error || typeof made !== "number") throw new Error("The invitation could not be made.");
  // The Audit Log names the invitation and how many things it carries, never the things: the name goes to the invited address alone.
  await audit(actor, { kind: "invitation.created", object: { type: "invitation", id: made, name: email }, details: { role: input.role, by: "email", contact: false, shares: 1 } });
  track(actor, "invitation_sent", { role: input.role, by: "email" });
  const emailed = send && (await mailOn()) ? await emailInvitation(made, actor.personId, transport, t) : false;
  return { token: t, emailed };
}

/** `inviteAndShare` for several things at once, each as a view, or for none (spec 0134, section 4). The same checks. Answers the
 * invitation's id and whether the email went out; never the link, which an assistant must not see. */
export async function inviteWithShares(actor: Actor, input: { email: string; role: "member" | "guest"; shares: { type: ObjectType; id: number }[] }, transport?: MailTransport, onMade?: (invitationId: number) => Promise<void>): Promise<{ invitationId: number; emailed: boolean }> {
  if (input.role !== "member" && input.role !== "guest") throw new Forbidden();
  const email = await assertMayInvite(actor, { email: input.email, role: input.role });
  for (const s of input.shares) await assertMayShareWithInvitee(actor, s.type, s.id, "viewer", input.role === "guest");
  const t = token();
  const row = { token_hash: hashToken(t), email, role: input.role, created_by: actor.personId, expires_at: new Date(Date.now() + 14 * DAY).toISOString(), address_key: mailboxKey(email) };
  let made: number;
  let error: { code?: string; message?: string } | null;
  if (input.shares.length) {
    const r = await db().rpc("invite_and_share_many", { p_workspace: actor.workspaceId, p_token_hash: row.token_hash, p_email: email, p_role: input.role, p_created_by: actor.personId, p_expires: row.expires_at, p_address_key: row.address_key, p_shares: input.shares });
    [made, error] = [r.data as number, r.error];
  } else {
    const r = await db().from("invitations").insert({ workspace_id: actor.workspaceId, ...row }).select("id").maybeSingle();
    [made, error] = [r.data?.id as number, r.error];
  }
  if (error?.code === "ZF436") throw new Refused(trialInvitationMessage(error as never));
  if (error?.code === "ZF435" || error?.code === "ZF439") throw new Refused(trialLimitMessage(error.code)!);
  if (error?.code === "ZF4S1") throw new Forbidden();
  if (error || typeof made !== "number") throw new Refused("The invitation could not be made.");
  // Noted before anything else can fail; an invitation that cannot be noted is taken back, since it could not be undone.
  await onMade?.(made).catch(async (e) => {
    await withdrawOwnInvitation({ personId: actor.personId, workspaceId: actor.workspaceId }, made);
    throw e;
  });
  await audit(actor, { kind: "invitation.created", object: { type: "invitation", id: made, name: email }, details: { role: input.role, by: "email", contact: false, shares: input.shares.length } });
  track(actor, "invitation_sent", { role: input.role, by: "email" });
  return { invitationId: made, emailed: (await mailOn()) ? await emailInvitation(made, actor.personId, transport, t) : false };
}

/** One invitation the person made, and whether it was accepted. */
export type MyInvitation = { id: number; email: string; role: string; state: "waiting" | "joined" | "expired" | "revoked"; madeAt: string; expiresAt: string };

/** The invitations this person made in this Workspace, newest first (spec 0134: `list_invitations`). Only their own, and never a link.
 * Owners and Admins, who may invite. */
export async function myInvitations(actor: Actor): Promise<MyInvitation[]> {
  assertCan(actor, "manage-members");
  const { data, error } = await db().from("invitations").select("id, email, role, created_at, expires_at, accepted_at, revoked_at").eq("workspace_id", actor.workspaceId).eq("created_by", actor.personId).not("email", "is", null).is("held_at", null).order("id", { ascending: false }).limit(50);
  if (error) throw new Error("The invitations could not be read.");
  return (data ?? []).map((i) => ({
    id: i.id as number, email: i.email as string, role: i.role as string, madeAt: i.created_at as string, expiresAt: i.expires_at as string,
    state: i.accepted_at ? "joined" : i.revoked_at ? "revoked" : Date.parse(i.expires_at as string) < Date.now() ? "expired" : "waiting",
  }));
}

/** Takes back an invitation the person made through an assistant, when it was not accepted: it only narrows, so it needs no role. */
export async function withdrawOwnInvitation(by: { personId: string; workspaceId: string }, id: number): Promise<{ words: string; stays?: string; joined?: boolean }> {
  const { data, error } = await db().from("invitations").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", by.workspaceId).eq("created_by", by.personId).is("accepted_at", null).is("revoked_at", null).select("id, role, email");
  if (error) throw new Error("The invitation could not be revoked. Try again.");
  if (data?.length) {
    await recordAudit(by.workspaceId, by.personId, { kind: "invitation.revoked", object: { type: "invitation", id, name: data[0].email }, details: { role: data[0].role } });
    return { words: "The invitation is revoked. An email that already left stays in that mailbox, but its link no longer works." };
  }
  // Their own invitation, so the address is theirs to read.
  const { data: now, error: e } = await db().from("invitations").select("accepted_at, email").eq("id", id).eq("workspace_id", by.workspaceId).eq("created_by", by.personId).maybeSingle();
  if (e) throw new Error("The invitation could not be read. Try again.");
  if (!now?.accepted_at) return { words: "The invitation no longer stands." };
  const who = (now.email as string | null) ?? "The person invited";
  return { words: `${who} has already joined and is still in, with what was shared. Remove them under Members and Groups.`, stays: who, joined: true };
}

/** Emails an open invitation again, for Owners and Admins: at most three sends in all, a minute apart. */
export async function resendInvitation(actor: Actor, id: number, transport?: MailTransport): Promise<void> {
  notDemo(actor);
  assertCan(actor, "manage-members");
  if (await trialEnded(actor.workspaceId)) throw new Forbidden("This trial has ended: nothing is sent any more.");
  if (!(await mailOn())) throw new Error("Email is not set up on this Ziffr.");
  const { data: inv } = await db().from("invitations").select("id, email, email_sends, email_sent_at, revoked_at, accepted_at, expires_at, held_at").eq("id", Number(id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!inv || !inv.email || inv.held_at || inv.revoked_at || inv.accepted_at || new Date(inv.expires_at).getTime() < Date.now()) throw new Forbidden();
  if (inv.email_sends >= MAX_SENDS) throw new Error("This invitation was emailed three times already; send the link yourself.");
  if (inv.email_sent_at && Date.now() - new Date(inv.email_sent_at).getTime() < RESEND_AFTER) throw new Error("It was emailed a moment ago.");
  if (!(await emailInvitation(inv.id, actor.personId, transport))) throw new Error("The email could not be sent; try again later.");
}

/** Changes the Workspace Role a held invitation will be sent with (Owner only, Admin, Member or Guest): the roles the
 * file gave are the old Workspace's, and the new Owner decides before anyone is invited. Only a held one. */
export async function setHeldRole(actor: Actor, id: number, role: WorkspaceRoleName): Promise<void> {
  notDemo(actor);
  if (actor.role !== "owner") throw new Forbidden("Only the Owner changes the role of a person of an imported file.");
  if (role !== "admin" && role !== "member" && role !== "guest") throw new Forbidden();
  const { data } = await db().from("invitations").update({ role }).eq("id", Number(id)).eq("workspace_id", actor.workspaceId).not("held_at", "is", null).is("revoked_at", null).is("accepted_at", null).select("id");
  if (!data?.length) throw new Forbidden();
}

/** Releases every held invitation of the Workspace and emails each its link, as the new Owner pressed "Invite
 * everyone": the people of an imported file are invited only now, within the Installation's sending limits (an
 * invitation the limits hold back stays open, with the reason, to send by hand). Returns how many were released and
 * how many emails really went out. Owners only: it mails people the file named. */
export async function inviteEveryone(actor: Actor, transport?: MailTransport): Promise<{ released: number; emailed: number }> {
  notDemo(actor);
  await assertNotTrial(actor.workspaceId, "Inviting people");
  if (actor.role !== "owner") throw new Forbidden("Only the Owner invites the people of an imported file.");
  const { data: held } = await db().from("invitations").select("id").eq("workspace_id", actor.workspaceId).not("held_at", "is", null).is("revoked_at", null).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("id");
  let released = 0;
  let emailed = 0;
  const canMail = await mailOn();
  for (const h of held ?? []) {
    // Released first, claimed by the update itself, so two presses at once release each invitation once.
    const { data: now } = await db().from("invitations").update({ held_at: null, expires_at: new Date(Date.now() + 14 * DAY).toISOString() }).eq("id", h.id).eq("workspace_id", actor.workspaceId).not("held_at", "is", null).select("id");
    if (!now?.length) continue;
    released++;
    if (canMail && (await emailInvitation(h.id as number, actor.personId, transport))) emailed++;
  }
  if (released) await audit(actor, { kind: "invitation.created", object: { type: "invitation", id: 0, name: "Invite everyone" }, details: { role: "various", by: "import", released, emailed } });
  return { released, emailed };
}

/** A link anyone with it can join by, as Member or Guest, for 7 days. Returns its token. */
export async function createInviteLink(actor: Actor, role: "member" | "guest"): Promise<string> {
  notDemo(actor);
  await assertNotTrial(actor.workspaceId, "An invite link");
  await assertMayLeave(actor.workspaceId, "invitation");
  if (role !== "member" && role !== "guest") throw new Forbidden("Links invite Members or Guests.");
  assertMayGrant(actor, role);
  await assertRoomToInvite(actor.workspaceId, role, null, actor.personId);
  const t = token();
  const { data: made, error } = await db().from("invitations").insert({ workspace_id: actor.workspaceId, token_hash: hashToken(t), role, created_by: actor.personId, expires_at: new Date(Date.now() + 7 * DAY).toISOString() }).select("id").single();
  if (error || !made) throw new Error("The link could not be made.");
  await audit(actor, { kind: "invitation.created", object: { type: "invitation", id: made.id, name: "Invite link" }, details: { role, by: "link" } });
  track(actor, "invitation_sent", { role, by: "link" });
  return t;
}

/** The workspace's invitations that still work, for Owners and Admins. */
export async function openInvitations(actor: Actor) {
  assertCan(actor, "manage-members");
  // Never the token: whoever sees the list must not be able to use or pass on an invitation from it.
  const { data } = await db().from("invitations").select("id, email, role, expires_at, created_at, email_sent_at, email_sends, email_error, held_at, import_plan").eq("workspace_id", actor.workspaceId).is("revoked_at", null).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("id", { ascending: false });
  // A held invitation (a person of an imported file) shows the name the file gave, never the ids of its plan.
  return (data ?? []).map(({ import_plan, ...i }) => ({ ...i, name: import_plan ? String((import_plan as { name?: unknown }).name ?? "").slice(0, 120) : null }));
}

/** Revokes an invitation of the workspace. */
export async function revokeInvitation(actor: Actor, id: number) {
  assertCan(actor, "manage-members");
  const { data } = await db().from("invitations").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", actor.workspaceId).select("id, email, role, contact_person_id");
  if (!data?.length) throw new Forbidden();
  await audit(actor, { kind: "invitation.revoked", object: { type: "invitation", id: data[0].id, name: await invitationName(data[0], actor.workspaceId) }, details: { role: data[0].role } });
}

/** A person's name as the Workspace seals it, or null. */
async function nameOf(workspaceId: string, personId: string): Promise<string | null> {
  const { data } = await db().from("profiles").select("id, name").eq("id", personId).maybeSingle();
  return data ? ((await openNames(workspaceId, [data]))[0]?.name as string | undefined) || null : null;
}

/** How many numbers (Metrics) the invited Contact is already a Submitter of, or null when that is none or unknown (an invitation
 * without a Contact). Only a number, never a Metric's name or id: the page tells it to the holder of a working link (spec 0080). */
async function askedCount(workspaceId: string, contactId: string | null): Promise<number | null> {
  if (!contactId) return null;
  const { data } = await db().from("tokens").select("metric_id, metrics!inner(archived_at)").eq("workspace_id", workspaceId).eq("submitter_id", contactId).is("stands_in_for", null).is("metrics.archived_at", null);
  const n = new Set((data ?? []).map((r) => r.metric_id as number)).size;
  return n > 0 ? n : null;
}

/** What an invitation offers, for its page: the workspace, the role, whether it still works and, only while it does, who invited (shortened as in the email). Nothing else. */
export async function invitationFor(t: string, viewerEmail?: string | null) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(t))) return null;
  const { data: inv } = await db().from("invitations").select("workspace_id, email, role, expires_at, revoked_at, accepted_at, held_at, workspaces(name), created_by, contact_person_id").eq("token_hash", hashToken(t)).maybeSingle();
  if (!inv) return null;
  const usable = !inv.revoked_at && !inv.accepted_at && !inv.held_at && inv.expires_at > new Date().toISOString();
  // A trial says so (spec 0040): who invited, until when and what follows, the words the email has. Only what the email itself told.
  const ends = usable ? await trialEndsAt(inv.workspace_id as string) : null;
  // The email names the inviter for every role; this page names them only for a named address, not for a Guest, and only
  // to the person signed in with that very address (`viewerEmail`). An email-less link, a Guest, another address or an invitation
  // that no longer works gets nothing more. The name is `named` (one line, no link, at most 80 characters), read through
  // openNames so a sealed name is never shown sealed.
  const forViewer = Boolean(usable && inv.email && inv.role !== "guest" && inv.created_by && viewerEmail && viewerEmail.toLowerCase() === String(inv.email).toLowerCase());
  const inviter = forViewer ? await nameOf(inv.workspace_id as string, inv.created_by as string) : null;
  const invitedBy = inviter ? named(inviter) : null;
  const asked = forViewer ? await askedCount(inv.workspace_id as string, inv.contact_person_id as string | null) : null;
  return { workspace: (inv.workspaces as unknown as { name: string }).name, role: inv.role as WorkspaceRoleName, forEmail: inv.email as string | null, usable, invitedBy, asked, trial: ends && ends.getTime() > Date.now() ? { words: trialInvitedWords(invitedBy, ends.toISOString(), trialThen(await settingsInEffect()) === "keep") } : null };
}

/** Refuses a new way in while the Workspace holds what goes out (spec 0136): joining would show the joiner what is held. */
async function assertLetsIn(workspaceId: string): Promise<void> {
  if ((await holdOf(workspaceId)).on) throw new Error("This Workspace lets nobody new in at the moment: it is holding what goes out. Ask its Owner.");
}

/** The signed-in person accepts an invitation and becomes a member with its role (one already a member keeps their
 * role). An email invitation needs that very address, verified, and works once. Returns the workspace. */
export async function acceptInvitation(who: SignedIn, t: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(t))) throw new Forbidden();
  const { data: inv } = await db().from("invitations").select("*").eq("token_hash", hashToken(t)).maybeSingle();
  // A held invitation (a person of an imported file) works only once the new Owner has pressed "Invite everyone".
  // The person who accepted it opens it again: a Guest's Shares that waited for their check (a crash, a failed step) are finished now; nothing else changes.
  if (inv && inv.email && inv.accepted_at && inv.accepted_by === who.personId && !inv.revoked_at && inv.expires_at > new Date().toISOString() && inv.email === who.verifiedEmail?.toLowerCase()) {
    const { data: m } = await db().from("memberships").select("role").eq("workspace_id", inv.workspace_id).eq("user_id", who.personId).maybeSingle();
    // Only while something waits: an invitation with nothing left to finish is used up, as before.
    const { count } = await db().from("invitation_shares").select("id", { count: "exact", head: true }).eq("invitation_id", inv.id).is("applied_at", null);
    if (m?.role === "guest" && count) {
      // The same gates as a first accept, before anything is made: an ended trial or a paused person (Organisation Block) gets no new Share by opening the link again. A failed read throws (fail closed).
      if (await trialEnded(inv.workspace_id as string)) throw new Error("This invitation does not work any more. The trial has ended.");
      await assertLetsIn(inv.workspace_id as string);
      if (await personBlockedIn(who.personId, inv.workspace_id as string)) throw new Error("Your access to this Organisation's Workspaces is paused, so you cannot join one now. Ask its Organisation Admins.");
      let made: MadeShare[];
      try { made = await finishGuestShares(inv.workspace_id as string, who.personId, inv.id as number); }
      catch { throw new Error("What was shared with you could not be set up. Try again."); }
      // The first attempt threw before its records, and a finished apply leaves nothing waiting, so the Shares made now are owed here; the acceptance was written by the first attempt before it threw, so it is never written twice (two tabs write none).
      try {
        for (const sh of await grantedShares(inv.workspace_id as string, who.personId, made)) {
          await recordAudit(inv.workspace_id, inv.created_by as string, { kind: "share.granted", object: { type: sh.type, id: sh.id, name: sh.name }, details: { to_type: "person", to_id: who.personId, to_name: null, role: sh.role, from_role: sh.fromRole, by: "invitation" } });
        }
      } catch (e) { console.error("The shares of an invitation could not be recorded:", e instanceof Error ? e.message : e); }
      await sendWhatWaited(inv as never, who.personId);
      return inv.workspace_id as string;
    }
  }
  if (!inv || inv.held_at || inv.revoked_at || inv.accepted_at || inv.expires_at <= new Date().toISOString()) throw new Error("This invitation does not work any more. Ask for a new one.");
  // In a trial only an invitation by email works, while it runs: a link cannot be counted or limited by address.
  if (await trialEnded(inv.workspace_id as string)) throw new Error("This invitation does not work any more. The trial has ended.");
  if (!inv.email) await assertNotTrial(inv.workspace_id as string, "Joining by a link");
  await assertLetsIn(inv.workspace_id as string);
  // An Organisation Block (spec 0114) takes no new way in: accepting waits until it is lifted.
  if (await personBlockedIn(who.personId, inv.workspace_id as string)) throw new Error("Your access to this Organisation's Workspaces is paused, so you cannot join one now. Ask its Organisation Admins.");
  if (inv.email && inv.email !== who.verifiedEmail?.toLowerCase()) throw new Error(`This invitation is for ${inv.email}. Sign in with that address.`);
  let existing: { role: string } | null = null;
  if (inv.email) {
    // One database step: the Workspace's row is locked, the invitation re-checked as open, marked accepted and the
    // person made a member, so accepts and invitations at once cannot pass a trial's people limit or reuse it.
    const { data: ex } = await db().from("memberships").select("role").eq("workspace_id", inv.workspace_id).eq("user_id", who.personId).maybeSingle();
    existing = ex;
    // A person who is not a member yet takes a place under the People or Guest Allowance (the database refuses too, in the same step).
    // What a pending share may still do (a Guest only what a Guest may still receive) is decided here; the database applies it in the same step as the membership.
    const apply = await applicableShareIds(inv.id, inv.workspace_id as string, (existing ? (existing.role as string) : (inv.role as string)) === "guest");
    const accept = () => db().rpc("accept_email_invitation", { p_invitation: inv.id, p_person: who.personId, p_apply: apply });
    const { data, error } = await (existing ? accept() : acceptRoom(inv.workspace_id as string, who.personId, inv.role as string, accept));
    if (error) throw new Error("Joining did not work. Try again.");
    if (!data || typeof data !== "object") throw new Error("Joining did not work. Try again.");
    const done = data as Accepted;
    if (done.result === "full") throw new Error("This trial already holds as many people as it may. Ask whoever invited you.");
    if (done.result !== "ok") throw new Error("This invitation does not work any more. Ask for a new one.");
    // From here on, what the database found inside the joining step, not what was read before it: another invitation may have been accepted in between.
    existing = done.joined ? null : { role: done.role };
    let made = Array.isArray(done.made) ? done.made : [];
    // A Guest's Shares are made only now, each after the Guest rule said yes (fail closed: none exists before that, so a failure or a crash leaves none; opening the invitation again finishes).
    if (done.role === "guest") {
      try { made = await finishGuestShares(inv.workspace_id as string, who.personId, inv.id as number); }
      catch (e) {
        console.error("A Guest's shares of an invitation could not be made:", e instanceof Error ? e.message : e);
        // The joining did happen (membership and accepted mark are committed), so its line is written now, best effort, only in this first attempt: the retry writes none.
        try { await recordAudit(inv.workspace_id, who.personId, { kind: "invitation.accepted", object: { type: "invitation", id: inv.id, name: await invitationName(inv, inv.workspace_id) }, details: { role: "guest", already_member: Boolean(existing) } }); } catch { /* never hides the original error */ }
        throw new Error("Joining worked, but what was shared with you could not be set up. Open the invitation again to finish."); }
    }
    // Housekeeping, never in the way of the joining.
    dropExpiredPendingShares(inv.workspace_id as string).catch(() => {});
    // The Shares that stand from it, recorded as the sharer's own (as a direct Share is). A failed record never undoes the joining.
    try {
      for (const sh of await grantedShares(inv.workspace_id as string, who.personId, made)) {
        await recordAudit(inv.workspace_id, inv.created_by as string, { kind: "share.granted", object: { type: sh.type, id: sh.id, name: sh.name }, details: { to_type: "person", to_id: who.personId, to_name: null, role: sh.role, from_role: sh.fromRole, by: "invitation" } });
      }
    } catch (e) { console.error("The shares of an invitation could not be recorded:", e instanceof Error ? e.message : e); }
  } else {
    const { data: ex } = await db().from("memberships").select("role").eq("workspace_id", inv.workspace_id).eq("user_id", who.personId).maybeSingle();
    existing = ex;
    if (!existing) {
      const { error } = await acceptRoom(inv.workspace_id as string, who.personId, inv.role as string, () => db().from("memberships").insert({ workspace_id: inv.workspace_id, user_id: who.personId, role: inv.role }));
      if (error) throw new Error("Joining did not work. Try again.");
    }
  }
  // What an imported file said of this person (Groups, Shares, Metrics): applied once, now that they are in.
  if (inv.import_plan) await applyImportPlan(inv.workspace_id as string, who.personId, existing ? (existing.role as string) : (inv.role as string), inv.import_plan);
  const waited = inv.contact_person_id ? await takeWaiting(inv.workspace_id as string, inv.contact_person_id as string) : [];
  if (inv.contact_person_id && inv.contact_person_id !== who.personId) {
    const { error } = await db().rpc("merge_contact", { ws: inv.workspace_id, contact: inv.contact_person_id, person: who.personId });
    if (error) throw new Error("Joining worked, but the contact's history could not be moved.");
    // Nobody approves their own forecast: a task that became theirs by the merge goes to somebody else.
    await reassignOwnForecastTasks(inv.workspace_id as string, who.personId).catch((e) => console.error("A forecast's approval could not be reassigned:", e instanceof Error ? e.message : e));
  }
  await recordAudit(inv.workspace_id, who.personId, { kind: "invitation.accepted", object: { type: "invitation", id: inv.id, name: await invitationName(inv, inv.workspace_id) }, details: { role: existing ? (existing.role as string) : (inv.role as string), already_member: Boolean(existing) } });
  if (!existing) track({ personId: who.personId, workspaceId: inv.workspace_id as string }, "invitation_accepted", { role: inv.role });
  // Only an invitation by email: its address was proven above.
  if (inv.email) await sendWhatWaited(inv as never, who.personId);
  await askJoined(waited, who.personId);
  return inv.workspace_id as string;
}

/** Changes a member's role. Owners and Admins may; only Owners make or remove Owners; the last Owner stays. */
export async function setRole(actor: Actor, personId: string, role: WorkspaceRoleName) {
  notDemo(actor);
  assertMayGrant(actor, role);
  const { data: current } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", personId).maybeSingle();
  if (!current) throw new Forbidden();
  if (current.role === "owner" && actor.role !== "owner") throw new Forbidden("Only Owners change an Owner's role.");
  if (current.role === "owner" && role !== "owner") {
    const { count } = await db().from("memberships").select("user_id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("role", "owner");
    if ((count ?? 0) <= 1) throw new Error(LAST_OWNER_MESSAGE);
  }
  // A Guest owns nothing: a Metric must not stay with someone who can no longer own it, so it is handed over first.
  if (role === "guest" && current.role !== "guest") {
    const { count } = await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("owner_id", personId);
    if (count) throw new Error(`They own ${count} Metric${count === 1 ? "" : "s"}. Hand ${count === 1 ? "it" : "them"} over first, or remove them and pick who takes over.`);
  }
  // A Guest made a Member, Admin or Owner takes a place under the People Allowance (spec 0087 D9), and one of those made a Guest
  // takes one under the Guest Allowance (ADR 0020); the other changes take none. Checked before anything is changed.
  const promoted = current.role === "guest" && role !== "guest";
  const demoted = current.role !== "guest" && role === "guest";
  if (promoted || demoted) await assertPeopleRoomInWorkspace(actor.workspaceId, { personId }, role);
  // A member turned Guest must not end up holding a calculated Metric over offered numbers for members only (spec 0104 ticket 5, gate c).
  if (demoted) await assertGuestMayHold(actor.workspaceId, personId, "all");
  // Whoever stops being Owner or Admin may hold a downloaded automation: its secret ends first (spec 0149, fail closed).
  const losesDownload = (current.role === "owner" || current.role === "admin") && role !== "owner" && role !== "admin";
  const forget = async () => forgetRunSecretsOnRoleLoss(actor, { id: personId, name: (await personName(personId, actor.workspaceId)) ?? "" });
  if (losesDownload) await forget();
  // The Audit Log's role history decides who was a Guest when an Offer ended (the kept offered numbers of a copy), so a change from or to
  // Guest must never stand without its event, and the log is add-only. Hence such a change goes through one database function that
  // updates the role and inserts the event in the same transaction (sealing stays here: the event row arrives sealed). Other changes
  // stay a plain update with a best-effort event.
  // The sealed from/to are built from the same current.role and role that become p_from and p_to below, so they match by construction.
  const roleEvent = { kind: "member.role_changed" as const, object: { type: "person" as const, id: personId, name: await personName(personId, actor.workspaceId) }, details: { from: current.role, to: role } };
  const involvesGuest = current.role !== role && (current.role === "guest" || role === "guest");
  // The database refuses to leave a workspace without an Owner, also when two changes race.
  const refused = (message: string) => new Error(/at least one Owner/.test(message) ? LAST_OWNER_MESSAGE : /cannot own a Metric/.test(message) ? "They own Metrics. Hand them over first, or remove them and pick who takes over." : "The role could not be changed.");
  // Leaving Guest: no key from before comes back to life. Ended before the change, so none works in between.
  if (promoted) await revokeKeysForGuestChange(actor, personId);
  if (involvesGuest) {
    let row: Record<string, unknown>;
    try {
      row = await sealedAuditRow(actor, roleEvent);
    } catch {
      throw new Error("The role could not be changed because it could not be recorded in the Audit Log. Try again in a moment.");
    }
    // Written only over the role that was checked above, with its event or not at all: a change made meanwhile (a transfer of ownership) stands.
    const { data: done, error } = await withPeopleRoom(actor.workspaceId, personId, role, () => db().rpc("set_member_role", { p_workspace: actor.workspaceId, p_person: personId, p_from: current.role, p_to: role, p_event: row }));
    if (error) throw await refused(error.message);
    if (done !== true) throw new Error("The role changed meanwhile; try again.");
  } else {
    // Written only over the role that was checked above: a change made meanwhile (a transfer of ownership) stands.
    const { data: changed, error } = await db().from("memberships").update({ role }).eq("workspace_id", actor.workspaceId).eq("user_id", personId).eq("role", current.role).select("user_id");
    if (error) throw await refused(error.message);
    if (!changed?.length) throw new Error("The role changed meanwhile; try again.");
  }
  // Again: one downloaded while the role changed. The role is changed by now, so a failure is only logged.
  if (losesDownload) await forget().catch((e) => console.error("Run secrets could not be forgotten after a role change:", e instanceof Error ? e.message : e));
  // A Guest has no Access Keys either: theirs are revoked, the same way as by hand.
  if (role === "guest") await revokeKeysForGuestChange(actor, personId);
  // A Guest has no Personal Webhooks: they ended with the change (the database removed them); the Audit Log says so.
  if (role === "guest" && current.role !== "guest") await recordPersonalWebhookEnds({ workspaceId: actor.workspaceId, personId, by: actor.personId });
  if (current.role !== role && !involvesGuest) await audit(actor, roleEvent);
  if (current.role === "owner" && role !== "owner") await endOperationsExemptions();
}

const ONLY_OWNER_TRANSFERS = "Only an Owner can transfer ownership.";

/** Transfers the acting Owner's ownership (spec 0071): an Admin or Member becomes Owner and the actor becomes an Admin,
 * in one database step that checks both roles again and revokes the actor's open invitations for the Owner role. Only a
 * signed-in Owner, for their own role: never a key, an Admin, the demo or a Practice Workspace. Other Owners keep their
 * role and what anyone owns does not move. Both are emailed. */
export async function transferOwnership(actor: Actor, personId: string, transport?: MailTransport): Promise<void> {
  notDemo(actor);
  if (actor.key || actor.role !== "owner") throw new Forbidden(ONLY_OWNER_TRANSFERS);
  await assertMayLeave(actor.workspaceId, "invitation");
  const to = String(personId);
  const { data, error } = await db().rpc("transfer_ownership", { p_workspace: actor.workspaceId, p_from: actor.personId, p_to: to });
  if (error) {
    if (/transfer_not_owner/.test(error.message)) throw new Forbidden(ONLY_OWNER_TRANSFERS);
    throw new Error(/transfer_target/.test(error.message) ? "Pick an Admin or a Member of this Workspace." : "Ownership could not be transferred; nothing was changed.");
  }
  await endOperationsExemptions();
  const { was, revoked } = data as { was: string; revoked: { id: number; email: string | null; role: string; contact_person_id: string | null }[] };
  await audit(actor, { kind: "member.ownership_transferred", object: { type: "person", id: to, name: await personName(to, actor.workspaceId) }, details: { from: was } });
  for (const inv of revoked) await audit(actor, { kind: "invitation.revoked", object: { type: "invitation", id: inv.id, name: await invitationName(inv, actor.workspaceId) }, details: { role: inv.role } });
  await tellOwnershipTransfer(actor, to, transport);
}

/** Emails the new and the former Owner that ownership moved. Never throws: the transfer stands whatever mail does. Each
 * gets only their own message, at the address this Workspace has for them; a Blocked User gets nothing. */
async function tellOwnershipTransfer(actor: Actor, to: string, transport?: MailTransport): Promise<void> {
  try {
    if (!(await mailOn())) return;
    const ws = actor.workspaceId;
    const { data: row } = await db().from("workspaces").select("name").eq("id", ws).maybeSingle();
    const workspace = named((row?.name as string | undefined) ?? "a workspace");
    const former = named((await personName(actor.personId, ws)) ?? "someone");
    const next = named((await personName(to, ws)) ?? "someone");
    const by = { name: former, email: await addressIn(ws, actor.personId), did: "transferred ownership of" };
    const action = { label: "See the members", url: linkTo("/team") };
    const messages = [
      { person: to, said: `“${former}” transferred ownership of the workspace “${workspace}” on Ziffr to you. You are now an Owner, so billing and removing Owners are open to you. “${former}” is now an Admin.` },
      { person: actor.personId, said: `You transferred ownership of the workspace “${workspace}” on Ziffr to “${next}”, who is now an Owner. You are now an Admin. If this was not you, tell “${next}” or another Owner right away.` },
    ];
    for (const { person, said } of messages) {
      try {
        const address = await addressIn(ws, person);
        if (!address || (await sendingHeldBack(ws, person))) continue;
        const words = ["Hi,", "", said, "", "The names above were chosen by the people in that workspace.", "", sentByLine(by, workspace)].join("\n");
        await sendMail({ to: address, subject: "Ownership of a workspace on Ziffr was transferred", text: `${words}\n\n${action.label}: ${action.url}`, action, ...(await brandedParts(ws, { text: words, action }, by)) }, ws, transport);
      } catch (e) {
        // Only the kind of failure: the server's own words may hold addresses or settings.
        console.error(`Transfer ownership: an email could not be sent (${(e as { code?: string }).code ?? "error"}).`);
      }
    }
  } catch {
    console.error("Transfer ownership: the emails could not be prepared.");
  }
}

/** The company domain Domain Joining could be switched on for, from an Owner's verified address: null when the address is
 * missing or its domain is a public mail provider. The same test `setJoinDomain` applies, so a screen never offers what is refused. */
export function joinDomainOffer(verifiedEmail: string | null | undefined): string | null {
  const domain = verifiedEmail ? domainOf(verifiedEmail) : "";
  return domain && !isPublicDomain(domain) ? domain : null;
}

/** Switches domain joining on for the domain of the Owner's own verified address, or off with null. */
export async function setJoinDomain(actor: Actor, ownerEmail: string | null, on: boolean) {
  notDemo(actor);
  await assertNotTrial(actor.workspaceId, "Domain joining");
  if (actor.role !== "owner") throw new Forbidden("Only Owners switch domain joining.");
  if (on) await assertMayLeave(actor.workspaceId, "invitation");
  let domain: string | null = null;
  if (on) {
    domain = ownerEmail ? domainOf(ownerEmail) : "";
    if (!domain) throw new Error("Your address needs to be verified first.");
    if (isPublicDomain(domain)) throw new Error(`${domain} is a public mail provider, not a company domain.`);
  }
  if (actor.checkOnly) return;
  const { data: before } = await db().from("workspaces").select("join_domain").eq("id", actor.workspaceId).single();
  await db().from("workspaces").update({ join_domain: domain }).eq("id", actor.workspaceId);
  if ((before?.join_domain ?? null) !== domain) {
    await audit(actor, { kind: domain ? "domain_joining.on" : "domain_joining.off", object: { type: "workspace", id: actor.workspaceId }, details: { domain: domain ?? before?.join_domain ?? null } });
  }
}

/** Workspaces a signed-in person may ask to join by their verified address's domain, and that they are not in. */
export async function joinableWorkspaces(who: SignedIn) {
  if (!who.verifiedEmail) return [];
  const domain = domainOf(who.verifiedEmail);
  if (!domain || isPublicDomain(domain)) return [];
  const [{ data: spaces }, { data: mine }, { data: asked }] = await Promise.all([
    db().from("workspaces").select("id, name").eq("join_domain", domain).neq("id", DEMO_WORKSPACE_ID).is("trial_ends_at", null),
    db().from("memberships").select("workspace_id").eq("user_id", who.personId),
    db().from("join_requests").select("workspace_id").eq("person_id", who.personId).eq("status", "open"),
  ]);
  const member = new Set((mine ?? []).map((m) => m.workspace_id));
  const pending = new Set((asked ?? []).map((a) => a.workspace_id));
  return (spaces ?? []).filter((s) => !member.has(s.id)).map((s) => ({ id: s.id as string, name: s.name as string, asked: pending.has(s.id) }));
}

/** Asks to join a workspace by domain; an Owner or Admin decides. */
export async function requestToJoin(who: SignedIn, workspaceId: string) {
  if (!(await joinableWorkspaces(who)).some((w) => w.id === workspaceId)) throw new Forbidden();
  const { error } = await db().from("join_requests").insert({ workspace_id: workspaceId, person_id: who.personId });
  // Asked already: one open request per person is enough.
  if (error && error.code !== "23505") throw new Error("The request could not be sent.");
  if (!error) await recordAudit(workspaceId, who.personId, { kind: "join_request.created", object: { type: "person", id: who.personId, name: await personName(who.personId, workspaceId) } });
}

/** Open requests to join the workspace, with who asked, for Owners and Admins. */
export async function openJoinRequests(actor: Actor) {
  assertCan(actor, "manage-members");
  // With the requester's proven address, so approvers see who really asks, not only a name they chose.
  const { data } = await db().from("join_requests").select("id, created_at, profiles!join_requests_person_id_fkey(id, name, email)").eq("workspace_id", actor.workspaceId).eq("status", "open").order("id");
  return (data ?? []).map((r) => ({ id: r.id as number, at: r.created_at as string, person: r.profiles as unknown as { id: string; name: string; email: string | null } }));
}

/** Approves (as Member) or declines a request to join. */
export async function decideJoinRequest(actor: Actor, id: number, approve: boolean) {
  assertCan(actor, "manage-members");
  // No request can reach a trial (joinableWorkspaces leaves them out), but one that got there anyway lets nobody in.
  if (approve) await assertNotTrial(actor.workspaceId, "Joining");
  if (approve) await assertLetsIn(actor.workspaceId);
  // The People Allowance (spec 0087 D9): checked before the request is marked, so a refusal leaves it open for later.
  if (approve) {
    const { data: asked } = await db().from("join_requests").select("person_id").eq("id", id).eq("workspace_id", actor.workspaceId).eq("status", "open").maybeSingle();
    if (asked) await assertPeopleRoomInWorkspace(actor.workspaceId, { personId: asked.person_id as string }, "member");
  }
  const { data: r } = await db().from("join_requests").update({ status: approve ? "approved" : "declined", decided_by: actor.personId, decided_at: new Date().toISOString() })
    .eq("id", id).eq("workspace_id", actor.workspaceId).eq("status", "open").select("person_id");
  if (!r?.length) throw new Forbidden();
  if (approve) await withPeopleRoom(actor.workspaceId, r[0].person_id as string, "member", () => db().from("memberships").upsert({ workspace_id: actor.workspaceId, user_id: r[0].person_id, role: "member" }, { onConflict: "workspace_id,user_id", ignoreDuplicates: true }));
  await audit(actor, { kind: approve ? "join_request.approved" : "join_request.declined", object: { type: "person", id: r[0].person_id, name: await personName(r[0].person_id, actor.workspaceId) }, details: approve ? { role: "member" } : {} });
}

/** An invitation as the Audit Log names it: the Contact's name, the invited address, or a link. */
async function invitationName(inv: { email: string | null; contact_person_id: string | null }, workspaceId: string): Promise<string | null> {
  if (inv.contact_person_id) return personName(inv.contact_person_id, workspaceId);
  return inv.email ?? "Invite link";
}

/** A person's name as the Audit Log keeps it; a Contact's opened with the Workspace's key. */
async function personName(personId: string, workspaceId: string): Promise<string | null> {
  const { data } = await db().from("profiles").select("id, name").eq("id", personId).maybeSingle();
  return data ? (((await openNames(workspaceId, [data]))[0].name as string | undefined) ?? null) : null;
}
