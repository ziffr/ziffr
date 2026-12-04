// Feature Access (spec 0081, ticket #1708; GLOSSARY: Feature Access, Size, Ziffr Cloud): the one gate that says whether
// an account may use a feature that is not in every Size, and how much of it. The keys are defined here, in a registry;
// Ziffr Cloud pushes a value for each Size and, with a reason and an end date, for one account (the override replaces
// the Size's value). The check is made for the account of the Workspace's Billing Owner, so every Workspace of that account
// shares it. An Installation without Ziffr Cloud has every feature on. A key that is read but not defined is an error.
// Lapse: when access is missing or has ended, what exists keeps working; callers refuse only what adds reach or updates.
import { Forbidden, type Actor } from "./actor";
import { recordServiceEvent, assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { cloudEnabled, CloudConflict, CloudNotFound, type CloudCaller } from "./cloud-api";
import { db } from "./db";
import { billingOwnerOf } from "./billing-owner";
import type { OrganisationSummary } from "./organisations";
import { DEMO_WORKSPACE_ID } from "./team";

/** How a key is read: on or off, or a number (such as the Recipients an Owner may tell). */
export type FeatureKind = "flag" | "number";

/** One key of the registry: what it is called, its kind, how an override and a Size combine, and what it guards. */
export type FeatureDefinition = { kind: FeatureKind; combine: "override_replaces_size"; description: string };

/** The registry. A key that is not here cannot be read, set or pushed. Prices and Sizes are data, never code. */
export const FEATURES = {
  release_lists: { kind: "flag", combine: "override_replaces_size", description: "Release Lists: publish a number to named Recipients, who confirm a change." },
  release_list_recipients: { kind: "number", combine: "override_replaces_size", description: "The distinct Recipients an Owner may tell across all their lists; pending invitations count." },
} as const satisfies Record<string, FeatureDefinition>;

/** A key the registry defines. */
export type FeatureKey = keyof typeof FEATURES;

/** The biggest number a number key may hold. */
export const FEATURE_NUMBER_MAX = 1_000_000_000;

/** Thrown when a key is read or set that the registry does not define: a mistake in the code, found by a check. */
export class UnknownFeatureKey extends Error {
  constructor(key: string) {
    super(`The feature "${key.slice(0, 60)}" is not defined in the registry.`);
    this.name = "UnknownFeatureKey";
  }
}

/** Thrown when an account may not use a feature (it is off, or its number is 0). */
export class FeatureUnavailable extends Forbidden {
  constructor(public key: FeatureKey) {
    super("This is not part of your plan.");
    this.name = "FeatureUnavailable";
  }
}

/** Thrown when Ziffr Cloud pushes something that is not valid (a key twice, a blank reason, a value that does not fit):
 * the route answers 400. */
export class InvalidFeatureInput extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidFeatureInput";
  }
}

/** The definition of a key, or UnknownFeatureKey. */
export function featureDefinition(key: string): FeatureDefinition {
  if (!Object.prototype.hasOwnProperty.call(FEATURES, key)) throw new UnknownFeatureKey(key);
  return FEATURES[key as FeatureKey];
}

/** Whether `value` fits the key: a boolean for a flag, a whole number from 0 up for a number. */
export function featureValueFits(key: string, value: unknown): value is boolean | number {
  const def = featureDefinition(key);
  return def.kind === "flag" ? typeof value === "boolean" : typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= FEATURE_NUMBER_MAX;
}

/** Where a key's value comes from: the Installation (no Ziffr Cloud, everything on), an account's override, its Size, or
 * nothing (off). */
export type FeatureSource = "installation" | "override" | "size" | "none";

/** An account's access to one key. `value` is true or false for a flag; for a number its limit, null meaning no limit.
 * `lapsed` is set when an override that once gave access has ended and nothing else does. */
export type FeatureAccess = { key: FeatureKey; kind: FeatureKind; value: boolean | number | null; source: FeatureSource; endsAt: string | null; lapsed: boolean };

/** What the pure rule reads: the Size's value, the account's override (kept after it ended, so a lapse is told). */
export type FeatureInputs = { size: boolean | number | null; override: { value: boolean | number; endsAt: string | null } | null };

