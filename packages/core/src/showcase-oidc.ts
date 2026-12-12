// The CI update path (GLOSSARY: Showcase Trust, Linked Showcase, Showcase Key; spec 0102 decision 26, ticket 8b): a GitHub Actions
// workflow sends its ID token and, if it matches the Showcase's Trust, gets a Showcase Key that lives 15 minutes, for that one
// Showcase, with showcase:build only (no key of its own, no Access Word, no read of the Partner's other Showcases).
// SECURITY: this is a sign-in by a token anyone can post. Everything is outside input and checked before it is believed
// (showcase-oidc-token.ts); the Trust is looked up by the Partner and Showcase NAMED in the request, never by the token's own words;
// every failure is the same `ShowcaseOidcRefused` for the caller, and the reason (a claim's name, never a value or the token) goes only
// to the Installation audit, and only once a Trust was found, so a stranger's guesses leave no row. Wrong tries count against the
// caller's address like wrong Showcase Keys (a flood is refused before any key set is fetched); a token and a workflow run exchange
// once (`showcase_oidc_tokens`). The key acts as the Trust's maker, so it stops working when that Admin leaves or the Partner is
// suspended; a Trust whose maker was erased makes none. The one call out is the key fetch of showcase-oidc-keys.ts.
import { createHash } from "node:crypto";
import { Refused } from "./actor";
import { db } from "./db";
import { auditWords, recordServiceEvent } from "./installation-admins";
import { githubKey, type JwksDeps } from "./showcase-oidc-keys";
import { mismatchWithTrust, SKEW_SECONDS, TokenRejected, verifyGithubToken, type GithubClaims } from "./showcase-oidc-token";
import { storeNewKey, showcaseAddressKey, wrongKeyLimit, wrongTryGate } from "./showcase-keys";
import { IMPLICIT_PARTNER_SLUG, showcaseGate } from "./showcase-service";
import { showcaseOidcIsOn } from "./showcase-switch";

/** The one answer for a token that does not work, whatever the reason. */
export const SHOWCASE_OIDC_REFUSED = "The token is not accepted.";
/** Minutes a key made by the exchange lives. */
export const SHOWCASE_OIDC_KEY_MINUTES = 15;
/** Keys made by the exchange that may be alive for one Trust at once. */
const MAX_LIVE_KEYS = 5;
const NAME = /^[a-z][a-z0-9-]{0,38}$/;

/** The refusal every failure ends in; says nothing of the reason. */
export class ShowcaseOidcRefused extends Refused {
  constructor() {
    super(SHOWCASE_OIDC_REFUSED);
    this.name = "ShowcaseOidcRefused";
  }
}
/** Thrown where the exchange is switched off, so a route can answer as if there were nothing there. */
export class ShowcaseOidcOff extends Error {}

/** A short word that names why, for the log; never a value. */
class Why extends Error {}
const why = (word: string) => new Why(word);

/** What a successful exchange gives: the key (shown once), when it ends and the Showcase it is limited to. */
export type ShowcaseOidcKey = { key: string; expiresAt: string; showcase: string };

/** Notes the failure for the Partner (one audit row naming the claim) once a Trust is known. */
const logRefusal = (partner: string, showcase: string, reason: string) => recordServiceEvent("Showcase CI exchange", "showcase.oidc_refused", `${partner}/${showcase}: ${reason}`);

/** Looks up the Trust of a named Showcase; null for no Partner, no Showcase and no Trust alike. */
async function trustOf(partnerSlug: string, showcase: string) {
  const { data: partner } = await db().from("showcase_partners").select("id, slug").eq("slug", partnerSlug).maybeSingle();
  if (!partner) return null;
  const { data: s } = await db().from("showcases").select("id").eq("partner_id", partner.id).eq("name", showcase).maybeSingle();
  if (!s) return null;
  const { data: t } = await db().from("showcase_trusts").select("id, partner_id, showcase_id, issuer, repository_id, github_account_id, refs, workflow, environment, created_by").eq("showcase_id", s.id).maybeSingle();
  return t ? { partner: partner as { id: string; slug: string }, trust: t } : null;
}

/** How many keys made by the exchange are alive for a Trust. */
async function liveKeys(trustId: string, nowIso: string): Promise<number> {
  const { count, error } = await db().from("showcase_keys").select("id", { count: "exact", head: true }).eq("trust_id", trustId).is("revoked_at", null).gt("expires_at", nowIso);
  // Fail closed: a count that could not be read is an error (the exchange is refused), never "none alive".
  if (error || count === null) throw new Error("The live keys could not be counted.");
  return count;
}

/** Marks the token and its run as used; refuses a second use of either. Also clears a few of the old rows. */
async function useOnce(trustId: string, c: GithubClaims, now: number): Promise<void> {
  const { data: old } = await db().from("showcase_oidc_tokens").select("id").lt("keep_until", new Date(now).toISOString()).limit(50);
  if (old?.length) await db().from("showcase_oidc_tokens").delete().in("id", old.map((r) => r.id as number));
  const { error } = await db().from("showcase_oidc_tokens").insert({
    trust_id: trustId, jti_hash: createHash("sha256").update(`oidc-jti:${c.jti}`).digest("hex"), run_key: `${c.runId ?? "0"}:${c.runAttempt}`, keep_until: new Date((c.exp + SKEW_SECONDS + 60) * 1000).toISOString(),
  });
  if (error?.code === "23505") throw why("replay");
  if (error) throw new Error("The token could not be noted.");
}

