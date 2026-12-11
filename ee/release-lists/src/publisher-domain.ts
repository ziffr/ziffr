// Publisher Domain (spec 0081, ticket #1710; GLOSSARY: Publisher Domain): an Owner proves a domain with a DNS TXT record that
// Ziffr gives them; their own sign-in address must be on that domain, which may not be a free mail provider's. Until it is
// verified nobody can be invited (assertPublisherDomainVerified, for the invitation ticket), and notices will say "from
// <domain>, verified". Owner only. Starting a claim and checking it need Feature Access (an account without it must not
// hold a name), reading and letting go never do. A domain is verified by one Workspace at a time; whoever asks second is
// refused without being told who holds it. The DNS lookup is outside input and the answer is never shown: it is only
// compared with the challenge. The name is checked first (public names only), the lookup has a time limit, and attempts are
// counted per Owner and Workspace so that it cannot be used as a flood.
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { refuseWayOutInShowcaseOnly } from "@ziffr/core/showcase-switch";
import { Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { assertOwner } from "./release-lists";
import { assertOwnerAddressOn, DomainRefused, normalizeDomain, recordName, recordValue, txtProves } from "./publisher-domain-rules";

/** Attempts (starting a claim and checking one) an Owner may make in a Workspace in an hour. */
export const DOMAIN_ATTEMPTS_PER_HOUR = 10;
/** How long one DNS lookup may take, in milliseconds. */
export const DNS_TIMEOUT_MS = 4000;
const HOUR_MS = 3_600_000;
const UNIQUE_VIOLATION = "23505";

/** Looks up the TXT records of a name; the real one asks DNS, a test hands in its own. */
export type TxtResolver = (name: string) => Promise<string[][]>;

/** The real lookup: one try, a time limit, and nothing but TXT records of the name asked for. */
const dnsTxt: TxtResolver = async (name) => {
  // A Showcase-only Installation asks nobody outside, not even DNS (spec 0101 decision 30).
  refuseWayOutInShowcaseOnly();
  const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: 1 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), DNS_TIMEOUT_MS + 500); });
  try {
    return await Promise.race([resolver.resolveTxt(name), limit]);
  } finally {
    if (timer) clearTimeout(timer);
    resolver.cancel();
  }
};

/** What the Owner is told about their claim: the domain, and where to put which record until it is verified. */
export type PublisherDomainView = { domain: string; verified: boolean; verifiedAt: string | null; record: { type: "TXT"; name: string; value: string } | null };

/** The answer to a check: verified, or why not, in plain words. */
export type VerifyResult = { verified: boolean; message: string; /** Set when a verified domain's record was found gone: the record to put back (the same as before). */ record?: NonNullable<PublisherDomainView["record"]> };

const domainHash = (domain: string) => createHash("sha256").update(`ziffr-publisher-domain:${domain}`, "utf8").digest("hex");

type Claim = { id: string; domain: string; challenge: string; verified_at: string | null; check_window_start: string; check_count: number; removed: boolean; sealedChallenge: string };

/** The Owner's own row in this Workspace, opened, removed ones included (a removed claim keeps its attempt count for the hour), or null. */
async function ownRow(actor: Actor): Promise<Claim | null> {
  const { data, error } = await db().from("publisher_domains").select("id, domain, challenge, verified_at, check_window_start, check_count, removed_at").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).maybeSingle();
  if (error) throw new Error("The domain could not be read.");
  if (!data) return null;
  const [row] = await openRows("publisher_domains", actor.workspaceId, [data as Record<string, unknown>]);
  const domain = typeof row.domain === "string" ? row.domain : "";
  const challenge = typeof row.challenge === "string" ? row.challenge : "";
  if (!domain || !challenge) return null;
  return { id: row.id as string, domain, challenge, verified_at: (row.verified_at as string | null) ?? null, check_window_start: row.check_window_start as string, check_count: row.check_count as number, removed: Boolean(data.removed_at), sealedChallenge: (data as { challenge: string }).challenge };
}

