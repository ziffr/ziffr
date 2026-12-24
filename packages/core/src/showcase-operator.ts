// The operator's way to Showcase Partners and Showcase Keys (GLOSSARY: Showcase Partner, Showcase Key; spec 0101 decisions 5, 7-9
// and ticket 13, first part): what a person with server access does with `docker compose exec app node docker/showcase-admin.mjs`,
// where an Installation Admin cannot sign in (a Showcase-only Installation has no real sign-in) and no SQL should be needed.
// SECURITY: the proof of who asks is the job secret, checked by the one route that calls this (api/jobs/showcase-admin); here it is
// object identity, like the Runner's person (showcase-runner-actor.ts): only `showcaseOperator()` makes an operator, so no request
// field can stand for one. Every function checks it. A key is made as the PERSON it is for, through the same gate as that person's
// own call (so a person with no role in the Partner gets none, and a key makes no key); the secret is returned once to the route
// and kept nowhere. Every change leaves a line in the Installation's audit as the service "Showcase operator", never a secret; listings change nothing and leave none.
import { randomUUID } from "node:crypto";
import { Refused } from "./actor";
import { db } from "./db";
import { recordServiceEvent } from "./installation-admins";
import { isAddress } from "./mail";
import { allPartners, insertPartner, partnersAreHosted, setKpiRecording, setPartnerSuspended, type ShowcasePartner } from "./showcase-service";
import { endKey, keysOf, makeShowcaseKey, type ShowcaseKeyInfo } from "./showcase-keys";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";

const issued = new WeakSet<object>();
/** Whoever holds the job secret; made only by `showcaseOperator`. */
export type ShowcaseOperator = { readonly operator: true };

/** The operator: call only after the job secret was checked. A new object each call. */
export function showcaseOperator(): ShowcaseOperator {
  const op: ShowcaseOperator = { operator: true };
  issued.add(op);
  return op;
}

async function ready(op: unknown): Promise<void> {
  if (typeof op !== "object" || op === null || !issued.has(op)) throw new ShowcaseRefused("Only the operator may do this.");
  if (!(await showcasesAreOn())) throw new ShowcaseRefused("Showcases are switched off on this Installation (ZIFFR_SHOWCASES).");
}

const SLUG = /^[a-z][a-z0-9]{0,11}$/;
const PREFIX = /^[0-9a-f]{12}$/;

async function partnerBySlug(slug: unknown): Promise<{ id: string; slug: string }> {
  if (typeof slug !== "string" || !SLUG.test(slug)) throw new Refused("No such Partner.");
  const { data } = await db().from("showcase_partners").select("id, slug").eq("slug", slug).maybeSingle();
  if (!data) throw new Refused("No such Partner.");
  return data as { id: string; slug: string };
}

/** The person with this address, made if there is none: an ordinary profile with the address and no sign-in (a Showcase-only Installation
 * has none; where there is one, a person who later proves the address takes the profile over, as for any profile without a sign-in). */
export async function personByAddress(address: unknown, make: boolean): Promise<string> {
  const email = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (!isAddress(email)) throw new Refused("That is not an email address.");
  const { data } = await db().from("profiles").select("id").eq("email", email).is("made_up_in", null).is("contact_workspace", null).limit(1);
  if (data?.[0]) return data[0].id as string;
  if (!make) throw new Refused("No person has that address here.");
  const id = randomUUID();
  const { error } = await db().from("profiles").insert({ id, name: email.split("@")[0].slice(0, 60), role: "", color: "#6B7280", email });
  if (error) throw new Error("The person could not be made.");
  return id;
}

/** Makes a Partner and, if an address is given, its first Showcase Admin (the person made when new). */
export async function operatorMakePartner(op: ShowcaseOperator, input: { slug: string; name: string; maxShowcases?: number; adminAddress?: string }): Promise<ShowcasePartner> {
  await ready(op);
  if (!(await partnersAreHosted())) throw new Refused("This Installation has one implicit Partner (ZIFFR_SHOWCASE_PARTNERS is off).");
  const adminPersonId = input.adminAddress === undefined ? undefined : await personByAddress(input.adminAddress, true);
  const partner = await insertPartner({ slug: input.slug, name: input.name, maxShowcases: input.maxShowcases, adminPersonId }, null);
  await recordServiceEvent("Showcase operator", "showcase.partner_made", partner.slug);
  return partner;
}

/** Every Partner with its Showcase count. */
export async function operatorListPartners(op: ShowcaseOperator): Promise<(ShowcasePartner & { showcases: number })[]> {
  await ready(op);
  return allPartners();
}

/** Suspends or restores a Partner by its slug. */
export async function operatorSuspendPartner(op: ShowcaseOperator, slug: string, suspended: boolean): Promise<void> {
  await ready(op);
  const p = await partnerBySlug(slug);
  await setPartnerSuspended(p.id, suspended);
  await recordServiceEvent("Showcase operator", suspended ? "showcase.partner_suspended" : "showcase.partner_restored", p.slug);
}

/** Makes a key for a person of a Partner (one key per person, decision 7): as that person, so their role in the Partner is checked
 * as for their own call; on an Installation of one implicit Partner the person must be an Installation Admin. Returns the secret once. */
export async function operatorMakeKey(
  op: ShowcaseOperator,
  input: { partner?: string; personAddress: string; name: string; scopes?: string[]; expiresInDays?: number; showcase?: string | null },
): Promise<{ id: string; prefix: string; secret: string; expiresAt: string }> {
  await ready(op);
  const personId = await personByAddress(input.personAddress, false);
  const partnerId = (await partnersAreHosted()) ? (await partnerBySlug(input.partner)).id : null;
  const key = await makeShowcaseKey({ personId, partnerId }, { name: input.name, scopes: input.scopes, expiresInDays: input.expiresInDays, showcase: input.showcase });
  await recordServiceEvent("Showcase operator", "showcase.operator_key_made", `${input.partner ?? "own"}/${key.prefix}`);
  return key;
}

/** A Partner's keys, never a secret. */
export async function operatorListKeys(op: ShowcaseOperator, partner: string): Promise<ShowcaseKeyInfo[]> {
  await ready(op);
  return keysOf((await partnerBySlug(partner)).id, null);
}

/** Revokes a key by its prefix (the twelve characters after `zsk_`). */
export async function operatorRevokeKey(op: ShowcaseOperator, prefix: string): Promise<void> {
  await ready(op);
  if (typeof prefix !== "string" || !PREFIX.test(prefix)) throw new Refused("No such key.");
  const { data } = await db().from("showcase_keys").select("id, showcase_partners(slug)").eq("prefix", prefix).maybeSingle();
  if (!data) throw new Refused("No such key.");
  await endKey(null, data.id as string, `${(data.showcase_partners as unknown as { slug: string } | null)?.slug ?? "?"}/${prefix}`);
}

/** Switches a Partner's recording of proposed against built key numbers on or off, by its slug. Only once its terms say so. */
export async function operatorSetKpiRecording(op: ShowcaseOperator, slug: string, on: boolean): Promise<void> {
  await ready(op);
  const p = await partnerBySlug(slug);
  await setKpiRecording(p.id, on);
  await recordServiceEvent("Showcase operator", on ? "showcase.partner_recording_on" : "showcase.partner_recording_off", p.slug);
}
