// Showcase Keys (GLOSSARY: Showcase Key; spec 0101 decisions 7 to 12): the secret a Showcase Builder's program sends to the Showcase
// service's admin API, `zsk_<prefix>_<secret>`. It is bound to one Partner and one person, never to a Workspace: NOT an Access Key
// (access-keys.ts), shares neither its table nor its powers, and reaches only the Partner's own Showcases. Only a SHA-256 of the
// secret is stored; the secret is shown once, by the call that makes the key.
// SECURITY: `authenticateShowcaseKey` is the only door a key opens. It answers null, one answer, for an unknown key, a wrong one,
// an expired, a revoked one, a Partner that is suspended or gone, a maker who has left the Partner or is blocked, and for an
// address that has sent too many wrong keys; it compares in constant time; and it takes the key's rights from its maker's role NOW
// (the same gate as a person's own calls, showcase-service.ts), so a key never exceeds what its maker may do today. What it gives
// back becomes a `ShowcaseServiceActor` only through `showcaseKeyActor`; a key may make no key and manage no person.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Refused } from "./actor";
import { db } from "./db";
import { auditWords, isInstallationAdmin, recordInstallationEvent, recordServiceEvent, assertFreshInstallationAdmin } from "./installation-admins";
import { ShowcaseNotFound, resolveShowcaseActor, showcaseGate, type ShowcaseRole, type ShowcaseServiceActor } from "./showcase-service";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";
import { personBlocked } from "./user-block";

/** What a Showcase Key may be allowed to do (decision 8). */
export const SHOWCASE_KEY_SCOPES = ["showcase:read", "showcase:build", "showcase:words"] as const;
/** One scope of a Showcase Key. */
export type ShowcaseKeyScope = (typeof SHOWCASE_KEY_SCOPES)[number];
/** The one answer for a key that does not work, whatever the reason. */
export const SHOWCASE_KEY_DOES_NOT_WORK = "The key does not work.";
/** Days a key lasts when none is asked for, and the most. */
export const SHOWCASE_KEY_DEFAULT_DAYS = 90;
/** The most days a key may last. */
export const SHOWCASE_KEY_MAX_DAYS = 365;
/** Wrong keys one network address may send in an hour before every key from it is refused (Installation Setting ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR). */
export const SHOWCASE_WRONG_KEYS_PER_HOUR = 20;
/** Keys one person may hold at once in one Partner. */
const MAX_ACTIVE_KEYS = 25;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FORMAT = /^zsk_([0-9a-f]{12})_[A-Za-z0-9_-]{43}$/;
const hashOf = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** A key as the people who may see it see it: never the secret or its hash. */
export type ShowcaseKeyInfo = { id: string; name: string; /** "ephemeral" for a key the CI exchange made (spec 0102 decision 26). */ kind: "standard" | "ephemeral"; prefix: string; scopes: ShowcaseKeyScope[]; showcase: string | null; personId: string; expiresAt: string; revoked: boolean; lastUsedAt: string | null; createdBy: string | null; createdAt: string };
/** What a key that works stands for. */
export type ShowcaseKeyAuth = { keyId: string; prefix: string; /** "ephemeral" for a key the CI exchange made. */ kind: "standard" | "ephemeral"; partnerId: string; partnerSlug: string; personId: string; scopes: ShowcaseKeyScope[]; onlyShowcase: string | null };

const NO_SUCH_KEY = "No such key.";

/** The actor a key that works acts as: its maker, in its Partner, with its scopes and its one-Showcase limit, marked as a key. The
 * only way to such an actor; nothing from a request goes into it. */
export function showcaseKeyActor(auth: ShowcaseKeyAuth): ShowcaseServiceActor {
  return { personId: auth.personId, partnerId: auth.partnerId, viaKey: { scopes: [...auth.scopes], onlyShowcase: auth.onlyShowcase, keyId: auth.keyId } };
}

const KEY_COLUMNS = "id, name, kind, prefix, scopes, showcase_id, person_id, expires_at, revoked_at, last_used_at, created_by, created_at, showcases(name)";
const asInfo = (r: Record<string, unknown>): ShowcaseKeyInfo => ({
  id: r.id as string, name: r.name as string, kind: r.kind as "standard" | "ephemeral", prefix: r.prefix as string, scopes: r.scopes as ShowcaseKeyScope[],
  showcase: ((r.showcases as { name?: string } | null)?.name) ?? null, personId: r.person_id as string, expiresAt: r.expires_at as string,
  revoked: Boolean(r.revoked_at), lastUsedAt: (r.last_used_at as string | null) ?? null, createdBy: (r.created_by as string | null) ?? null, createdAt: r.created_at as string,
});