/** The Owner's own claim in this Workspace, opened, or null (also when it was let go). */
async function ownClaim(actor: Actor): Promise<Claim | null> {
  const row = await ownRow(actor);
  return row && !row.removed ? row : null;
}

const view = (c: Claim): PublisherDomainView => ({
  domain: c.domain, verified: c.verified_at !== null, verifiedAt: c.verified_at,
  record: c.verified_at ? null : { type: "TXT", name: recordName(c.domain), value: recordValue(c.challenge) },
});

/** The Owner's own sign-in address, which the domain must match. */
async function ownAddress(actor: Actor): Promise<string | null> {
  const { data, error } = await db().from("profiles").select("email").eq("id", actor.personId).maybeSingle();
  if (error) throw new Error("Your address could not be read.");
  return (data?.email as string | null | undefined) ?? null;
}

/** Counts one attempt against the Owner's hour, or refuses when it is used up. Two tabs racing for the last place are told to try again. */
async function countAttempt(claim: Claim | null): Promise<void> {
  if (!claim) return;
  const fresh = Date.now() - new Date(claim.check_window_start).getTime() >= HOUR_MS;
  const count = fresh ? 0 : claim.check_count;
  if (count >= DOMAIN_ATTEMPTS_PER_HOUR) throw new Refused("Too many tries for now. Wait a while, then check again.");
  const { data, error } = await db().from("publisher_domains").update({ check_count: count + 1, check_window_start: fresh ? new Date().toISOString() : claim.check_window_start })
    .eq("id", claim.id).eq("check_count", claim.check_count).eq("check_window_start", claim.check_window_start).select("id");
  if (error) throw new Error("The domain could not be checked.");
  if (!data || data.length === 0) throw new Refused("Something else changed this at the same time. Try again.");
}

/** Whether a failed lookup means "there is no such record" (DNS answered, with nothing) rather than "we could not ask". */
const noRecord = (e: unknown): boolean => { const c = (e as { code?: unknown })?.code; return c === "ENODATA" || c === "ENOTFOUND"; };

/** A refusal because the domain's record could not be looked up at all (not because it is wrong): worth trying again in a few minutes. */
export class DomainLookupFailed extends Refused {}

/** Looks the record of a claim up and says: "ok" (it proves the claim), "gone" (DNS answered, with no record or another one) or
 * "unreachable" (we could not ask: never a reason to un-verify). */
async function recordState(claim: Claim, resolveTxt?: TxtResolver): Promise<"ok" | "gone" | "unreachable"> {
  let records: string[][];
  try {
    // The name was made by normalizeDomain when the claim was started: a public domain with a fixed label in front of it.
    records = await (resolveTxt ?? dnsTxt)(recordName(claim.domain));
  } catch (e) {
    return noRecord(e) ? "gone" : "unreachable";
  }
  return Array.isArray(records) && txtProves(records, claim.challenge) ? "ok" : "gone";
}

/** Marks a verified claim not verified (its record is gone), tied to the claim as read, also to the moment it was verified (so a stale "gone" cannot undo a re-verification made meanwhile); the challenge stays, so putting the same record back and checking again verifies it. */
async function unverify(actor: Actor, claim: Claim): Promise<void> {
  const { error } = await db().from("publisher_domains").update({ verified_at: null })
    .eq("id", claim.id).eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).eq("challenge", claim.sealedChallenge).is("removed_at", null).eq("verified_at", claim.verified_at as string);
  if (error) throw new Error("The domain could not be updated.");
}

/** Turns a rule's refusal into the Refused the screens show; anything else goes on as it was. */
const plainRefusal = (e: unknown): never => {
  if (e instanceof DomainRefused) throw new Refused(e.message);
  throw e;
};

/** Starts claiming a domain and says which TXT record to add; nothing is verified yet. Owner only; needs the Release Lists
 * feature. The Owner's own sign-in address must be on exactly this domain. Asking again for the same domain keeps the same
 * record (so one already added stays right); another domain replaces the claim and its record. */
