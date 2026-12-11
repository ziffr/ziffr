// Release notices (spec 0081, ticket #1712; GLOSSARY: Notice, Release, Recipient, Publisher Domain, Feature Access): when an
// Owner publishes a Release, every Recipient of the list whose access is live (active, and its invitation mail was sent: one that never signed in has the
// invitation, not notices) gets one email that says "from <domain>, verified", names the list and the period and links to /r.
// Never a value, never a link that signs anyone in, never a confirm link, no tracking. One notice per Recipient per Release
// (a unique row, so a retry or a second call never doubles it), counted in a ledger of its own that erasing never resets
// (notice-rules.ts: the budget; the daily cap per address counts notices from every Owner, one shared allowance); the Workspace's Sending Limit is not touched; a Trial Workspace's daily message limit counts them. Lapse: an Owner whose feature access lapsed or
// whose Publisher Domain is no longer verified and live sends nothing and is told so. An address that asked not to be mailed
// gets nothing, and the Owner sees only "held", the same as for a limit.
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { featureAccess } from "@ziffr/core/feature-access";
import { signInvitationStopToken } from "@ziffr/core/invitation-stop";
import { isAddress, mailboxKey, sendMail, type MailTransport } from "@ziffr/core/mail";
import { neverRouted } from "@ziffr/core/practice";
import { openRows } from "@ziffr/core/sealed-columns";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { claimTrialReleaseMail } from "@ziffr/core/trial-release-lists";
import { assertPublisherDomainLive, assertPublisherDomainVerified, DomainLookupFailed, type TxtResolver } from "./publisher-domain";
import { assertMaySeeRelease, assertOwner, ownList, publishRelease } from "./release-lists";
import { cleanNoticeBase, NOTICE_FLOOR, NOTICES_PER_ADDRESS_PER_DAY, NOTICES_PER_RECIPIENT, noticeSubject, noticeText } from "./notice-rules";
import { addressHashOf } from "./recipient-rules";

const UUID = /^[0-9a-f-]{36}$/;

/** What sending notices needs: the Installation's address, and (for tests) the DNS lookup and the mail transport. `base` must be
 * the configured site address (ZIFFR_SITE_URL), never taken from a request header; left out, it is read from the settings. */
export type NoticeDeps = { base?: string; resolveTxt?: TxtResolver; transport?: MailTransport };

/** What the Owner sees of the notices of one Release. `lapsed` says why nothing goes: the feature access lapsed, or the domain is no longer verified. `waiting` are active Recipients not yet told: a limit, a stop or a failure held them. `unsignedIn` are Recipients invited who have not signed in: they are neither told nor held. */
export type ReleaseNoticeStatus = { sent: number; failed: number; waiting: number; unsignedIn: number; lapsed: "access" | "domain" | null };

/** What one run of sending did. A lapsed Owner sends nothing; "lookup" means the domain's record could not be looked up just now (not that it is wrong). */
export type NoticeRun = { lapsed: "access" | "domain" | "lookup" | null; sent: number; held: number; failed: number };

/** The Release, if it is on a list of this Owner and not withdrawn; Forbidden otherwise, the same for one that does not exist. */
async function ownRelease(actor: Actor, releaseId: unknown): Promise<{ id: string; list_id: string; period_start: string; published_at: string; withdrawn: boolean }> {
  if (typeof releaseId !== "string" || !UUID.test(releaseId)) throw new Forbidden();
  const { data, error } = await db().from("releases").select("id, list_id, metric_id, period_start, published_at, withdrawn_at").eq("workspace_id", actor.workspaceId).eq("id", releaseId).maybeSingle();
  if (error) throw new Error("The Release could not be read.");
  if (!data) throw new Forbidden();
  const list = await ownList(actor, data.list_id as string, { allowEnded: true });
  // On an ended list another Owner reads the Release only for a Metric they see themselves.
  await assertMaySeeRelease(actor, list, data.metric_id);
  return { id: data.id as string, list_id: data.list_id as string, period_start: data.period_start as string, published_at: data.published_at as string, withdrawn: !!data.withdrawn_at };
}