/** Makes a Showcase Key. A person makes their own (Builders and Admins); a Partner's Admin makes one for a person of the Partner;
 * on an Installation of one Partner only an Installation Admin has a key, and only their own. A key makes no key. Returns the
 * secret, once: nothing else keeps it. `showcase` limits the key to one Showcase of the Partner; `expiresInDays` is 1 to 365 (default 90). */
export async function makeShowcaseKey(
  actor: ShowcaseServiceActor,
  input: { name: string; scopes?: readonly string[]; expiresInDays?: number; showcase?: string | null; forPersonId?: string },
): Promise<{ id: string; prefix: string; secret: string; expiresAt: string }> {
  if (actor?.viaKey) throw new ShowcaseRefused("A key makes no key.");
  const forPerson = input?.forPersonId === undefined ? actor.personId : input.forPersonId;
  const { partner, roles } = await showcaseGate(actor, "builder");
  if (typeof forPerson !== "string" || forPerson.length === 0 || forPerson.length > 64) throw new Refused("That person cannot have a key.");
  if (forPerson !== actor.personId) {
    if (!roles.has("admin")) throw new ShowcaseRefused("Only a Showcase Admin may do this.");
    const { data: held } = await db().from("showcase_partner_people").select("role").eq("partner_id", partner.id).eq("person_id", forPerson);
    // Only people of this Partner; an Installation Admin who is not one has a key of their own only.
    if (!held?.length) throw new Refused("That person is not one of this Partner's people.");
  }
  const { data: who } = await db().from("profiles").select("id, made_up_in").eq("id", forPerson).maybeSingle();
  if (!who || who.made_up_in || (await personBlocked(forPerson))) throw new Refused("That person cannot have a key.");
  const name = String(input?.name ?? "").trim();
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) throw new Refused("A key needs a name of at most 80 characters.");
  const wanted = input?.scopes ?? SHOWCASE_KEY_SCOPES;
  if (!Array.isArray(wanted) || wanted.length === 0 || !wanted.every((s) => (SHOWCASE_KEY_SCOPES as readonly string[]).includes(s))) throw new Refused("A key's scopes are showcase:read, showcase:build and showcase:words.");
  const scopes = SHOWCASE_KEY_SCOPES.filter((s) => wanted.includes(s));
  const days = input?.expiresInDays ?? SHOWCASE_KEY_DEFAULT_DAYS;
  if (!Number.isInteger(days) || days < 1 || days > SHOWCASE_KEY_MAX_DAYS) throw new Refused(`A key lasts 1 to ${SHOWCASE_KEY_MAX_DAYS} days.`);
  let showcaseRecord: string | null = null;
  if (input?.showcase !== undefined && input.showcase !== null) {
    if (typeof input.showcase !== "string" || !/^[a-z][a-z0-9-]{0,38}$/.test(input.showcase)) throw new ShowcaseNotFound();
    const { data: s } = await db().from("showcases").select("id").eq("partner_id", partner.id).eq("name", input.showcase).maybeSingle();
    if (!s) throw new ShowcaseNotFound();
    showcaseRecord = s.id as string;
  }
  const now = new Date().toISOString();
  const { count } = await db().from("showcase_keys").select("id", { count: "exact", head: true }).eq("partner_id", partner.id).eq("person_id", forPerson).eq("kind", "standard").is("revoked_at", null).gt("expires_at", now);
  if ((count ?? 0) >= MAX_ACTIVE_KEYS) throw new Refused(`One person holds at most ${MAX_ACTIVE_KEYS} keys at once. Revoke one first.`);
  const made = await storeNewKey({ partner_id: partner.id, person_id: forPerson, name, scopes, showcase_id: showcaseRecord, expires_at: new Date(Date.now() + days * DAY).toISOString(), created_by: actor.personId }, now);
  await recordInstallationEvent(actor.personId, "showcase.key_made", `${partner.slug}/${made.prefix}`);
  return made;
}

/** Stores a new key row with a fresh secret and gives the secret back, once. The shared end of `makeShowcaseKey` and of the OIDC
 * exchange (showcase-oidc.ts); every rule about who may have a key is checked before it, by the caller. */