/** Exchanges a GitHub token for a short Showcase Key. `audience` is this server's address (its origin); `partner` is the Partner's
 * slug (the Installation's own when none is given). Throws ShowcaseOidcOff where the exchange is off and ShowcaseOidcRefused,
 * the one answer, for everything else; `deps` is for tests (a local key set, a clock). */
export async function exchangeGithubToken(
  input: { token: unknown; partner?: unknown; showcase: unknown; audience: string; address: string | null | undefined },
  deps: JwksDeps & { countLive?: typeof liveKeys } = {},
): Promise<ShowcaseOidcKey> {
  const countLive = deps.countLive ?? liveKeys;
  if (!(await showcaseOidcIsOn())) throw new ShowcaseOidcOff();
  const addressKey = typeof input.address === "string" && input.address ? showcaseAddressKey(input.address) : null;
  // No address, or too many wrong tries from it: refused before anything is looked at or fetched.
  if (!addressKey) throw new ShowcaseOidcRefused();
  const { refused, noteWrong } = await wrongTryGate(addressKey, await wrongKeyLimit());
  if (refused) { await noteWrong(); throw new ShowcaseOidcRefused(); }
  let known: { partner: string; showcase: string } | null = null;
  try {
    const slug = input.partner === undefined ? IMPLICIT_PARTNER_SLUG : input.partner;
    if (typeof slug !== "string" || !NAME.test(slug) || typeof input.showcase !== "string" || !NAME.test(input.showcase)) throw why("request");
    const found = await trustOf(slug, input.showcase);
    if (!found) throw why("trust");
    const { partner, trust } = found;
    known = { partner: partner.slug, showcase: input.showcase };
    const now = (deps.now ?? Date.now)();
    const claims = await verifyGithubToken(input.token, { audience: input.audience, now, keyFor: (kid) => githubKey(kid, deps) });
    const mismatch = mismatchWithTrust(claims, { repositoryId: Number(trust.repository_id), ownerId: Number(trust.github_account_id), refs: trust.refs as string[], workflow: trust.workflow as string, environment: (trust.environment as string | null) ?? null });
    if (mismatch) throw why(mismatch);
    // The key acts as the Trust's maker: with none (erased), or with no right left in a live Partner, the Trust makes no key.
    const maker = trust.created_by as string | null;
    if (!maker) throw why("maker");
    try { await showcaseGate({ personId: maker, partnerId: partner.id }, "builder"); } catch { throw why("maker"); }
    const nowIso = new Date(now).toISOString();
    if ((await countLive(trust.id as string, nowIso)) >= MAX_LIVE_KEYS) throw why("too_many");
    await useOnce(trust.id as string, claims, now);
    const made = await storeNewKey({
      partner_id: partner.id, person_id: maker, name: auditWords(`ci ${claims.repository}`).slice(0, 80), kind: "ephemeral", trust_id: trust.id, scopes: ["showcase:build"], showcase_id: trust.showcase_id,
      expires_at: new Date(now + SHOWCASE_OIDC_KEY_MINUTES * 60_000).toISOString(), created_by: null,
    }, nowIso);
    // The count above can be passed by parallel exchanges (each sees room): count again with the new key in, and take it back if over.
    // Fail closed: when several race, all the ones that see too many drop theirs, so the cap is never passed.
    // If the count itself fails, the new key is taken back too (it was never returned, but it would hold a slot until it ends).
    let over: boolean;
    try {
      over = (await countLive(trust.id as string, nowIso)) > MAX_LIVE_KEYS;
    } catch (e) {
      await db().from("showcase_keys").delete().eq("id", made.id);
      throw e;
    }
    if (over) {
      await db().from("showcase_keys").delete().eq("id", made.id);
      throw why("too_many");
    }
    await recordServiceEvent("Showcase CI exchange", "showcase.oidc_exchanged", `${partner.slug}/${input.showcase} ${claims.repository} ${claims.ref.replace("refs/heads/", "")} ${(claims.sha ?? "").slice(0, 7)} ${claims.actor ?? "?"} run ${claims.runId ?? "?"}`);
    return { key: made.secret, expiresAt: made.expiresAt, showcase: input.showcase };
  } catch (e) {
    await noteWrong();
    const reason = e instanceof TokenRejected || e instanceof Why ? (e instanceof TokenRejected ? e.reason : e.message) : "error";
    if (known && reason !== "error") await logRefusal(known.partner, known.showcase, reason).catch(() => undefined);
    if (!(e instanceof TokenRejected) && !(e instanceof Why)) console.error("showcase oidc exchange failed", e instanceof Error ? e.name : "unknown");
    throw new ShowcaseOidcRefused();
  }
}
