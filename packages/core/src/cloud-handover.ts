// The handover token version 2 and the Billing Owner route for Ziffr Cloud (GLOSSARY: Ziffr Cloud, Organisation, Organisation Admin, Billing
// Owner, Plan; spec 0114a, ticket #3033). Version 2 names the Organisation as the buyer, for an Organisation Admin (who may change the Plan and
// open billing) or a Billing Owner who is not an Admin (who may only open invoices and the payment method). It is signed with the handover key
// (never the API key) and lives five minutes. Dormant until the Installation switch ZIFFR_BILLING_AT_ORGANISATION is on: `organisationHandover` refuses
// every purpose while it is off (read fresh, so a switch turned off a moment ago stops tokens at once), and `handover()` in cloud-api.ts keeps issuing version 1. `verifyHandoverToken` is what Ziffr Cloud's reader must do, written once here so the
// contract is tested on this side too; it accepts versions 1 and 2 and refuses any other in words. Visibility: a token carries only who (id and
// proven address), which Organisation, why, when it ends and a nonce; the billing answer carries one address, never a member list.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Forbidden } from "./actor";
import { billingAtOrganisationOnFresh } from "./billing-at-organisation";
import { CloudNotFound, derived, HANDOVER_SECONDS, siteOrigin, cloudUrl, type CloudCaller } from "./cloud-api";
import { db } from "./db";
import { knownOrganisation } from "./feature-access";
import { assertNotMadeUp } from "./made-up-person";
import { effectiveBillingOwnerOf } from "./organisation-billing";
import { organisationActor } from "./organisations";
import { personBlocked } from "./user-block";

/** What the person is handed over for: change the Plan, open billing and invoices, or the step that cancels the Plan. */
export type OrganisationHandoverPurpose = "size" | "billing" | "cancel";

/** The role the token states: an Organisation Admin, or a Billing Owner who is not an Admin (invoices and payment method only). */
export type OrganisationHandoverRole = "admin" | "billing_owner";