const LIVE_CHECK_MS = 5 * 60_000;
const LIVE_CHECK_MAX = 500;
// A successful live check of a Publisher Domain, per Owner and domain, for five minutes: a DNS lookup takes seconds and every
// send would pay it. A failure is never kept. The domain is still read from the database each time and must be the same.
const liveChecks = new Map<string, number>();

/** Forgets the kept live checks of Publisher Domains. For tests. */
export function forgetLiveDomainChecks(): void { liveChecks.clear(); }

async function publisherDomainLive(actor: Actor, resolveTxt?: TxtResolver): Promise<string> {
  const domain = await assertPublisherDomainVerified(actor);
  const key = `${actor.personId}|${domain}`;
  const until = liveChecks.get(key);
  if (until !== undefined && until > Date.now()) return domain;
  liveChecks.delete(key);
  const live = await assertPublisherDomainLive(actor, { resolveTxt });
  if (liveChecks.size >= LIVE_CHECK_MAX) liveChecks.delete(liveChecks.keys().next().value as string);
  liveChecks.set(`${actor.personId}|${live}`, Date.now() + LIVE_CHECK_MS);
  return live;
}

/** The distinct Recipients of a list whose access is live and whose invitation mail was really sent, with their addresses opened: one that does not open is left out. */
async function activeRecipients(actor: Actor, listId: string): Promise<{ email: string; exactHash: string }[]> {
  const { data, error } = await db().from("release_list_recipients").select("id, email, exact_hash").eq("workspace_id", actor.workspaceId).eq("list_id", listId).eq("status", "active").not("invited_mail_at", "is", null);
  if (error) throw new Error("The Recipients could not be read.");
  const seen = new Set<string>();
  const out: { email: string; exactHash: string }[] = [];
  for (const r of await openRows("release_list_recipients", actor.workspaceId, (data ?? []) as Record<string, unknown>[])) {
    if (typeof r.email !== "string" || typeof r.exact_hash !== "string" || seen.has(r.exact_hash)) continue;
    seen.add(r.exact_hash);
    out.push({ email: r.email, exactHash: r.exact_hash });
  }
  return out;
}

/** Tells every active Recipient of the Release's list, once each. Owner only. Safe to call again (a retry, or after a limit
 * was held): a Recipient already told is skipped, one held or failed is tried again, within the budget. Nothing is sent, and
 * the answer says why, when the feature access lapsed or the Publisher Domain is not verified and live in DNS. The Release
 * must not be withdrawn. `base` is the Installation's address; the one link in the mail is `<base>/r`. */