/** The rule: a live override replaces the Size's value; else the Size's; else off (false, or 0). */
export function resolveFeature(key: string, inputs: FeatureInputs, now = new Date()): FeatureAccess {
  const def = featureDefinition(key);
  const off = def.kind === "flag" ? false : 0;
  const k = key as FeatureKey;
  const o = inputs.override;
  const live = o !== null && (o.endsAt === null || new Date(o.endsAt).getTime() > now.getTime());
  if (live) return { key: k, kind: def.kind, value: o.value, source: "override", endsAt: o.endsAt, lapsed: false };
  const sized = inputs.size !== null;
  const value = sized ? inputs.size : off;
  const had = o !== null && o.value !== off;
  return { key: k, kind: def.kind, value, source: sized ? "size" : "none", endsAt: null, lapsed: had && value === off };
}

/** Who pays: for an account (a person id), the account itself, as before (the Billing Owner stays, spec 0086 decision 7). For a
 * Workspace (`{ workspaceId }`; an Actor will do), its Organisation (spec 0086 step 2), which holds the plan and so its Feature
 * Access. Id and name only: the Organisation has no Workspace content to give. */
export async function payerOf(accountId: string): Promise<string>;
export async function payerOf(workspace: { workspaceId: string }): Promise<OrganisationSummary>;
export async function payerOf(who: string | { workspaceId: string }): Promise<string | OrganisationSummary> {
  if (typeof who === "string") return who;
  const { data, error } = await db().from("workspaces").select("organisations(id, name)").eq("id", who.workspaceId).maybeSingle();
  const o = (data?.organisations ?? null) as unknown as { id: string; name: string } | null;
  if (error || !o) throw new Error("The Organisation could not be read.");
  return { id: o.id, name: o.name };
}

/** The account that pays for a Workspace: its recorded Billing Owner while they are still an Owner, else null (spec 0081,
 * ticket #1886). Never the earliest Owner: becoming an Owner does not make a person's Size pay. */
// The Cloud Size handover (cloud-api.ts) is limited to the Billing Owner, so the account that pays is the one that changes the Size.
const accountOf = billingOwnerOf;

type Raw = boolean | number;
const asRaw = (v: unknown): Raw | null => (typeof v === "boolean" || typeof v === "number" ? v : null);

/** One account's access to a key, as Ziffr Cloud pushed it. Without Ziffr Cloud every feature is on. */
export async function accountFeatureAccess(accountId: string, key: string, now = new Date()): Promise<FeatureAccess> {
  const def = featureDefinition(key);
  if (!cloudEnabled()) return { key: key as FeatureKey, kind: def.kind, value: def.kind === "flag" ? true : null, source: "installation", endsAt: null, lapsed: false };
  const payer = await payerOf(accountId);
  const [acct, over] = await Promise.all([
    db().from("feature_access_accounts").select("size").eq("person_id", payer).maybeSingle(),
    db().from("feature_access_overrides").select("value, ends_at").eq("person_id", payer).eq("key", key).maybeSingle(),
  ]);
  if (acct.error || over.error) throw new Error("Feature access could not be read.");
  return resolveFromRows(key, (acct.data?.size as string | null | undefined) ?? null, over.data, now);
}

/** Resolves a key from a Size name and the override row Ziffr Cloud pushed (for an account or an Organisation alike). */
async function resolveFromRows(key: string, size: string | null, over: { value: unknown; ends_at: unknown } | null, now: Date): Promise<FeatureAccess> {
  let sized: Raw | null = null;
  if (size) {
    const r = await db().from("feature_access_sizes").select("value").eq("size", size).eq("key", key).maybeSingle();
    if (r.error) throw new Error("Feature access could not be read.");
    sized = asRaw(r.data?.value);
  }
  const ov = over ? asRaw(over.value) : null;
  return resolveFeature(key, { size: sized, override: ov === null ? null : { value: ov, endsAt: (over?.ends_at as string | null) ?? null } }, now);
}

/** Whether an Organisation may hold a plan: not the implicit one (it holds the demo and every Workspace without an Owner, so a
 * plan would reach all of them) and not one holding the demo Workspace. */
async function organisationMayHoldPlan(organisationId: string): Promise<boolean> {
  const [o, d] = await Promise.all([
    db().from("organisations").select("implicit").eq("id", organisationId).maybeSingle(),
    db().from("workspaces").select("id").eq("organisation_id", organisationId).eq("id", DEMO_WORKSPACE_ID).maybeSingle(),
  ]);
  if (o.error || d.error) throw new Error("The Organisation could not be read.");
  return !!o.data && !o.data.implicit && !d.data;
}

