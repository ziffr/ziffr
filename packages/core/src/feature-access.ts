// Feature Access (spec 0081, ticket #1708; GLOSSARY: Feature Access, plan, Ziffr Cloud): the one gate that says whether
// an account may use a feature that is not in every plan, and how much of it. The keys are defined here, in a registry;
// Ziffr Cloud pushes a value for each plan and, with a reason and an end date, for one account (the override replaces
// the plan's value). The check is made for the account of the Workspace's Billing Owner, so every Workspace of that account
// shares it. An Installation without Ziffr Cloud has every feature on while LICENSING_ENFORCED is false (spec 0087; licensing.ts).
// A key that is read but not defined is an error. Each key has a tier and a free default; the order in which sources name a key
// is override, size, license, grandfather, default (spec 0087 D1).
// Lapse: when access is missing or has ended, what exists keeps working; callers refuse only what adds reach or updates.
import { Forbidden, type Actor } from "./actor";
import { recordServiceEvent, assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { cloudEnabled, CloudConflict, CloudNotFound, type CloudCaller } from "./cloud-api";
import { db } from "./db";
import { writeOrganisationLog } from "./organisation-log";
import { billingAtOrganisationOn } from "./billing-at-organisation";
import { billingOwnerOf } from "./billing-owner";
import { effectiveBillingOwnerOf } from "./organisation-billing";
import { organisationOfWorkspaceId, type OrganisationSummary } from "./organisations";
import { DEMO_WORKSPACE_ID } from "./team";
import { LICENSING_ENFORCED } from "./licensing";
import { practiceFor } from "./practice";
import { pushesCount } from "./license";
import { trialReleaseListAccess } from "./trial-release-lists";

/** How a key is read: on or off, or a number (such as the Recipients an Owner may tell). */
export type FeatureKind = "flag" | "number";

/** One key of the registry: what it is called, its kind, how an override and a plan combine, and what it guards. */
export type FeatureDefinition = {
  kind: FeatureKind; combine: "override_replaces_size"; description: string;
  /** `free` is on for every Installation; `paid` is off until a grant gives it (spec 0087). */
  tier: "free" | "paid";
  /** What the key is with no grant: false or 0 for a paid key; a free key's free value (null: no limit, for a number). */
  default: boolean | number | null;
};

/** The version of the free defaults in this code, the free part of the Catalogue (spec 0087). Rises with a change to a default. */
export const FREE_CATALOGUE_VERSION = 1;

/** The registry. A key that is not here cannot be read, set or pushed. Prices and plans are data, never code. */
export const FEATURES = {
  // The Organisation Admin screens (spec 0114): who works in the Organisation, Block, Requests. Hosted Team and Business only, and
  // The Organisation Admin Installation Setting must be on as well; see organisation-gate.ts, the one place both are read.
  organisation_admin: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Organisation Admin screens: see who works in the Organisation's Workspaces, and ask for people to be added or removed." },
  release_lists: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Release Lists: publish a number to named Recipients, who confirm a change." },
  own_powerpoint: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Own PowerPoint: upload a .pptx of your own for Ziffr to fill." },
  release_list_recipients: { kind: "number", combine: "override_replaces_size", tier: "paid", default: 0, description: "The distinct Recipients an Owner may tell across all their lists; pending invitations count." },
  // The paid Analysis "Where does each stand?" (spec 0097, ee/peer-standing): the most peers one standing may use. The free 3 is a
  // taste, so `free` with a default of 3 (a License never lowers it); a grant gives more, up to 50; 0 switches the Analysis off.
  peer_standing_peers: { kind: "number", combine: "override_replaces_size", tier: "free", default: 3, description: "Peer standing: the most peers one standing (\"Where does each stand?\") may use; the free 3 is a taste." },
  // Ask Ziffr answering open questions in a chat app with the Workspace's own Model Key (spec 0119, ee/ask-ziffr). Team, Business and the Trial
  // carry it, not Free or Founder (Ziffr Cloud's data, as for the Analyses). The Round-up and the fixed answers are free and need no key.
  ask_with_own_key: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Ask Ziffr with your own Model Key: open questions answered in a chat app." },
  // The Analyses of spec 0116: the questions of the Method picker (analyses-gate.ts) and writing and running Analysis Recipes. Team has the four
  // everyday questions, Business all sixteen and Recipes, Free and Founder none; the demo Workspace has all on (see featureAccess); the plan values are Ziffr Cloud's data.
  analyses_basic: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Analyses: the four everyday questions of the Method picker." },
  analyses_paid: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Analyses: all sixteen questions of the Method picker and Where does each stand?." },
  analysis_recipes: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Analysis Recipes: writing your own analyses and running them." },
  // Ratings and Goals (spec 0122): creating a Rating Metric and its Scale, the check-in, the Goal tile (ee/goals). Reading what exists never needs it.
  // Every paid plan from Founder onward carries it (Ziffr Cloud's data); the demo and Practice Workspaces have it on (see featureAccess).
  goals_ratings: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Ratings and Goals: Metrics whose values are steps on a Scale, with a check-in sentence." },
  // Hierarchies (spec 0131, ee/hierarchies): making a Hierarchy and changing its items. Reading what exists never needs it.
  hierarchies: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Hierarchies: items with owners, one level below another, made from a file." },
  // Promotion (spec 0136): giving a Workspace a Stage and carrying changes into it, checked for the target Workspace. In the
  // Business plan and the Trial (Ziffr Cloud's data). When a plan ends, Stages and what was promoted stay.
  promotion: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Promotion: Stages for Workspaces and carrying changes from one Workspace into another." },
  // Starter Kit flows (GLOSSARY: Starter Kit). Which Plans carry `kit_tools` is Ziffr Cloud's data.
  kit_tools: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Kit Tools: installing a Starter Kit's flows into n8n from its repository." },
  // The four counted limits (spec 0087), all with no limit by default. The Workspace Allowance (ticket 1B) and the Workspace Limit
  // and Metric Pool (ticket 1b, metric-limit-grants.ts) are stored for the database to read; the People Allowance (ticket 1c, people-allowance.ts) is stored the same way.
  workspaces: { kind: "number", combine: "override_replaces_size", tier: "free", default: null, description: "Workspace Allowance: the most Workspaces an Organisation may hold; no limit unless set." },
  workspace_metrics: { kind: "number", combine: "override_replaces_size", tier: "free", default: null, description: "Workspace Limit: the most Metrics one Workspace may hold; no limit unless set." },
  metric_pool: { kind: "number", combine: "override_replaces_size", tier: "free", default: null, description: "Metric Pool: the most Metrics all Workspaces of an Organisation may hold together; no limit unless set." },
  people: { kind: "number", combine: "override_replaces_size", tier: "free", default: null, description: "People Allowance: the most people an Organisation may hold; no limit unless set." },
  guests: { kind: "number", combine: "override_replaces_size", tier: "free", default: null, description: "The most Guests an Organisation may hold, each counted once, however many Workspaces they are in (Guest Allowance)." },
} as const satisfies Record<string, FeatureDefinition>;

/** A key the registry defines. */
export type FeatureKey = keyof typeof FEATURES;

/** The biggest number a number key may hold. */
export const FEATURE_NUMBER_MAX = 1_000_000_000;

/** The value that says "no limit" in anything pushed or granted (a plan, an override, a License): -1. 0 still means none allowed.
 * The resolver turns it into null, which is how the rest of the code says no limit, before anything else reads it. */
export const NO_LIMIT = -1;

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

/** Whether `value` fits the key: a boolean for a flag, a whole number from 0 up (or -1, no limit) for a number. */
export function featureValueFits(key: string, value: unknown): value is boolean | number {
  const def = featureDefinition(key);
  return def.kind === "flag" ? typeof value === "boolean" : typeof value === "number" && Number.isInteger(value) && value >= NO_LIMIT && value <= FEATURE_NUMBER_MAX;
}

/** Where a key's value comes from, in the order they are asked (spec 0087 D1): an account's override, its plan, a License, the
 * grandfather source (a key in use before licensing, for a fixed time), or the free default. `trial` is a Trial Workspace's own
 * answer for Release Lists, which comes before all of them (trial-release-lists.ts). */
export type FeatureSource = "override" | "size" | "license" | "grandfather" | "default" | "trial";

/** An account's access to one key. `value` is true or false for a flag; for a number its limit, null meaning no limit.
 * `lapsed` is set when an override that once gave access has ended and nothing else does. */
export type FeatureAccess = { key: FeatureKey; kind: FeatureKind; value: boolean | number | null; source: FeatureSource; endsAt: string | null; lapsed: boolean };

/** What the pure rule reads: the plan's value, the account's override (kept after it ended, so a lapse is told), and the License's
 * value and the grandfather source (both given by later tickets; null here). A License value of null is no limit. */
export type FeatureInputs = {
  size: boolean | number | null;
  override: { value: boolean | number; endsAt: string | null } | null;
  license?: { value: boolean | number | null; endsAt: string | null } | null;
  grandfather?: { value: boolean | number | null; until: string } | null;
};

const liveAt = (endsAt: string | null, now: Date) => endsAt === null || new Date(endsAt).getTime() > now.getTime();

/** A License never takes away what is free: the higher of the License's value and the free default (flags: or; numbers: larger,
 * no limit largest). */
export function licenseFloor(kind: FeatureKind, licensed: boolean | number | null, free: boolean | number | null): boolean | number | null {
  if (kind === "flag") return licensed === true || free === true;
  if (licensed === null || free === null) return null;
  // A License number outside a whole number 0..1,000,000,000 (NaN, Infinity, below -1) never turns a limit on; -1 is no limit.
  const n = licensed as number;
  if (n === NO_LIMIT) return null;
  if (!Number.isInteger(n) || n < 0 || n > FEATURE_NUMBER_MAX) return free;
  return Math.max(n, free as number);
}

/** The rule, per key the first source that names it wins: a live override, the plan, a live License (never below the free
 * default), a live grandfather source, the free default. The master switch is outside this rule (an Installation Setting). */
export function resolveFeature(key: string, inputs: FeatureInputs, now = new Date()): FeatureAccess {
  const def = featureDefinition(key);
  const off = def.kind === "flag" ? false : 0;
  const k = key as FeatureKey;
  // -1 is "no limit" in every pushed or granted number, said once here: nothing below sees a -1 (spec 0087, owner decision).
  const plain = (v: boolean | number | null): boolean | number | null => (def.kind === "number" && v === NO_LIMIT ? null : v);
  const o = inputs.override;
  if (o !== null && liveAt(o.endsAt, now)) return { key: k, kind: def.kind, value: plain(o.value), source: "override", endsAt: o.endsAt, lapsed: false };
  const had = o !== null && o.value !== off;
  const done = (value: boolean | number | null, source: FeatureSource, endsAt: string | null): FeatureAccess => ({ key: k, kind: def.kind, value, source, endsAt, lapsed: had && value === off });
  if (inputs.size !== null) return done(plain(inputs.size), "size", null);
  const lic = inputs.license ?? null;
  if (lic !== null && liveAt(lic.endsAt, now)) return done(licenseFloor(def.kind, lic.value, def.default), "license", lic.endsAt);
  const gf = inputs.grandfather ?? null;
  if (gf !== null && liveAt(gf.until, now)) return done(plain(gf.value), "grandfather", gf.until);
  return done(def.default, "default", null);
}

/** An Installation without Ziffr Cloud. While LICENSING_ENFORCED is false (until spec 0087 ticket 8) every flag is on and every
 * number has no limit, as before; the source is reported as the default. Afterwards it resolves from the free defaults. */
export function withoutCloud(key: string, now: Date): FeatureAccess {
  const def = featureDefinition(key);
  if (!LICENSING_ENFORCED) return { key: key as FeatureKey, kind: def.kind, value: def.kind === "flag" ? true : null, source: "default", endsAt: null, lapsed: false };
  return resolveFeature(key, { size: null, override: null }, now);
}

/** Who pays: for an account (a person id), the account itself, as before (the Billing Owner stays, spec 0086 decision 7). For a
 * Workspace (`{ workspaceId }`; an Actor will do), its Organisation (spec 0086 step 2), which holds the plan and so its Feature
 * Access. Id and name only: the Organisation has no Workspace content to give. */
export async function payerOf(accountId: string): Promise<string>;
export async function payerOf(workspace: { workspaceId: string }): Promise<OrganisationSummary>;
export async function payerOf(who: string | { workspaceId: string }): Promise<string | OrganisationSummary> {
  if (typeof who === "string") return who;
  return organisationOfWorkspaceId(who.workspaceId);
}

/** The account that pays for a Workspace: its recorded Billing Owner while they are still an Owner, else null (spec 0081,
 * ticket #1886). Never the earliest Owner: becoming an Owner does not make a person's plan pay. */
// The Cloud plan handover (cloud-api.ts) is limited to the Billing Owner, so the account that pays is the one that changes the plan.
const accountOf = billingOwnerOf;

/** The account that pays for a Workspace's Feature Access when its Organisation has no pushed Plan (the v1 fallback). With billing at the
 * Organisation switched on, the Organisation's effective Billing Owner (the first Organisation Admin while nobody is named or the named
 * person left), so Feature Access never goes off because a person left (spec 0114a, ticket #3032). Never for the demo or a Practice
 * Workspace, nor where the Organisation has no Admin: those keep the Workspace's own Billing Owner. */
async function payingAccountOf(workspaceId: string, practice: boolean): Promise<string | null> {
  if (workspaceId !== DEMO_WORKSPACE_ID && !practice && (await billingAtOrganisationOn())) {
    const holder = await effectiveBillingOwnerOf((await organisationOfWorkspaceId(workspaceId)).id);
    if (holder) return holder;
  }
  return accountOf(workspaceId);
}

type Raw = boolean | number;
const overrideRow = (o: { key: unknown; value: unknown; reason: unknown; ends_at: unknown }) => ({ key: o.key as string, value: o.value as Raw, reason: o.reason as string, endsAt: (o.ends_at as string | null) ?? null });
const sizesByName = (rows: { size: unknown; key: unknown; value: unknown }[]): Record<string, Record<string, Raw>> => {
  const by: Record<string, Record<string, Raw>> = {};
  for (const r of rows) (by[r.size as string] ??= {})[r.key as string] = r.value as Raw;
  return by;
};
const asRaw = (v: unknown): Raw | null => (typeof v === "boolean" || typeof v === "number" ? v : null);

/** One account's access to a key, as Ziffr Cloud pushed it. Without Ziffr Cloud every feature is on. */
export async function accountFeatureAccess(accountId: string, key: string, now = new Date()): Promise<FeatureAccess> {
  featureDefinition(key);
  // Pushed values count only while the operator gate allows it (license.ts: pushesCount); otherwise the free defaults decide.
  if (!cloudEnabled() || !(await pushesCount(now))) return withoutCloud(key, now);
  const payer = await payerOf(accountId);
  const [acct, over] = await Promise.all([
    db().from("feature_access_accounts").select("size").eq("person_id", payer).maybeSingle(),
    db().from("feature_access_overrides").select("value, ends_at").eq("person_id", payer).eq("key", key).maybeSingle(),
  ]);
  if (acct.error || over.error) throw new Error("Feature access could not be read.");
  return resolveFromRows(key, (acct.data?.size as string | null | undefined) ?? null, over.data, now);
}

/** Resolves a key from a plan name and the override row Ziffr Cloud pushed (for an account or an Organisation alike). */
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
  if (!(await pushesCount(now))) return null;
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
  featureDefinition(key);
  // The demo Workspace shows the whole product (spec 0116, decision 5): the Analyses keys on, whatever the plan. A Practice Workspace follows its plan for those.
  // Ratings and Goals are on in a Practice Workspace too (spec 0063): it starts as a copy of the demo, Goals and Ratings included, for any person on any
  // plan, and only the database says which Workspace that is (set when it is made, never changed), so no real Workspace gets it.
  if ((actor.workspaceId === DEMO_WORKSPACE_ID && (key === "analyses_paid" || key === "analyses_basic" || key === "analysis_recipes" || key === "goals_ratings")) || (key === "goals_ratings" && (await practiceFor(actor.workspaceId)))) return { key, kind: "flag", value: true, source: "default", endsAt: null, lapsed: false };
  // A Trial Workspace answers for Release Lists itself: few Recipients while it runs, nothing once it has ended.
  // Trials exist only on hosted Ziffr, so elsewhere nothing is read.
  const trial = cloudEnabled() ? await trialReleaseListAccess(actor.workspaceId, key, now) : null;
  if (trial) return trial;
  // Without Ziffr Cloud every feature is on (while LICENSING_ENFORCED is false), whether or not the Workspace has an Owner.
  if (!cloudEnabled() || !(await pushesCount(now))) return withoutCloud(key, now);
  // Every Workspace of an Organisation gets the Organisation's Feature Access once Ziffr Cloud pushed one for it (spec 0086 step 2);
  // until then the Billing Owner's account below still decides, so nothing changes before Ziffr Cloud pushes by Organisation.
  // Not for the demo or a Practice Workspace (spec 0063): they keep the Billing Owner rule, whatever plan their Organisation has.
  const ws = await db().from("workspaces").select("practice_for").eq("id", actor.workspaceId).maybeSingle();
  if (ws.error) throw new Error("Feature access could not be read.");
  if (actor.workspaceId !== DEMO_WORKSPACE_ID && ws.data?.practice_for == null) {
    const org = await organisationFeatureAccess((await payerOf(actor)).id, key, now);
    if (org) return org;
  }
  const account = await payingAccountOf(actor.workspaceId, ws.data?.practice_for != null);
  // A Workspace without a Billing Owner (none recorded, or they are no longer an Owner) has no account: nothing is on, until
  // an Owner takes over billing (billing-owner.ts).
  if (!account) return resolveFeature(key, { size: null, override: null }, now);
  return accountFeatureAccess(account, key, now);
}