export async function storeNewKey(fields: Record<string, unknown>, now = new Date().toISOString()): Promise<{ id: string; prefix: string; secret: string; expiresAt: string }> {
  // A taken prefix is all but impossible (48 random bits); one more try covers it.
  for (let attempt = 0; attempt < 2; attempt++) {
    const prefix = randomBytes(6).toString("hex");
    const secret = `zsk_${prefix}_${randomBytes(32).toString("base64url")}`;
    const { data, error } = await db().from("showcase_keys").insert({ ...fields, prefix, secret_hash: hashOf(secret), created_at: now }).select("id").single();
    if (data) return { id: data.id as string, prefix, secret, expiresAt: fields.expires_at as string };
    if (error?.code !== "23505") break;
  }
  throw new Error("The key could not be created.");
}

/** The key of an address, as the wait for wrong tries counts it: a hash, never the address. */
export const showcaseAddressKey = (address: string) => hashOf(`showcase-key-address:${address.slice(0, 64)}`);

/** The keys the actor may see: a Builder's own, a Partner's Admin's all of the Partner's. Newest first; never a secret. A key lists none. */
export async function listShowcaseKeys(actor: ShowcaseServiceActor): Promise<ShowcaseKeyInfo[]> {
  if (actor?.viaKey) throw new ShowcaseRefused("A key lists no keys.");
  const { partner, roles } = await showcaseGate(actor, "builder");
  return keysOf(partner.id, roles.has("admin") ? null : actor.personId);
}

/** A Partner's keys (only one person's if named), newest first, with NO check of who asks: `listShowcaseKeys` and the operator's command only. */
export async function keysOf(partnerId: string, personId: string | null): Promise<ShowcaseKeyInfo[]> {
  let q = db().from("showcase_keys").select(KEY_COLUMNS).eq("partner_id", partnerId);
  if (personId) q = q.eq("person_id", personId);
  const { data } = await q.order("created_at", { ascending: false }).limit(500);
  return (data ?? []).map((r) => asInfo(r as Record<string, unknown>));
}

/** Revokes a key for good: its own person, its Partner's Admin, or an Installation Admin (also while the Partner is suspended).
 * Anyone else, and a key that is not there, get the same answer. Revoking a revoked key changes nothing. A key revokes no key. */
export async function revokeShowcaseKey(actor: ShowcaseServiceActor, id: string): Promise<void> {
  if (actor?.viaKey) throw new ShowcaseRefused("A key revokes no key.");
  if (typeof id !== "string" || !UUID.test(id) || typeof actor?.personId !== "string" || !actor.personId) throw new Refused(NO_SUCH_KEY);
  const { data: key } = await db().from("showcase_keys").select("id, partner_id, person_id, prefix, showcase_partners(slug)").eq("id", id).maybeSingle();
  if (!key) throw new Refused(NO_SUCH_KEY);
  let allowed = false;
  if (typeof actor.partnerId === "string" && actor.partnerId === key.partner_id) {
    const { data: held } = await db().from("showcase_partner_people").select("role").eq("partner_id", key.partner_id).eq("person_id", actor.personId);
    const mine = new Set((held ?? []).map((r) => r.role as ShowcaseRole));
    allowed = mine.has("admin") || (key.person_id === actor.personId && mine.size > 0);
  }
  if (!allowed) {
    // As an Installation Admin and nothing else: this needs a recent sign-in.
    if (!(await isInstallationAdmin(actor))) throw new Refused(NO_SUCH_KEY);
    await assertFreshInstallationAdmin(actor);
  }
  await endKey(actor.personId, id, `${(key.showcase_partners as unknown as { slug: string } | null)?.slug ?? "?"}/${key.prefix}`);
}

/** The revoking itself, with NO check of who asks: `revokeShowcaseKey` and the operator's command only (which pass no person). Audits as the person, or as the service. */
export async function endKey(by: string | null, id: string, subject: string): Promise<void> {
  const { error } = await db().from("showcase_keys").update({ revoked_at: new Date().toISOString(), revoked_by: by }).eq("id", id).is("revoked_at", null);
  if (error) throw new Error("The key could not be revoked.");
  if (by) await recordInstallationEvent(by, "showcase.key_revoked", subject);
  else await recordServiceEvent("Showcase operator", "showcase.key_revoked", subject);
}