export async function startPublisherDomain(actor: Actor, input: { domain: string }): Promise<PublisherDomainView> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  let domain: string;
  try {
    domain = normalizeDomain(input?.domain);
    assertOwnerAddressOn(domain, await ownAddress(actor));
  } catch (e) {
    return plainRefusal(e);
  }
  const existing = await ownRow(actor);
  // Counted before anything is written, and kept when the claim is replaced or was let go, so changing domains or removing is no way round the limit.
  await countAttempt(existing);
  if (existing && !existing.removed && existing.domain === domain) return view(existing);
  const challenge = randomBytes(24).toString("hex");
  const id = existing?.id ?? randomUUID();
  const sealed = await sealRow("publisher_domains", actor.workspaceId, { id, workspace_id: actor.workspaceId, owner_id: actor.personId, domain, domain_hash: domainHash(domain), challenge, verified_at: null });
  const { error } = existing
    ? await db().from("publisher_domains").update({ domain: sealed.domain, domain_hash: sealed.domain_hash, challenge: sealed.challenge, verified_at: null, removed_at: null }).eq("id", id).eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId)
    : await db().from("publisher_domains").insert({ ...sealed, check_count: 1 });
  if (error) throw new Error("The domain could not be saved.");
  return { domain, verified: false, verifiedAt: null, record: { type: "TXT", name: recordName(domain), value: recordValue(challenge) } };
}

/** Looks for the TXT record and, if it is right, verifies the domain. Owner only; needs the Release Lists feature. A wrong or
 * missing record, a lookup that fails or takes too long, and a domain another Workspace holds all answer in plain words; the
 * last never says who holds it. The Owner's address is checked again, so a changed address cannot keep a claim going. */
export async function verifyPublisherDomain(actor: Actor, deps: { resolveTxt?: TxtResolver } = {}): Promise<VerifyResult> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const claim = await ownClaim(actor);
  if (!claim) throw new Refused("Claim a domain first.");
  try {
    assertOwnerAddressOn(claim.domain, await ownAddress(actor));
  } catch (e) {
    return plainRefusal(e);
  }
  await countAttempt(claim);
  if (claim.verified_at) {
    // A verified domain is looked up again: only "no record or another record" un-verifies it, never a lookup that failed.
    const state = await recordState(claim, deps.resolveTxt);
    if (state === "ok") return { verified: true, message: `${claim.domain} is verified.` };
    if (state === "unreachable") return { verified: true, message: "Your domain's record could not be looked up just now, so it could not be checked. Try again in a few minutes." };
    await unverify(actor, claim);
    return { verified: false, message: `The record on ${recordName(claim.domain)} is gone or has changed. Put it back, wait a few minutes, then check again.`, record: { type: "TXT", name: recordName(claim.domain), value: recordValue(claim.challenge) } };
  }
  let records: string[][];
  try {
    // The name was made by normalizeDomain when the claim was started: a public domain with a fixed label in front of it.
    records = await (deps.resolveTxt ?? dnsTxt)(recordName(claim.domain));
  } catch (e) {
    return { verified: false, message: noRecord(e) ? `We found no record yet. Add it at ${recordName(claim.domain)}, wait a few minutes, then check again.` : "Your domain's record could not be looked up just now. Try again in a few minutes." };
  }
  if (Array.isArray(records) && records.length === 0) return { verified: false, message: `We found no record yet. Add it at ${recordName(claim.domain)}, wait a few minutes, then check again.` };
  if (!Array.isArray(records) || !txtProves(records, claim.challenge)) {
    return { verified: false, message: `The record on ${recordName(claim.domain)} does not match. It must be exactly ${recordValue(claim.challenge)}.` };
  }
  // Tied to the claim as it was read: if it was let go or swapped for another during the lookup, nothing is written.
  const { data: done, error } = await db().from("publisher_domains").update({ verified_at: new Date().toISOString() })
    .eq("id", claim.id).eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).eq("domain_hash", domainHash(claim.domain)).eq("challenge", claim.sealedChallenge).is("removed_at", null).is("verified_at", null).select("id");
  // The unique index says a domain is verified by one Workspace at a time; the answer does not say who holds it.
  if (error?.code === UNIQUE_VIOLATION) return { verified: false, message: "This domain cannot be verified for your Workspace." };
  if (error) throw new Error("The domain could not be verified.");
  if (!done || done.length === 0) return { verified: false, message: "Your claim changed while it was being checked. Check again." };
  return { verified: true, message: `${claim.domain} is verified.` };
}