/** Refuses (FeatureUnavailable) unless the key is on, or a number above 0 (no limit is above 0). Call it before whatever adds reach or updates
 * something; never before reading, withdrawing, revoking, removing or erasing. */
export async function assertFeature(actor: Actor, key: string): Promise<FeatureAccess> {
  const a = await featureAccess(actor, key);
  if (a.value === false || a.value === 0) throw new FeatureUnavailable(key as FeatureKey);
  return a;
}

// ---- Ziffr Cloud pushes ----

const KEY_SIZE_MAX = 60;
const sizeName = (s: unknown): string => {
  if (typeof s !== "string" || s.trim().length < 1 || s.length > KEY_SIZE_MAX || /[\u0000-\u001f\u007f<>]/.test(s)) throw new Error("A plan is a plain name of 1 to 60 characters.");
  return s.trim();
};
const MAX_KEYS = 50;

/** What Ziffr Cloud sets for a plan: the value of each key it names. */
export type CloudFeatureSizeInput = { size: string; values: Record<string, boolean | number>; catalogue?: number | null };

/** The Catalogue version a push says it came from: a whole number from 1, or none (an older caller). Anything else is refused. */
function catalogueVersion(v: unknown): number | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > FEATURE_NUMBER_MAX) throw new InvalidFeatureInput("catalogue is a whole number from 1, or left out.");
  return v;
}