/** Wrong tries one address may make in an hour (the Installation Setting, or the default). */
export async function wrongKeyLimit(): Promise<number> {
  const { data } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR").maybeSingle();
  const n = Number(String(data?.value ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : SHOWCASE_WRONG_KEYS_PER_HOUR;
}

/** Notes one wrong try against an address (a hash of it): the wait that Showcase Keys and Access Words share. Always returns null. */
export function noteWrongTry(addressKey: string, limit: number): () => Promise<null> {
  return async () => { await db().rpc("showcase_key_wrong", { p_address_key: addressKey, p_limit: limit }); return null; };
}

/** Whether this address is over its limit (not even looked at; the try renews the wait), and a function that notes one wrong try
 * against it. Fails closed when the database cannot say. */
export async function wrongTryGate(addressKey: string, limit: number): Promise<{ refused: boolean; noteWrong: () => Promise<null> }> {
  const noteWrong = noteWrongTry(addressKey, limit);
  const { data: blocked, error } = await db().rpc("showcase_key_blocked", { p_address_key: addressKey, p_limit: limit });
  return { refused: Boolean(error) || blocked !== false, noteWrong };
}

/** Checks the secret a request sent as its bearer. Returns what the key stands for, or null, one answer, for everything else
 * (see the top of this file); it never throws and never says why. `address` is the connecting address the server's own proxy
 * wrote (installation-address.ts `connectingAddress`), for the limit on wrong keys: past 20 an hour (a rising wait: each further
 * try renews the hour) every key from it is refused. `write` says the call uses a write scope, which the Installation's audit records. */
export async function authenticateShowcaseKey(secret: unknown, opts: { address: string | null | undefined; write?: boolean }): Promise<ShowcaseKeyAuth | null> {
  try {
    // No address (no trusted proxy to say it): fail closed, with no note against any shared bucket, so one caller cannot lock the rest out.
    if (typeof opts?.address !== "string" || opts.address.length === 0) return null;
    const limit = await wrongKeyLimit();
    const addressKey = showcaseAddressKey(opts.address);
    const { refused, noteWrong } = await wrongTryGate(addressKey, limit);
    if (refused) return await noteWrong();
    const m = typeof secret === "string" && secret.length <= 100 ? FORMAT.exec(secret) : null;
    // Always compared with something of the right size, so a missing key takes as long as a wrong one.
    const { data: k } = m ? await db().from("showcase_keys").select("id, partner_id, person_id, prefix, kind, secret_hash, scopes, showcase_id, expires_at, revoked_at, showcases(name)").eq("prefix", m[1]).maybeSingle() : { data: null };
    const given = Buffer.from(hashOf(typeof secret === "string" ? secret : ""), "hex");
    const stored = Buffer.from(k?.secret_hash ?? "0".repeat(64), "hex");
    const same = timingSafeEqual(given, stored);
    if (!m || !k || !same) return await noteWrong();
    // From here the secret is right: the other reasons are not counted as wrong keys (an expired key in a loop must not lock a firm out).
    if (k.revoked_at || new Date(k.expires_at as string).getTime() <= Date.now()) return null;
    if (!(await showcasesAreOn())) return null;
    const { data: who } = await db().from("profiles").select("made_up_in").eq("id", k.person_id).maybeSingle();
    if (!who || who.made_up_in || (await personBlocked(k.person_id as string))) return null;
    // Its maker's role today decides: the same gate as their own calls (suspended Partner, removed person, Installation Admin).
    const scopes = k.scopes as ShowcaseKeyScope[];
    const onlyShowcase = ((k.showcases as unknown as { name?: string } | null)?.name) ?? null;
    if (k.showcase_id && !onlyShowcase) return null;
    const actor: ShowcaseServiceActor = { personId: k.person_id as string, partnerId: k.partner_id as string, viaKey: { scopes, onlyShowcase } };
    const { partner } = await resolveShowcaseActor(actor);
    // On an Installation of one Partner the gate gives the implicit Partner: a key of any other does not work there.
    if (partner.id !== k.partner_id) return null;
    // Last used: written at most once an hour.
    await db().from("showcase_keys").update({ last_used_at: new Date().toISOString() }).eq("id", k.id).or(`last_used_at.is.null,last_used_at.lt.${new Date(Date.now() - HOUR).toISOString()}`);
    // The routes ticket: this line is recorded once the key is right, before the route checks the write scope; that ticket should call it only after the scope check.
    if (opts.write) await recordInstallationEvent(k.person_id as string, "showcase.key_used_write", auditWords(`${partner.slug}/${k.prefix}`));
    return { keyId: k.id as string, prefix: k.prefix as string, kind: k.kind === "ephemeral" ? "ephemeral" : "standard", partnerId: partner.id, partnerSlug: partner.slug, personId: k.person_id as string, scopes, onlyShowcase };
  } catch {
    // Any failure to ask is no.
    return null;
  }
}

/** Records in the Installation audit that a key was used with a write scope; a route calls it once the key is right AND holds the scope. */
export async function noteShowcaseKeyWrite(auth: ShowcaseKeyAuth): Promise<void> {
  await recordInstallationEvent(auth.personId, "showcase.key_used_write", auditWords(`${auth.partnerSlug}/${auth.prefix}`));
}