export async function sendReleaseNotices(actor: Actor, releaseId: string, deps: NoticeDeps): Promise<NoticeRun> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const release = await ownRelease(actor, releaseId);
  if (release.withdrawn) throw new Refused("This Release was withdrawn. Nobody is told of it.");
  // An ended list (its Owner was erased) tells nobody; ownList refuses it.
  await ownList(actor, release.list_id);
  const base = cleanNoticeBase(deps.base ?? (await settingsInEffect()).ZIFFR_SITE_URL);
  if (!base) throw new Error("The Installation's address is not set.");
  const access = await featureAccess(actor, "release_lists");
  if (access.value === false || access.value === 0) return { lapsed: "access", sent: 0, held: 0, failed: 0 };
  let domain: string;
  try {
    domain = await publisherDomainLive(actor, deps.resolveTxt);
  } catch (e) {
    if (e instanceof DomainLookupFailed) return { lapsed: "lookup", sent: 0, held: 0, failed: 0 };
    if (e instanceof Refused) return { lapsed: "domain", sent: 0, held: 0, failed: 0 };
    throw e;
  }
  const list = await ownList(actor, release.list_id);
  const run: NoticeRun = { lapsed: null, sent: 0, held: 0, failed: 0 };
  for (const to of (await activeRecipients(actor, list.id)).map((r) => ({ ...r, email: r.email.toLowerCase() }))) {
    if (!isAddress(to.email) || neverRouted(to.email)) { run.held++; continue; }
    const stopToken = signInvitationStopToken(mailboxKey(to.email));
    // No stop link can be signed: nothing goes, as for an invitation.
    if (!stopToken) { run.held++; continue; }
    const { data: claim, error } = await db().rpc("claim_release_notice", {
      p_release: release.id, p_owner: actor.personId, p_exact_hash: to.exactHash, p_mailbox_hash: addressHashOf(to.email), p_stop_key: mailboxKey(to.email),
      p_floor: NOTICE_FLOOR, p_per_recipient: NOTICES_PER_RECIPIENT, p_per_address: NOTICES_PER_ADDRESS_PER_DAY,
    });
    if (error) throw new Error("The notices could not be sent.");
    if (claim === "held") { run.held++; continue; }
    if (claim !== "ok") continue; // 'done' (told already) or 'gone' (no longer live): nothing to send
    // A trial's daily message limit counts notices too; one it holds is tried again later, like any other held notice.
    if (!(await claimTrialReleaseMail(actor.workspaceId, false))) {
      run.held++;
      await db().from("release_notices").update({ state: "held", updated_at: new Date().toISOString() }).eq("release_id", release.id).eq("exact_hash", to.exactHash).eq("state", "sent");
      continue;
    }
    const stopUrl = `${base}/api/unsubscribe/invitations/${stopToken}`;
    try {
      await sendMail({ to: to.email, subject: noticeSubject(domain), unsubscribe: stopUrl, text: noticeText({ domain, listName: list.name, periodStart: release.period_start, publishedAt: release.published_at, base, stopUrl }) }, actor.workspaceId, deps.transport);
      run.sent++;
    } catch {
      run.failed++;
      await db().from("release_notices").update({ state: "failed", updated_at: new Date().toISOString() }).eq("release_id", release.id).eq("exact_hash", to.exactHash).eq("state", "sent");
    }
  }
  return run;
}

/** The notices of one Release as the Owner sees them. Owner only; reading never needs the feature. `lapsed` is worked out
 * without a DNS lookup (a domain that is verified but whose record has gone shows only when notices are sent). */
export async function getReleaseNoticeStatus(actor: Actor, releaseId: string): Promise<ReleaseNoticeStatus> {
  assertOwner(actor);
  const release = await ownRelease(actor, releaseId);
  const [rows, recipients, access, pending] = await Promise.all([
    db().from("release_notices").select("state").eq("release_id", release.id),
    activeRecipients(actor, release.list_id),
    featureAccess(actor, "release_lists"),
    db().from("release_list_recipients").select("exact_hash").eq("workspace_id", actor.workspaceId).eq("list_id", release.list_id).eq("status", "pending"),
  ]);
  if (rows.error || pending.error) throw new Error("The notices could not be read.");
  const count = (s: string) => (rows.data ?? []).filter((r) => r.state === s).length;
  let lapsed: ReleaseNoticeStatus["lapsed"] = null;
  if (access.value === false || access.value === 0) lapsed = "access";
  else { try { await assertPublisherDomainVerified(actor); } catch (e) { if (e instanceof Refused) lapsed = "domain"; else throw e; } }
  return { sent: count("sent"), failed: count("failed"), waiting: Math.max(0, recipients.length - count("sent")), unsignedIn: new Set((pending.data ?? []).map((r) => r.exact_hash)).size, lapsed };
}

/** Publishes a Release (publishRelease) and then tells the list's active Recipients, once each. The Release stands whatever
 * happens to the notices: they are tried again by calling sendReleaseNotices, and the Owner sees their status. Owner only. */
export async function publishReleaseAndNotify(actor: Actor, listId: string, metricId: number, reason: string, deps: NoticeDeps): Promise<{ id: string; version: number; unchanged?: true; notices: NoticeRun | null }> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  const release = await publishRelease(actor, listId, metricId, reason);
  // The same number again: nothing new was published, so nobody is told again (tell the others again is on the Release).
  if (release.unchanged) return { ...release, notices: null };
  try {
    return { ...release, notices: await sendReleaseNotices(actor, release.id, deps) };
  } catch {
    return { ...release, notices: null };
  }
}