/** Ziffr Cloud sets what a plan gives: the plan's values are replaced by exactly these. Unknown keys or values that do
 * not fit are refused, nothing saved. */
export async function setCloudFeatureSize(_caller: CloudCaller, input: CloudFeatureSizeInput): Promise<void> {
  const size = sizeName(input.size);
  const catalogue = catalogueVersion(input.catalogue);
  const entries = Object.entries(input.values);
  if (entries.length > MAX_KEYS) throw new Error("Too many keys.");
  for (const [k, v] of entries) {
    if (!featureValueFits(k, v)) throw new InvalidFeatureInput(`The value of ${k} does not fit.`);
  }
  // One transaction (a function in the database): the plan is never left half replaced.
  const { error } = await db().rpc("feature_access_set_size_catalogue", { p_size: size, p_values: input.values, p_catalogue: catalogue });
  if (error) throw new Error("The plan could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "feature_access.size_set", size);
  // The Workspace Allowance each Organisation on this plan holds is stored for the database guard (spec 0087 D9). Loaded here: it reads this module.
  await (await import("./workspace-allowance")).refreshWorkspaceAllowanceForSize(size);
  // The Workspace Limit and Metric Pool the triggers read are stored the same way (spec 0087 D9, ticket 1b).
  await (await import("./metric-limit-grants")).refreshMetricLimitsForSize(size);
  // And the People Allowance (spec 0087 D9, ticket 1c).
  await (await import("./people-allowance")).refreshPeopleAllowanceForSize(size);
  await (await import("./guest-allowance")).refreshGuestAllowanceForSize(size);
}

/** Calls `each` for every Organisation on a plan, a page of 200 (or `pageSize`) at a time (keyset by id), so a plan with very many Organisations is neither
 * cut off at the database's row limit nor read in one go. Still one request walks them all: a plan with thousands of Organisations
 * needs a job that does it in the background (a follow-up, not built; spec 0087 ticket 9's reconcile is the natural home). */
export async function eachOrganisationOnSize(size: string, each: (organisationId: string) => Promise<void>, pageSize = 200): Promise<void> {
  let after: string | null = null;
  for (;;) {
    // The first page has no lower bound: organisation_id is a uuid, so comparing it with "" is an error, not "everything".
    let q = db().from("feature_access_organisations").select("organisation_id").eq("size", size).order("organisation_id").limit(pageSize);
    if (after !== null) q = q.gt("organisation_id", after);
    const { data, error } = await q;
    if (error) throw new Error("The Organisations could not be read.");
    if (!data?.length) return;
    for (const r of data) await each(r.organisation_id as string);
    if (data.length < pageSize) return;
    after = data[data.length - 1].organisation_id as string;
  }
}

/** What Ziffr Cloud sets for one account: its plan (or none) and its overrides, each with a reason and an end. */
export type CloudFeatureAccountInput = { account: string; size: string | null; overrides: { key: string; value: boolean | number; reason: string; endsAt: string | null }[]; catalogue?: number | null };

/** Refuses overrides that do not fit: a value outside its key, a key twice, a reason that is not plain text, an end that is not a time. */
function checkOverrides(overrides: CloudFeatureAccountInput["overrides"]): void {
  const seen = new Set<string>();
  for (const o of overrides) {
    if (!featureValueFits(o.key, o.value)) throw new InvalidFeatureInput(`The value of ${o.key} does not fit.`);
    if (seen.has(o.key)) throw new InvalidFeatureInput(`${o.key} is named twice.`);
    seen.add(o.key);
    if (!o.reason.trim() || o.reason.length > 200 || /[\u0000-\u001f\u007f<>]/.test(o.reason)) throw new InvalidFeatureInput("A reason is plain text of 1 to 200 characters.");
    if (o.endsAt !== null && Number.isNaN(Date.parse(o.endsAt))) throw new InvalidFeatureInput("endsAt is a time or null.");
  }
}

const trimmedOverride = (o: CloudFeatureAccountInput["overrides"][number]) => ({ key: o.key, value: o.value, reason: o.reason.trim(), endsAt: o.endsAt });

/** Ziffr Cloud sets one account's plan and overrides; both are replaced. An account that does not exist is
 * CloudNotFound. Unknown keys or values that do not fit are refused, nothing saved. */
export async function setCloudFeatureAccount(_caller: CloudCaller, input: CloudFeatureAccountInput): Promise<void> {
  const size = input.size === null ? null : sizeName(input.size);
  const catalogue = catalogueVersion(input.catalogue);
  if (input.overrides.length > MAX_KEYS) throw new Error("Too many overrides.");
  checkOverrides(input.overrides);
  const person = await db().from("profiles").select("id").eq("id", input.account).maybeSingle();
  if (person.error) throw new Error("The account could not be read.");
  if (!person.data) throw new CloudNotFound();
  // One transaction (a function in the database): the account is never left half replaced.
  const { error } = await db().rpc("feature_access_set_account_catalogue", {
    p_person: input.account, p_size: size,
    p_overrides: input.overrides.map(trimmedOverride), p_catalogue: catalogue,
  });
  if (error) throw new Error("The account could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "feature_access.account_set", input.account);
}

/** A coming change of an Organisation's plan: the day, the plan it changes to (null: the plan ends) and, where that
 * plan says so, how often it is then paid. */
export type PlanScheduled = { size: string | null; on: string; interval?: "month" | "year" };

/** Refuses a coming change that is not a plan name or null with a day or a time; answers it as it is stored. */
function scheduledChange(v: PlanScheduled | null | undefined): PlanScheduled | null | undefined {
  if (v === undefined || v === null) return v;
  if (typeof v.on !== "string" || !/^2\d{3}-\d{2}-\d{2}(T[0-9:.]{5,}Z)?$/.test(v.on) || Number.isNaN(Date.parse(v.on))) throw new InvalidFeatureInput("scheduled.on is a day or a time in UTC.");
  if (v.size !== null && (typeof v.size !== "string" || !v.size.trim() || v.size.length > 60 || /[\u0000-\u001f\u007f<>]/.test(v.size))) throw new InvalidFeatureInput("scheduled.size is a plan name or null.");
  if (v.interval !== undefined && v.interval !== "month" && v.interval !== "year") throw new InvalidFeatureInput("scheduled.interval is month or year.");
  // A plan that ends is not paid again.
  if (v.interval !== undefined && v.size === null) throw new InvalidFeatureInput("scheduled.interval needs scheduled.size.");
  return { size: v.size === null ? null : v.size.trim(), on: new Date(v.on).toISOString(), ...(v.interval ? { interval: v.interval } : {}) };
}

/** The coming change an Organisation row holds, as the Cloud API answers it: left out where there is none. */
const scheduledOf = (o: { plan_scheduled_on?: unknown; plan_scheduled_size?: unknown; plan_scheduled_interval?: unknown } | null | undefined): { scheduled?: PlanScheduled } =>
  o?.plan_scheduled_on ? { scheduled: { size: (o.plan_scheduled_size as string | null) ?? null, on: new Date(o.plan_scheduled_on as string).toISOString(), ...(o.plan_scheduled_interval ? { interval: o.plan_scheduled_interval as "month" | "year" } : {}) } } : {};

/** Stores the coming change, or clears it. */
async function storeScheduled(organisationId: string, scheduled: PlanScheduled | null): Promise<void> {
  const { error } = await db().from("organisations").update({ plan_scheduled_on: scheduled?.on ?? null, plan_scheduled_size: scheduled?.size ?? null, plan_scheduled_interval: scheduled?.interval ?? null }).eq("id", organisationId);
  if (error) throw new Error("The Organisation could not be saved.");
}

/** A payment that did not go through: the last day (YYYY-MM-DD) to update the card before the plan ends. */
export type PlanPaymentProblem = { endsOn: string };

/** Refuses anything but a real day. */
function paymentProblemInput(v: PlanPaymentProblem | null | undefined): PlanPaymentProblem | null | undefined {
  if (v === undefined || v === null) return v;
  const day = v.endsOn;
  const time = typeof day === "string" && /^2\d{3}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  // The round trip refuses a day the month does not have, which Date.parse rolls over.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== day) throw new InvalidFeatureInput("paymentProblem.endsOn is a day.");
  return { endsOn: day };
}

/** The payment problem an Organisation row holds, as the Cloud API answers it: left out where there is none. */
const paymentProblemOf = (o: { plan_payment_ends_on?: unknown } | null | undefined): { paymentProblem?: PlanPaymentProblem } =>
  o?.plan_payment_ends_on ? { paymentProblem: { endsOn: o.plan_payment_ends_on as string } } : {};

/** Stores the payment problem, or clears it. */
async function storePaymentProblem(organisationId: string, problem: PlanPaymentProblem | null): Promise<void> {
  const { error } = await db().from("organisations").update({ plan_payment_ends_on: problem?.endsOn ?? null }).eq("id", organisationId);
  if (error) throw new Error("The Organisation could not be saved.");
}

/** Refuses anything but a Workspace id or null. Whether it is the Organisation's is asked when it is read. */
function managedByInput(v: string | null | undefined): string | null | undefined {
  if (v === undefined || v === null) return v;
  if (typeof v !== "string" || !UUID.test(v.toLowerCase())) throw new InvalidFeatureInput("managedBy is a Workspace id.");
  return v.toLowerCase();
}

/** Where the plan is managed, as the Cloud API answers it: left out where none is named. */
const managedByOf = (o: { plan_managed_by?: unknown } | null | undefined): { managedBy?: string } =>
  o?.plan_managed_by ? { managedBy: o.plan_managed_by as string } : {};

/** Stores where the plan is managed, or clears it. */
async function storeManagedBy(organisationId: string, workspaceId: string | null): Promise<void> {
  const { error } = await db().from("organisations").update({ plan_managed_by: workspaceId }).eq("id", organisationId);
  if (error) throw new Error("The Organisation could not be saved.");
}

/** What Ziffr Cloud sets for one Organisation: its plan (or none) and its overrides, each with a reason and an end, and
 * whether it has a paid plan (left out keeps what is stored). */
export type CloudFeatureOrganisationInput = { size: string | null; overrides: CloudFeatureAccountInput["overrides"]; catalogue?: number | null; paidPlan?: boolean; scheduled?: PlanScheduled | null; paymentProblem?: PlanPaymentProblem | null; managedBy?: string | null };

/** What Ziffr Cloud set for one Organisation, as it reads it back: `set` is false while it never set any. */
export type CloudFeatureOrganisation = { organisation: string; set: boolean; size: string | null; overrides: CloudFeatureAccountInput["overrides"]; catalogue: number | null; paidPlan: boolean; scheduled?: PlanScheduled; paymentProblem?: PlanPaymentProblem; managedBy?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The Organisation id as this Installation holds it, or CloudNotFound: a caller-supplied id is never trusted without this. */
export async function knownOrganisation(id: string): Promise<string> {
  const clean = String(id ?? "").toLowerCase();
  if (!UUID.test(clean)) throw new CloudNotFound("No such Organisation.");
  if (!(await organisationMayHoldPlan(clean))) throw new CloudNotFound("No such Organisation.");
  const { data, error } = await db().from("organisations").select("id").eq("id", clean).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!data) throw new CloudNotFound("No such Organisation.");
  return clean;
}

/** An implicit Organisation is refused with a conflict (409) before anything else; knownOrganisation then hides it as not found elsewhere. */
export async function refuseImplicitOrganisation(organisationId: string, message: string): Promise<void> {
  const wanted = String(organisationId ?? "").toLowerCase();
  if (!UUID.test(wanted)) return;
  const imp = await db().from("organisations").select("implicit").eq("id", wanted).eq("implicit", true).maybeSingle();
  if (imp.error) throw new Error("The Organisation could not be read.");
  if (imp.data) throw new CloudConflict(message);
}

/** Ziffr Cloud sets one Organisation's plan and overrides; both are replaced. An Organisation this Installation does not hold is
 * CloudNotFound. Unknown keys or values that do not fit are refused, nothing saved. */
export async function setCloudFeatureOrganisation(caller: CloudCaller, organisationId: string, input: CloudFeatureOrganisationInput): Promise<CloudFeatureOrganisation> {
  const size = input.size === null ? null : sizeName(input.size);
  const catalogue = catalogueVersion(input.catalogue);
  if (input.overrides.length > MAX_KEYS) throw new InvalidFeatureInput("Too many overrides.");
  checkOverrides(input.overrides);
  const scheduled = scheduledChange(input.scheduled);
  const paymentProblem = paymentProblemInput(input.paymentProblem);
  const managedBy = managedByInput(input.managedBy);
  await refuseImplicitOrganisation(organisationId, "This Organisation cannot hold a plan.");
  const id = await knownOrganisation(organisationId);
  // What the Organisation had, so a change of Plan gets its line in the Organisation Log.
  const before = await getCloudFeatureOrganisation(caller, id);
  // Whether a Plan was paid before this push, so a Plan that ends can be told to the Organisation's Admins (organisation-billing-mail.ts).
  const wasPaying = (await db().rpc("organisation_is_paying", { p_organisation: id })).data === true;
  const { error } = await db().rpc("feature_access_set_organisation_catalogue", {
    p_organisation: id, p_size: size,
    p_overrides: input.overrides.map(trimmedOverride), p_catalogue: catalogue,
  });
  if (error) throw new Error("The Organisation could not be saved.");
  await recordServiceEvent("Ziffr Cloud", "feature_access.organisation_set", id);
  // Before the paid plan is settled: a resumed plan ends a waiting deletion there, an ending one does not.
  if (scheduled !== undefined) await storeScheduled(id, scheduled);
  if (paymentProblem !== undefined) await storePaymentProblem(id, paymentProblem);
  if (managedBy !== undefined) await storeManagedBy(id, managedBy);
  await (await import("./metric-limit-grants")).refreshMetricLimits(id);
  // After the Metric limits, so converted trials settle on the new limits. Every push settles a paid Organisation again (#2133).
  await (await import("./paid-plan")).applyPaidPlan(id, input.paidPlan);
  // With no plan left nothing is coming: a day left behind would otherwise let a later purchase's last Workspace go.
  const paying = await db().rpc("organisation_is_paying", { p_organisation: id });
  if (paying.error) throw new Error("The Organisation could not be read.");
  if (paying.data !== true) {
    await storeScheduled(id, null);
    await storePaymentProblem(id, null);
    await storeManagedBy(id, null);
  }
  // Last: the free allowances depend on whether the plan is paid.
  await (await import("./workspace-allowance")).refreshWorkspaceAllowance(id);
  await (await import("./people-allowance")).refreshPeopleAllowance(id);
  await (await import("./guest-allowance")).refreshGuestAllowance(id);
  // Cloud mails the Billing Owner; the other Organisation Admins hear from here, once per problem. Never throws.
  await (await import("./organisation-billing-mail")).tellAdminsAboutPlan(id, wasPaying);
  const after = await getCloudFeatureOrganisation(caller, id);
  // The Plan is saved by now, so a lost log line must not fail the push (a repeat of it would write no line either).
  try {
    await logPlanChange(before, after);
  } catch {
    console.error("Organisation Log: a change of Plan was not written for Organisation", id);
  }
  return after;
}

/** Writes the Organisation Log's "Plan changed" lines (spec 0114a): one for the Plan itself, one for a coming change. A push
 * that changes neither writes nothing. Ziffr Cloud names no person, so the line has none. */
async function logPlanChange(before: CloudFeatureOrganisation, after: CloudFeatureOrganisation): Promise<void> {
  const line = { organisationId: after.organisation, kind: "Plan changed" as const, actorId: null };
  if (before.size !== after.size || before.paidPlan !== after.paidPlan) await writeOrganisationLog({ ...line, details: { plan: after.size, paid: after.paidPlan } });
  const [was, is] = [before.scheduled, after.scheduled];
  if (is && (was?.on !== is.on || was?.size !== is.size)) await writeOrganisationLog({ ...line, details: { coming_plan: is.size, coming_on: is.on.slice(0, 10) } });
  // A scheduled change that simply came true is the line above; one that was taken back changed nothing else.
  else if (was && !is && before.size === after.size && before.paidPlan === after.paidPlan) await writeOrganisationLog({ ...line, details: { withdrawn: true } });
}

/** What Ziffr Cloud set for one Organisation; CloudNotFound for one this Installation does not hold. */
export async function getCloudFeatureOrganisation(_caller: CloudCaller, organisationId: string): Promise<CloudFeatureOrganisation> {
  const id = await knownOrganisation(organisationId);
  const [org, overs, plan] = await Promise.all([
    db().from("feature_access_organisations").select("size, catalogue_version").eq("organisation_id", id).maybeSingle(),
    db().from("feature_access_organisation_overrides").select("key, value, reason, ends_at").eq("organisation_id", id).order("key"),
    db().from("organisations").select("paid_plan, plan_scheduled_on, plan_scheduled_size, plan_scheduled_interval, plan_payment_ends_on, plan_managed_by").eq("id", id).maybeSingle(),
  ]);
  if (org.error || overs.error || plan.error) throw new Error("Feature access could not be read.");
  return { ...scheduledOf(plan.data), ...paymentProblemOf(plan.data), ...managedByOf(plan.data), paidPlan: plan.data?.paid_plan === true, organisation: id, set: !!org.data, size: (org.data?.size as string | null | undefined) ?? null, overrides: (overs.data ?? []).map(overrideRow), catalogue: (org.data?.catalogue_version as number | null | undefined) ?? null };
}

/** One page of what Ziffr Cloud set by Organisation, for reconciling: every plan's values and, by Organisation id, its plan and overrides. */
export type CloudFeatureOrganisationsPage = {
  sizes: Record<string, Record<string, boolean | number>>;
  items: { organisation: string; size: string | null; overrides: CloudFeatureAccountInput["overrides"]; catalogue: number | null; paidPlan: boolean; scheduled?: PlanScheduled; paymentProblem?: PlanPaymentProblem; managedBy?: string; billingOwner: { person: string; email: string } | null }[];
  next: string | null;
};

/** Reads what Ziffr Cloud set by Organisation, a page at a time by id. */
export async function cloudFeatureAccessByOrganisation(_caller: CloudCaller, page: { after?: string | null; limit: number }): Promise<CloudFeatureOrganisationsPage> {
  const size = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  let q = db().from("feature_access_organisations").select("organisation_id, size, catalogue_version").order("organisation_id").limit(size + 1);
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
  const plans = ids.length ? await db().from("organisations").select("id, paid_plan, plan_scheduled_on, plan_scheduled_size, plan_scheduled_interval, plan_payment_ends_on, plan_managed_by").in("id", ids) : { data: [], error: null };
  if (plans.error) throw new Error("Feature access could not be read.");
  const byId = new Map((plans.data ?? []).map((r) => [r.id as string, r]));
  const bySize = sizesByName(sizes.data ?? []);
  // The effective Billing Owner of each Organisation (spec 0114a): one id and one address, so Ziffr Cloud mails the right person. Nothing about other members.
  const owners = await (await import("./cloud-handover")).cloudBillingOwners(ids);
  return {
    sizes: bySize,
    items: ids.map((id, i) => ({
      billingOwner: owners.get(id) ?? null,
      ...scheduledOf(byId.get(id)), ...paymentProblemOf(byId.get(id)), ...managedByOf(byId.get(id)), paidPlan: byId.get(id)?.paid_plan === true, organisation: id, size: (rows[i].size as string | null) ?? null, catalogue: (rows[i].catalogue_version as number | null) ?? null,
      overrides: (overs.data ?? []).filter((o) => o.organisation_id === id).map(overrideRow),
    })),
    next: rows.length > size ? ids[size - 1] : null,
  };
}

/** One page of what Ziffr Cloud set, for reconciling: every plan's values and, by account, its plan and overrides. */
export type CloudFeatureAccessPage = {
  sizes: Record<string, Record<string, boolean | number>>;
  items: { account: string; size: string | null; overrides: { key: string; value: boolean | number; reason: string; endsAt: string | null }[]; catalogue: number | null }[];
  next: string | null;
};

/** Reads what Ziffr Cloud set, a page of accounts at a time by id. */
export async function cloudFeatureAccess(_caller: CloudCaller, page: { after?: string | null; limit: number }): Promise<CloudFeatureAccessPage> {
  const size = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  let q = db().from("feature_access_accounts").select("person_id, size, catalogue_version").order("person_id").limit(size + 1);
  if (page.after) q = q.gt("person_id", page.after.slice(0, 200));
  const [accts, sizes] = await Promise.all([q, db().from("feature_access_sizes").select("size, key, value")]);
  if (accts.error || sizes.error) throw new Error("Feature access could not be read.");
  const rows = accts.data ?? [];
  const ids = rows.slice(0, size).map((r) => r.person_id as string);
  const overs = ids.length ? await db().from("feature_access_overrides").select("person_id, key, value, reason, ends_at").in("person_id", ids).order("key") : { data: [], error: null };
  if (overs.error) throw new Error("Feature access could not be read.");
  const bySize = sizesByName(sizes.data ?? []);
  return {
    sizes: bySize,
    items: rows.slice(0, size).map((r) => ({
      account: r.person_id as string, size: (r.size as string | null) ?? null, catalogue: (r.catalogue_version as number | null) ?? null,
      overrides: (overs.data ?? []).filter((o) => o.person_id === r.person_id).map(overrideRow),
    })),
    next: rows.length > size ? ids[size - 1] : null,
  };
}

// ---- The Admin screen ----

/** What the Installation Admin screen shows of one key: where it comes from here, the plan values, and the live and ended
 * overrides (with the account's name, which an Installation Admin sees on the Users page too). */
export type FeatureAccessRow = {
  key: FeatureKey; kind: FeatureKind; description: string; tier: "free" | "paid"; source: "installation" | "cloud";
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
    key, kind: FEATURES[key].kind, description: FEATURES[key].description, tier: FEATURES[key].tier, source: cloud ? "cloud" : "installation",
    sizes: (sizes.data ?? []).filter((s) => s.key === key).map((s) => ({ size: s.size as string, value: s.value as Raw })),
    overrides: (overs.data ?? []).filter((o) => o.key === key).map((o) => ({
      person: nameOf.get(o.person_id as string) ?? "Unknown", value: o.value as Raw, reason: o.reason as string, endsAt: (o.ends_at as string | null) ?? null,
      ended: o.ends_at !== null && new Date(o.ends_at as string).getTime() <= now.getTime(),
    })),
  }));
}