/** An Organisation's access to a key as Ziffr Cloud pushed it by Organisation (spec 0086 step 2), or null while it never pushed any
 * for it. Reads no Workspace data. */
export async function organisationFeatureAccess(organisationId: string, key: string, now = new Date()): Promise<FeatureAccess | null> {
  featureDefinition(key);
  // The implicit Organisation (and any holding the demo) never holds a plan, even if a row somehow exists.
  if (!(await organisationMayHoldPlan(organisationId))) return null;
  const [org, over] = await Promise.all([
    db().from("feature_access_organisations").select("size").eq("organisation_id", organisationId).maybeSingle(),
    db().from("feature_access_organisation_overrides").select("value, ends_at").eq("organisation_id", organisationId).eq("key", key).maybeSingle(),
  ]);
  if (org.error || over.error) throw new Error("Feature access could not be read.");
  if (!org.data) return null;
  return resolveFromRows(key, (org.data.size as string | null | undefined) ?? null, over.data, now);
}

/** What the Workspace's account may use of a key. The Actor must belong to the Workspace; the answer carries no other
 * person's data. */
export async function featureAccess(actor: Actor, key: string, now = new Date()): Promise<FeatureAccess> {
  const def = featureDefinition(key);
  // Without Ziffr Cloud every feature is on, whether or not the Workspace has an Owner.
  if (!cloudEnabled()) return { key: key as FeatureKey, kind: def.kind, value: def.kind === "flag" ? true : null, source: "installation", endsAt: null, lapsed: false };
  // Every Workspace of an Organisation gets the Organisation's Feature Access once Ziffr Cloud pushed one for it (spec 0086 step 2);
  // until then the Billing Owner's account below still decides, so nothing changes before Ziffr Cloud pushes by Organisation.
  // Not for the demo or a Practice Workspace (spec 0063): they keep the Billing Owner rule, whatever plan their Organisation has.
  const ws = await db().from("workspaces").select("practice_for").eq("id", actor.workspaceId).maybeSingle();
  if (ws.error) throw new Error("Feature access could not be read.");
  if (actor.workspaceId !== DEMO_WORKSPACE_ID && ws.data?.practice_for == null) {
    const org = await organisationFeatureAccess((await payerOf(actor)).id, key, now);
    if (org) return org;
  }
  const account = await accountOf(actor.workspaceId);
  // A Workspace without a Billing Owner (none recorded, or they are no longer an Owner) has no account: nothing is on, until
  // an Owner takes over billing (billing-owner.ts).
  if (!account) return resolveFeature(key, { size: null, override: null }, now);
  return accountFeatureAccess(account, key, now);
}

/** Refuses (FeatureUnavailable) unless the key is on, or a number above 0. Call it before whatever adds reach or updates
 * something; never before reading, withdrawing, revoking, removing or erasing. */
export async function assertFeature(actor: Actor, key: string): Promise<FeatureAccess> {
  const a = await featureAccess(actor, key);
  if (a.value === false || a.value === 0) throw new FeatureUnavailable(key as FeatureKey);
  return a;
}

// ---- Ziffr Cloud pushes ----

const KEY_SIZE_MAX = 60;
const sizeName = (s: unknown): string => {
  if (typeof s !== "string" || s.trim().length < 1 || s.length > KEY_SIZE_MAX || /[\u0000-\u001f\u007f<>]/.test(s)) throw new Error("A Size is a plain name of 1 to 60 characters.");
  return s.trim();
};
const MAX_KEYS = 50;

/** What Ziffr Cloud sets for a Size: the value of each key it names. */
export type CloudFeatureSizeInput = { size: string; values: Record<string, boolean | number> };

/** Ziffr Cloud sets what a Size gives: the Size's values are replaced by exactly these. Unknown keys or values that do
 * not fit are refused, nothing saved. */