/** The Owner's claim, with the record to add while it is not verified, or null. Owner only; reading, so no feature needed. */
export async function getPublisherDomain(actor: Actor): Promise<PublisherDomainView | null> {
  assertOwner(actor);
  const claim = await ownClaim(actor);
  return claim ? view(claim) : null;
}

/** Throws unless the Owner has a verified domain and still signs in on it; returns the domain. DNS is checked only when the
 * domain is verified, not here: the invitation ticket should check the record again before it invites.  The invitation of a Recipient
 * and a notice's "from <domain>, verified" depend on this (later tickets). Owner only. */
export async function assertPublisherDomainVerified(actor: Actor): Promise<string> {
  assertOwner(actor);
  const claim = await ownClaim(actor);
  if (!claim || !claim.verified_at) throw new Refused("Verify your company's domain first. Nobody can be invited before that.");
  try {
    assertOwnerAddressOn(claim.domain, await ownAddress(actor));
  } catch (e) {
    return plainRefusal(e);
  }
  return claim.domain;
}

/** Like assertPublisherDomainVerified, and looks the TXT record up again: DNS is checked only when a domain is verified, so
 * whoever lets the record go (or loses the domain) must not keep inviting people on the strength of an old check. Used before
 * every invitation (spec 0081, ticket #1711). A lookup that fails or takes too long refuses too, in words that say to try
 * again; the answer of DNS is only compared with the challenge and never shown. Owner only. */
export async function assertPublisherDomainLive(actor: Actor, deps: { resolveTxt?: TxtResolver } = {}): Promise<string> {
  const domain = await assertPublisherDomainVerified(actor);
  const claim = await ownClaim(actor);
  if (!claim || !claim.verified_at || claim.domain !== domain) throw new Refused("Verify your company's domain first. Nobody can be invited before that.");
  const state = await recordState(claim, deps.resolveTxt);
  if (state === "unreachable") throw new DomainLookupFailed("Your domain's record could not be looked up just now. Try inviting again in a few minutes.");
  if (state === "gone") {
    // Found gone (not merely unreachable): the domain is no longer verified, so the Owner's screen shows the record to put back and a way to check again.
    await unverify(actor, claim);
    throw new Refused(`The record on ${recordName(claim.domain)} is gone or has changed. Put it back, then press Check now under Your domain.`);
  }
  return domain;
}

/** Lets go of the claim, which frees the domain for another Workspace. Owner only; never needs the feature. Nothing already
 * published changes; inviting needs a new verification. */
export async function removePublisherDomain(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const row = await ownRow(actor);
  if (!row || row.removed) return;
  // The row stays, marked removed, so that its attempt count survives (remove, start again is no way round the limit). Letting
  // go counts as an attempt but is never refused. verified_at is cleared so that the domain is free for another Workspace.
  const fresh = Date.now() - new Date(row.check_window_start).getTime() >= HOUR_MS;
  const count = Math.min((fresh ? 0 : row.check_count) + 1, DOMAIN_ATTEMPTS_PER_HOUR);
  const { data, error } = await db().from("publisher_domains").update({ removed_at: new Date().toISOString(), verified_at: null, check_count: count, check_window_start: fresh ? new Date().toISOString() : row.check_window_start })
    .eq("id", row.id).eq("check_count", row.check_count).eq("check_window_start", row.check_window_start).select("id");
  if (error) throw new Error("The domain could not be removed.");
  if (!data || data.length === 0) throw new Refused("Something else changed this at the same time. Try again.");
}
