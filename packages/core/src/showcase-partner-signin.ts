// A Showcase Partner's one-time sign-in (GLOSSARY: Showcase Partner, Showcase Builder, Showcase Admin; spec 0101 ticket 13, decision 35):
// a Showcase-only Installation takes no real sign-in, and the people of a Partner have a profile and no sign-in account, so a Builder or
// Admin comes to the Partner's screen by a link made with their Showcase Key (or by the operator). The link is 256 random bits kept only
// as a hash, valid ten minutes and used once; using it makes a session of its own (never a made-up person's visit, never a real sign-in)
// for exactly that person and that Partner. The database re-checks on every read that the Partner is active and the person still holds
// a role in it. SECURITY: the session is read only by the Partner's screen; nothing here reads or writes a sign-in account.
import { recordInstallationEvent } from "./installation-admins";
import { db } from "./db";
import { hashShowcaseSecret, looksLikeShowcaseSecret, newShowcaseSecret } from "./showcase-secret";
import { showcaseGate, type ShowcaseServiceActor } from "./showcase-service";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";

/** How long a link lives. */
export const PARTNER_LINK_MINUTES = 10;
/** How long a Partner session lasts, from the moment the link is used. Not renewed. */
export const PARTNER_SESSION_HOURS = 8;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERSON = /^[A-Za-z0-9_-]{1,64}$/;

/** The actor of a Partner session: marked as a key with every scope and no one-Showcase limit, which is all a link may be made with.
 * So a link session never does more than the Showcase Key that made it: it makes no key, revokes no key and manages no person (the
 * gates of showcase-service.ts and showcase-keys.ts refuse a key for those), whatever role the person holds. Never built from a request. */
export function partnerSessionActor(session: PartnerSession): ShowcaseServiceActor {
  return { personId: session.personId, partnerId: session.partnerId, viaKey: { scopes: ["showcase:read", "showcase:build", "showcase:words"], onlyShowcase: null }, viaSession: true };
}

/** A Partner session as the app uses it: who, for which Partner, until when. */
export type PartnerSession = { personId: string; partnerId: string; expiresAt: string };

/** Makes the link for a person who holds a role in a Partner. Callable only by `makeOwnPartnerSignIn` below (a key's own person) and
 * by the operator command (any person of a Partner): neither is a request's word, so the person and the Partner are checked again in
 * the database (an active Partner, a role held, a real person). The token is returned once and kept only as a hash. */
export async function issuePartnerSignIn(input: { partnerId: string; personId: string; madeBy: string; keyId?: string | null }): Promise<{ token: string; expiresAt: string }> {
  if (!(await showcasesAreOn())) throw new ShowcaseRefused("Showcases are switched off on this Installation (ZIFFR_SHOWCASES).");
  if (!UUID.test(input.partnerId) || !PERSON.test(input.personId)) throw new ShowcaseRefused("That person has no place in a Partner.");
  const token = newShowcaseSecret();
  const { data, error } = await db().rpc("showcase_partner_link_make", { p_hash: hashShowcaseSecret(token), p_partner: input.partnerId, p_person: input.personId, p_minutes: PARTNER_LINK_MINUTES, p_by: input.madeBy, p_key: input.keyId ?? null });
  const row = (data as { expires_at: string }[] | null)?.[0];
  if (error || !row) {
    const why = String(error?.message ?? "");
    if (why.includes("showcase_too_many_links")) throw new ShowcaseRefused("Too many sign-in links are waiting; use one or wait a few minutes.");
    throw new ShowcaseRefused("That person has no place in a Partner.");
  }
  await recordInstallationEvent(input.madeBy, "showcase.partner_link_made", input.personId);
  return { token, expiresAt: row.expires_at };
}

/** A sign-in link for the person a Showcase Key stands for (`showcase login`). The key must hold all three scopes and not be limited
 * to one Showcase, because the screen it opens does everything a Builder may do; a read-only or one-Showcase key opens nothing more
 * than it already may. The person comes from the key, never from the request. */
export async function makeOwnPartnerSignIn(actor: ShowcaseServiceActor): Promise<{ token: string; expiresAt: string }> {
  const { partner } = await showcaseGate(actor, "builder");
  const key = actor.viaKey;
  // A link session mints no link, and only a real key (one that can be revoked) may: a link tied to no key would never end.
  if (actor.viaSession || !key?.keyId) throw new ShowcaseRefused("Only a Showcase Key may open the Partner's screen.");
  if (key.onlyShowcase || !["showcase:read", "showcase:build", "showcase:words"].every((s) => key.scopes.includes(s))) throw new ShowcaseRefused("Only a key with every scope and no limit to one Showcase may open the Partner's screen.");
  return issuePartnerSignIn({ partnerId: partner.id, personId: actor.personId, madeBy: actor.personId, keyId: key.keyId });
}

/** The result of using a link: the session's secret (for the cookie, shown to nobody) and for whom. */
export type PartnerEntry = PartnerSession & { secret: string };

/** Uses a link, once. Null for anything that is not a live link (unknown, used, expired, or whose person has no place in an active
 * Partner now) or when Showcases are off. */
export async function enterPartnerScreen(token: unknown): Promise<PartnerEntry | null> {
  if (!looksLikeShowcaseSecret(token)) return null;
  if (!(await showcasesAreOn().catch(() => false))) return null;
  const secret = newShowcaseSecret();
  const { data, error } = await db().rpc("showcase_partner_redeem", { p_hash: hashShowcaseSecret(token), p_session_hash: hashShowcaseSecret(secret), p_hours: PARTNER_SESSION_HOURS });
  const row = (data as { person_id: string; partner_id: string; expires_at: string }[] | null)?.[0];
  if (error || !row) return null;
  await recordInstallationEvent(row.person_id, "showcase.partner_signed_in", row.partner_id);
  return { secret, personId: row.person_id, partnerId: row.partner_id, expiresAt: row.expires_at };
}

/** The session a cookie's secret belongs to, or null: unknown, over, ended, the person's role gone, the Partner suspended, or
 * Showcases off. Any failure to ask is no. */
export async function partnerSessionOf(secret: unknown): Promise<PartnerSession | null> {
  if (!looksLikeShowcaseSecret(secret)) return null;
  try {
    if (!(await showcasesAreOn())) return null;
    const { data, error } = await db().rpc("showcase_partner_check", { p_session_hash: hashShowcaseSecret(secret) });
    const row = (data as { person_id: string; partner_id: string; expires_at: string }[] | null)?.[0];
    return error || !row ? null : { personId: row.person_id, partnerId: row.partner_id, expiresAt: row.expires_at };
  } catch {
    return null;
  }
}

/** Ends a session (Sign out). Best effort: the cookie goes either way. */
export async function leavePartnerScreen(secret: unknown): Promise<void> {
  if (!looksLikeShowcaseSecret(secret)) return;
  await db().rpc("showcase_partner_end", { p_session_hash: hashShowcaseSecret(secret) });
}