export async function setCloudFeatureSize(_caller: CloudCaller, input: CloudFeatureSizeInput): Promise<void> {
  const size = sizeName(input.size);
  const entries = Object.entries(input.values);
  if (entries.length > MAX_KEYS) throw new Error("Too many keys.");
  for (const [k, v] of entries) if (!featureValueFits(k, v)) throw new InvalidFeatureInput(`The value of ${k} does not fit.`);
  // One transaction (a function in the database): the Size is never left half replaced.
  const { error } = await db().rpc("feature_access_set_size", { p_size: size, p_values: input.values });
  if (error) throw new Error("The Size could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "feature_access.size_set", size);
}

/** What Ziffr Cloud sets for one account: its Size (or none) and its overrides, each with a reason and an end. */
export type CloudFeatureAccountInput = { account: string; size: string | null; overrides: { key: string; value: boolean | number; reason: string; endsAt: string | null }[] };

/** Ziffr Cloud sets one account's Size and overrides; both are replaced. An account that does not exist is
 * CloudNotFound. Unknown keys or values that do not fit are refused, nothing saved. */
export async function setCloudFeatureAccount(_caller: CloudCaller, input: CloudFeatureAccountInput): Promise<void> {
  const size = input.size === null ? null : sizeName(input.size);
  if (input.overrides.length > MAX_KEYS) throw new Error("Too many overrides.");
  const seen = new Set<string>();
  for (const o of input.overrides) {
    if (!featureValueFits(o.key, o.value)) throw new InvalidFeatureInput(`The value of ${o.key} does not fit.`);
    if (seen.has(o.key)) throw new InvalidFeatureInput(`${o.key} is named twice.`);
    seen.add(o.key);
    if (!o.reason.trim() || o.reason.length > 200 || /[\u0000-\u001f\u007f<>]/.test(o.reason)) throw new InvalidFeatureInput("A reason is plain text of 1 to 200 characters.");
    if (o.endsAt !== null && Number.isNaN(Date.parse(o.endsAt))) throw new InvalidFeatureInput("endsAt is a time or null.");
  }
  const person = await db().from("profiles").select("id").eq("id", input.account).maybeSingle();
  if (person.error) throw new Error("The account could not be read.");
  if (!person.data) throw new CloudNotFound();
  // One transaction (a function in the database): the account is never left half replaced.
  const { error } = await db().rpc("feature_access_set_account", {
    p_person: input.account, p_size: size,
    p_overrides: input.overrides.map((o) => ({ key: o.key, value: o.value, reason: o.reason.trim(), endsAt: o.endsAt })),
  });
  if (error) throw new Error("The account could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "feature_access.account_set", input.account);
}

/** What Ziffr Cloud sets for one Organisation: its Size (or none) and its overrides, each with a reason and an end. */
export type CloudFeatureOrganisationInput = { size: string | null; overrides: CloudFeatureAccountInput["overrides"] };

/** What Ziffr Cloud set for one Organisation, as it reads it back: `set` is false while it never set any. */
export type CloudFeatureOrganisation = { organisation: string; set: boolean; size: string | null; overrides: CloudFeatureAccountInput["overrides"] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The Organisation id as this Installation holds it, or CloudNotFound: a caller-supplied id is never trusted without this. */
async function knownOrganisation(id: string): Promise<string> {
  const clean = String(id ?? "").toLowerCase();
  if (!UUID.test(clean)) throw new CloudNotFound("No such Organisation.");
  if (!(await organisationMayHoldPlan(clean))) throw new CloudNotFound("No such Organisation.");
  const { data, error } = await db().from("organisations").select("id").eq("id", clean).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!data) throw new CloudNotFound("No such Organisation.");
  return clean;
}

/** Ziffr Cloud sets one Organisation's Size and overrides; both are replaced. An Organisation this Installation does not hold is
 * CloudNotFound. Unknown keys or values that do not fit are refused, nothing saved. */
export async function setCloudFeatureOrganisation(caller: CloudCaller, organisationId: string, input: CloudFeatureOrganisationInput): Promise<CloudFeatureOrganisation> {
  const size = input.size === null ? null : sizeName(input.size);
  if (input.overrides.length > MAX_KEYS) throw new InvalidFeatureInput("Too many overrides.");
  const seen = new Set<string>();
  for (const o of input.overrides) {
    if (!featureValueFits(o.key, o.value)) throw new InvalidFeatureInput(`The value of ${o.key} does not fit.`);
    if (seen.has(o.key)) throw new InvalidFeatureInput(`${o.key} is named twice.`);
    seen.add(o.key);
    if (!o.reason.trim() || o.reason.length > 200 || /[\u0000-\u001f\u007f<>]/.test(o.reason)) throw new InvalidFeatureInput("A reason is plain text of 1 to 200 characters.");
    if (o.endsAt !== null && Number.isNaN(Date.parse(o.endsAt))) throw new InvalidFeatureInput("endsAt is a time or null.");
  }
  // An implicit Organisation is refused with a conflict (409) before anything else; knownOrganisation then hides it as not found elsewhere.
  const wanted = String(organisationId ?? "").toLowerCase();
  if (UUID.test(wanted)) {
    const imp = await db().from("organisations").select("implicit").eq("id", wanted).eq("implicit", true).maybeSingle();
    if (imp.error) throw new Error("The Organisation could not be read.");
    if (imp.data) throw new CloudConflict("This Organisation cannot hold a plan.");
  }
  const id = await knownOrganisation(organisationId);
  const { error } = await db().rpc("feature_access_set_organisation", {
    p_organisation: id, p_size: size,
    p_overrides: input.overrides.map((o) => ({ key: o.key, value: o.value, reason: o.reason.trim(), endsAt: o.endsAt })),
  });
  if (error) throw new Error("The Organisation could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "feature_access.organisation_set", id);
  return getCloudFeatureOrganisation(caller, id);
}

/** What Ziffr Cloud set for one Organisation; CloudNotFound for one this Installation does not hold. */
export async function getCloudFeatureOrganisation(_caller: CloudCaller, organisationId: string): Promise<CloudFeatureOrganisation> {
  const id = await knownOrganisation(organisationId);
  const [org, overs] = await Promise.all([
    db().from("feature_access_organisations").select("size").eq("organisation_id", id).maybeSingle(),
    db().from("feature_access_organisation_overrides").select("key, value, reason, ends_at").eq("organisation_id", id).order("key"),
  ]);
  if (org.error || overs.error) throw new Error("Feature access could not be read.");
  return { organisation: id, set: !!org.data, size: (org.data?.size as string | null | undefined) ?? null, overrides: (overs.data ?? []).map((o) => ({ key: o.key as string, value: o.value as Raw, reason: o.reason as string, endsAt: (o.ends_at as string | null) ?? null })) };
}

/** One page of what Ziffr Cloud set by Organisation, for reconciling: every Size's values and, by Organisation id, its Size and overrides. */
export type CloudFeatureOrganisationsPage = {
  sizes: Record<string, Record<string, boolean | number>>;
  items: { organisation: string; size: string | null; overrides: CloudFeatureAccountInput["overrides"] }[];
  next: string | null;
};

/** Reads what Ziffr Cloud set by Organisation, a page at a time by id. */
export async function cloudFeatureAccessByOrganisation(_caller: CloudCaller, page: { after?: string | null; limit: number }): Promise<CloudFeatureOrganisationsPage> {
  const size = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  let q = db().from("feature_access_organisations").select("organisation_id, size").order("organisation_id").limit(size + 1);
  if (page.after) {
    if (!UUID.test(page.after.toLowerCase())) throw new InvalidFeatureInput("after is an Organisation id.");
    q = q.gt("organisation_id", page.after.toLowerCase());
  }
  const [orgs, sizes] = await Promise.all([q, db().from("feature_access_sizes").select("size, key, value")]);
  if (orgs.error || sizes.error) throw new Error("Feature access could not be read.");
  const rows = orgs.data ?? [];
  const ids = rows.slice(0, size).map((r) => r.organisation_id as string);
  const overs = ids.length ? await db().from("feature_access_organisation_overrides").select("organisation_id, key, value, reason, ends_at").in("organisation_id", ids).order("key") : { data: [], error: null };
  if (overs.error) throw new Error("Feature access could not be read.");
  const bySize: CloudFeatureOrganisationsPage["sizes"] = {};
  for (const r of sizes.data ?? []) (bySize[r.size as string] ??= {})[r.key as string] = r.value as Raw;
  return {
    sizes: bySize,
    items: ids.map((id, i) => ({
      organisation: id, size: (rows[i].size as string | null) ?? null,
      overrides: (overs.data ?? []).filter((o) => o.organisation_id === id).map((o) => ({ key: o.key as string, value: o.value as Raw, reason: o.reason as string, endsAt: (o.ends_at as string | null) ?? null })),
    })),
    next: rows.length > size ? ids[size - 1] : null,
  };
}

/** One page of what Ziffr Cloud set, for reconciling: every Size's values and, by account, its Size and overrides. */
export type CloudFeatureAccessPage = {
  sizes: Record<string, Record<string, boolean | number>>;
  items: { account: string; size: string | null; overrides: { key: string; value: boolean | number; reason: string; endsAt: string | null }[] }[];
  next: string | null;
};

/** Reads what Ziffr Cloud set, a page of accounts at a time by id. */
export async function cloudFeatureAccess(_caller: CloudCaller, page: { after?: string | null; limit: number }): Promise<CloudFeatureAccessPage> {
  const size = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  let q = db().from("feature_access_accounts").select("person_id, size").order("person_id").limit(size + 1);
  if (page.after) q = q.gt("person_id", page.after.slice(0, 200));
  const [accts, sizes] = await Promise.all([q, db().from("feature_access_sizes").select("size, key, value")]);
  if (accts.error || sizes.error) throw new Error("Feature access could not be read.");
  const rows = accts.data ?? [];
  const ids = rows.slice(0, size).map((r) => r.person_id as string);
  const overs = ids.length ? await db().from("feature_access_overrides").select("person_id, key, value, reason, ends_at").in("person_id", ids).order("key") : { data: [], error: null };
  if (overs.error) throw new Error("Feature access could not be read.");
  const bySize: CloudFeatureAccessPage["sizes"] = {};
  for (const r of sizes.data ?? []) (bySize[r.size as string] ??= {})[r.key as string] = r.value as Raw;
  return {
    sizes: bySize,
    items: rows.slice(0, size).map((r) => ({
      account: r.person_id as string, size: (r.size as string | null) ?? null,
      overrides: (overs.data ?? []).filter((o) => o.person_id === r.person_id).map((o) => ({ key: o.key as string, value: o.value as Raw, reason: o.reason as string, endsAt: (o.ends_at as string | null) ?? null })),
    })),
    next: rows.length > size ? ids[size - 1] : null,
  };
}

// ---- The Admin screen ----

/** What the Installation Admin screen shows of one key: where it comes from here, the Size values, and the live and ended
 * overrides (with the account's name, which an Installation Admin sees on the Users page too). */
export type FeatureAccessRow = {
  key: FeatureKey; kind: FeatureKind; description: string; source: "installation" | "cloud";
  sizes: { size: string; value: boolean | number }[];
  overrides: { person: string; value: boolean | number; reason: string; endsAt: string | null; ended: boolean }[];
};

/** The registry with each key's source on this Installation: every feature on without Ziffr Cloud, else what Ziffr Cloud
 * pushed. Installation Admins only. */
export async function featureAccessOverview(actor: InstallationActor, now = new Date()): Promise<FeatureAccessRow[]> {
  await assertInstallationAdmin(actor);
  const cloud = cloudEnabled();
  const [sizes, overs] = cloud
    ? await Promise.all([db().from("feature_access_sizes").select("size, key, value").order("size"), db().from("feature_access_overrides").select("person_id, key, value, reason, ends_at").order("key")])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (sizes.error || overs.error) throw new Error("Feature access could not be read.");
  const ids = [...new Set((overs.data ?? []).map((o) => o.person_id as string))];
  const names = ids.length ? await db().from("profiles").select("id, name").in("id", ids) : { data: [], error: null };
  if (names.error) throw new Error("Feature access could not be read.");
  const nameOf = new Map((names.data ?? []).map((p) => [p.id as string, p.name as string]));
  return (Object.keys(FEATURES) as FeatureKey[]).map((key) => ({
    key, kind: FEATURES[key].kind, description: FEATURES[key].description, source: cloud ? "cloud" : "installation",
    sizes: (sizes.data ?? []).filter((s) => s.key === key).map((s) => ({ size: s.size as string, value: s.value as Raw })),
    overrides: (overs.data ?? []).filter((o) => o.key === key).map((o) => ({
      person: nameOf.get(o.person_id as string) ?? "Unknown", value: o.value as Raw, reason: o.reason as string, endsAt: (o.ends_at as string | null) ?? null,
      ended: o.ends_at !== null && new Date(o.ends_at as string).getTime() <= now.getTime(),
    })),
  }));
}