/** The person and address the handover and the billing answer name. */
export type BillingContact = { person: string; email: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFUSED = "You cannot change the plan or open billing for this Organisation.";

/** The token of a handover version 2, as signed. `from` is the Workspace the person clicked in, only so Ziffr Cloud can say "booked from"; never a key. */
export type HandoverPayloadV2 = {
  v: 2; purpose: OrganisationHandoverPurpose; organisation: { id: string; name: string }; from?: { id: string; name: string };
  person: { id: string; email: string }; role: OrganisationHandoverRole; nonce: string; aud: string; iat: number; exp: number;
};

const sign = (key: Buffer, body: string) => createHmac("sha256", key).update(body).digest("base64url");

/** Whether the person holds a role in the Organisation and is not blocked there: the database's one test, never a role the caller carries. */
export async function holdsRole(organisationId: string, personId: string): Promise<boolean> {
  const { data, error } = await db().rpc("organisation_person_holds_role", { p_org: organisationId, p_person: personId });
  if (error) throw new Error("The Organisation could not be read.");
  return data === true;
}

/** Whether the person is an Organisation Admin who holds a role in it and is not blocked there: the Admin the handover and the Plan page mean. */
export async function isAdminHoldingRole(personId: string, organisationId: string): Promise<boolean> {
  try { await organisationActor({ personId }, organisationId); } catch (e) { if (e instanceof Forbidden) return false; throw e; }
  return holdsRole(organisationId, personId);
}

/** The signed handover for an Organisation Admin or the Billing Owner of a hosted Organisation: the Ziffr Cloud page and the token (version 2).
 * Plan changes and cancelling are for an Organisation Admin only; invoices and the payment method (`billing`) for an Admin or the effective
 * Billing Owner, who then gets role `billing_owner` unless they are also an Admin. Never for a key or a made-up person, nor for the implicit
 * Organisation, one holding the demo or one that does not exist (one refusal for all). The address is only one a way of signing in proved.
 * `fromWorkspaceId` is named in the token only when the person has a role in that Workspace of this Organisation. Nothing is logged but the
 * token's absence: no token, address or nonce is written anywhere. */
export async function organisationHandover(
  person: { personId: string; key?: unknown }, organisationId: string, purpose: OrganisationHandoverPurpose, opts: { fromWorkspaceId?: string } = {}, env: Record<string, string | undefined> = process.env,
): Promise<{ url: string; token: string }> {
  const url = cloudUrl(env);
  const key = derived(env, "ziffr/cloud-handover/v1");
  if (!url || !key) throw new Forbidden();
  if (person.key) throw new Forbidden("Only a signed-in person changes the plan.");
  await assertNotMadeUp({ personId: person.personId }, "do that in a Showcase");
  // With the Installation switch off an Organisation behaves as today (spec 0114a): no version 2 token for any purpose or role.
  if (!(await billingAtOrganisationOnFresh())) throw new Forbidden(REFUSED);
  // An account an Installation Admin blocked changes no plan and opens no billing (the Organisation Block is checked with the role below).
  if (await personBlocked(person.personId)) throw new Forbidden(REFUSED);
  if (purpose !== "size" && purpose !== "billing" && purpose !== "cancel") throw new Forbidden();
  let id: string;
  try { id = await knownOrganisation(organisationId); } catch (e) { if (e instanceof CloudNotFound) throw new Forbidden(REFUSED); throw e; }
  const admin = await isAdminHoldingRole(person.personId, id);
  if (!admin) {
    // A Billing Owner who is not an Admin opens invoices and the payment method, nothing else. Anyone else, for any purpose, gets the same
    // refusal as for an unknown Organisation, so the words never tell whether an id exists.
    if ((await effectiveBillingOwnerOf(id)) !== person.personId || !(await holdsRole(id, person.personId))) throw new Forbidden(REFUSED);
    if (purpose !== "billing") throw new Forbidden("Only an Organisation Admin changes or cancels the plan.");
  }
  const [{ data: p, error: pe }, { data: o, error: oe }] = await Promise.all([
    db().from("profiles").select("id, email, auth_user_id").eq("id", person.personId).maybeSingle(),
    db().from("organisations").select("name").eq("id", id).maybeSingle(),
  ]);
  if (pe || oe || !o) throw new Error("The handover could not be prepared.");
  if (!p?.auth_user_id || !p.email) throw new Forbidden("Sign in with your email address to change the plan.");
  const aud = siteOrigin(env);
  if (!aud) throw new Forbidden("This Installation has no address set (ZIFFR_SITE_URL).");
  let from: HandoverPayloadV2["from"];
  if (opts.fromWorkspaceId !== undefined) {
    if (typeof opts.fromWorkspaceId === "string" && UUID.test(opts.fromWorkspaceId)) {
      const { data: m } = await db().from("memberships").select("workspaces!inner(id, name, organisation_id)").eq("user_id", person.personId).eq("workspace_id", opts.fromWorkspaceId).in("role", ["owner", "admin", "member"]).maybeSingle();
      const w = (m as unknown as { workspaces: { id: string; name: string; organisation_id: string } | null } | null)?.workspaces;
      if (w && w.organisation_id === id) from = { id: w.id, name: String(w.name).slice(0, 80) };
    }
  }
  const now = Math.floor(Date.now() / 1000);
  const payload: HandoverPayloadV2 = {
    v: 2, purpose, organisation: { id, name: String(o.name ?? "").trim().slice(0, 80) || "Organisation" }, ...(from ? { from } : {}),
    person: { id: p.id as string, email: String(p.email).toLowerCase() }, role: admin ? "admin" : "billing_owner",
    nonce: randomBytes(16).toString("base64url"), aud, iat: now, exp: now + HANDOVER_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return { url: `${url}/pricing`, token: `${body}.${sign(key, body)}` };
}

/** What a reader of a token takes from it: version 1 as before, or version 2. */
export type VerifiedHandover =
  | { v: 1; purpose: OrganisationHandoverPurpose; workspace: { id: string; name: string }; organisation?: { id: string; name?: string }; person: { id: string; email: string }; role: "owner"; nonce: string; aud: string; iat: number; exp: number }
  | HandoverPayloadV2;

/** The answer of the reader: the payload, or why not, in words. */
export type HandoverCheck = { ok: true; payload: VerifiedHandover } | { ok: false; reason: string };

const PURPOSES = new Set(["size", "billing", "cancel"]);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const str = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
const pair = (x: unknown, nameRequired: boolean): x is { id: string; name?: string } => isObj(x) && str(x.id, 64) && (x.name === undefined ? !nameRequired : str(x.name, 120));
const canonical = (s: string) => /^[A-Za-z0-9_-]+$/.test(s) && Buffer.from(s, "base64url").toString("base64url") === s;

/** What Ziffr Cloud's reader does with a token, for the tests of this contract. Checks, in this order and without saying which part of a
 * bad token failed beyond what is safe: the form, the mac (constant time, over the exact text signed), the version, the shape, the
 * purpose and role rules, the lifetime (at most five minutes, not ended, not from the future by more than a minute), the audience
 * (`aud` must be this Installation) and last the nonce, taken once through `takeNonce` (true the first time). Version 1 and 2 are accepted;
 * any other version is refused in words, after the mac, so an unsigned claim of a version teaches nothing. */
export async function verifyHandoverToken(
  token: unknown, opts: { key: Buffer; aud: string; now?: number; takeNonce: (nonce: string) => Promise<boolean> },
): Promise<HandoverCheck> {
  const bad = (reason: string): HandoverCheck => ({ ok: false, reason });
  if (typeof token !== "string" || token.length > 4096) return bad("This handover is not valid.");
  const parts = token.split(".");
  if (parts.length !== 2 || !canonical(parts[0]) || !canonical(parts[1])) return bad("This handover is not valid.");
  const [body, mac] = parts;
  const want = createHmac("sha256", opts.key).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return bad("This handover is not valid.");
  let raw: unknown;
  try { raw = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return bad("This handover is not valid."); }
  if (!isObj(raw)) return bad("This handover is not valid.");
  if (raw.v !== 1 && raw.v !== 2) return bad("This handover comes from a version this service does not know. Open the plan page again from Ziffr.");
  if (!PURPOSES.has(raw.purpose as string)) return bad("This handover has no known purpose.");
  if (!isObj(raw.person) || !str(raw.person.id, 64) || !str(raw.person.email, 320)) return bad("This handover names no person.");
  if (!str(raw.nonce, 64) || !str(raw.aud, 200)) return bad("This handover is not valid.");
  if (!Number.isInteger(raw.iat) || !Number.isInteger(raw.exp)) return bad("This handover is not valid.");
  const iat = raw.iat as number, exp = raw.exp as number;
  if (exp - iat > HANDOVER_SECONDS || exp <= iat) return bad("This handover lasts longer than it may.");
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (exp <= now) return bad("This handover has run out. Open the plan page again from Ziffr.");
  if (iat > now + 60) return bad("This handover is not valid.");
  if (raw.aud !== opts.aud) return bad("This handover was made for another Installation.");
  if (raw.v === 1) {
    if (raw.role !== "owner" || !pair(raw.workspace, true)) return bad("This handover is not valid.");
    if (raw.organisation !== undefined && !pair(raw.organisation, false)) return bad("This handover is not valid.");
  } else {
    if (raw.role !== "admin" && raw.role !== "billing_owner") return bad("This handover names no known role.");
    // A Billing Owner who is not an Admin opens invoices only; the app checks first, this is the second lock.
    if (raw.role === "billing_owner" && raw.purpose !== "billing") return bad("A Billing Owner who is not an Organisation Admin opens invoices and the payment method only.");
    if (!pair(raw.organisation, true)) return bad("This handover names no Organisation.");
    if (raw.from !== undefined && !pair(raw.from, true)) return bad("This handover is not valid.");
  }
  if (!(await opts.takeNonce(raw.nonce as string))) return bad("This handover was used before. Open the plan page again from Ziffr.");
  return { ok: true, payload: raw as unknown as VerifiedHandover };
}

/** What Ziffr Cloud learns of billing for one Organisation: who the Billing Owner is and who holds it in effect. */
export type CloudOrganisationBilling = { organisation: string; billingOwner: BillingContact | null; effective: BillingContact | null };

async function contacts(personIds: string[]): Promise<Map<string, BillingContact>> {
  const ids = [...new Set(personIds)];
  const out = new Map<string, BillingContact>();
  if (!ids.length) return out;
  const { data, error } = await db().from("profiles").select("id, email").in("id", ids);
  if (error) throw new Error("Billing could not be read.");
  for (const r of data ?? []) if (r.email) out.set(r.id as string, { person: r.id as string, email: String(r.email).toLowerCase() });
  return out;
}

/** The Billing Owner of each Organisation: the effective holder (the person Cloud mails), one address each; null for the implicit Organisation,
 * one without an Admin, or a holder without an address. Used for the reconcile list; nothing about other people. */
export async function cloudBillingOwners(organisationIds: string[]): Promise<Map<string, BillingContact | null>> {
  const holders = await Promise.all(organisationIds.map((o) => effectiveBillingOwnerOf(o)));
  const by = await contacts(holders.filter((h): h is string => !!h));
  return new Map(organisationIds.map((o, i) => [o, (holders[i] && by.get(holders[i]!)) || null]));
}

/** GET /api/cloud/v2/organisations/{id}/billing: `billingOwner` is the person named by consent or as first buyer who still holds a role (null while
 * the default holds), `effective` the one Cloud mails. Each is one id and one address. CloudNotFound, with one answer, for an id that is not
 * a UUID, an Organisation this Installation does not hold, the implicit one and one holding the demo. */
export async function cloudOrganisationBilling(caller: CloudCaller, organisationId: string): Promise<CloudOrganisationBilling> {
  if (caller?.cloud !== true) throw new Forbidden();
  const id = await knownOrganisation(organisationId);
  const [effective, stored] = await Promise.all([
    effectiveBillingOwnerOf(id),
    db().rpc("organisation_billing_stored_holder", { p_org: id }),
  ]);
  if (stored.error) throw new Error("Billing could not be read.");
  const named = (stored.data as string | null) ?? null;
  const by = await contacts([effective, named].filter((x): x is string => !!x));
  return { organisation: id, billingOwner: (named && by.get(named)) || null, effective: (effective && by.get(effective)) || null };
}