// ---- The one list of grants (spec 0087 D1) ----

/** One grant: a value for a key, until when, where it came from and the Catalogue version it was computed from. Code-only word; the
 * screens say "Feature Access value". `source` is `cloud` (what Ziffr Cloud pushed) or `license` (a verified License, filled by
 * a later ticket). `catalogue` is null for a push by a caller that sent no version. */
export type FeatureGrant = { key: FeatureKey; value: boolean | number; until: string | null; source: "cloud" | "license"; catalogue: number | null };

/** What the Installation Admin screen says about grants: the free defaults' version, the highest Catalogue version applied, the grants. */
export type FeatureAccessStatus = { freeCatalogueVersion: number; appliedCatalogueVersion: number | null; grants: FeatureGrant[] };

/** The list of grants this Installation holds: every plan value and override Ziffr Cloud pushed (account and Organisation),
 * with its source and Catalogue version. Keys, values and end dates only. Installation Admins only. */
export async function featureAccessStatus(actor: InstallationActor): Promise<FeatureAccessStatus> {
  await assertInstallationAdmin(actor);
  const [sizes, accts, orgs] = await Promise.all([
    db().from("feature_access_sizes").select("key, value, catalogue_version"),
    db().from("feature_access_overrides").select("key, value, ends_at, catalogue_version"),
    db().from("feature_access_organisation_overrides").select("key, value, ends_at, catalogue_version"),
  ]);
  if (sizes.error || accts.error || orgs.error) throw new Error("Feature access could not be read.");
  const grants: FeatureGrant[] = [...(sizes.data ?? []), ...(accts.data ?? []), ...(orgs.data ?? [])]
    .filter((r) => Object.prototype.hasOwnProperty.call(FEATURES, r.key as string))
    .map((r) => ({ key: r.key as FeatureKey, value: r.value as Raw, until: ((r as { ends_at?: string | null }).ends_at ?? null), source: "cloud" as const, catalogue: (r.catalogue_version as number | null) ?? null }));
  const versions = grants.map((g) => g.catalogue).filter((v): v is number => v !== null);
  return { freeCatalogueVersion: FREE_CATALOGUE_VERSION, appliedCatalogueVersion: versions.length ? Math.max(...versions) : null, grants };
}
