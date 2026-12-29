// The Showcase service's ownership layer (GLOSSARY: Showcase Partner, Showcase Admin, Showcase Builder; spec 0101 decisions 1-6,
// 14 and 44): which Partner owns which Showcase, who may do what for a Partner, and the id the database sees.
// Every function takes the acting person first and checks, in this order: Showcases are on (ZIFFR_SHOWCASES), the Partner is
// there and active, the person's role in it. A Showcase of another Partner and one that does not exist get the SAME answer
// (ShowcaseNotFound), so a name cannot be probed; the Partner is read from the actor (later the key), never from a request.
// Installation Admins act as Showcase Admin of the Partner they name and see no more than the record. On an Installation
// without ZIFFR_SHOWCASE_PARTNERS the Installation Admin is the one implicit Partner's Admin and Builder (decision 44).
// SECURITY: showcaseIdForRunner is the only way to the id the Runner (showcase-runner.ts) takes, and it has the Partner check
// in front; nothing here calls the Runner. The three tables are service-role only (see the migration).
import { Refused } from "./actor";
import { db } from "./db";
import { assertInstallationAdmin, isInstallationAdmin, recordInstallationEvent, type InstallationActor, assertFreshInstallationAdmin } from "./installation-admins";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";
import { deleteVisitLog } from "./showcase-visit";

/** Who acts: the person, and the Partner they act for (from their key; ignored where the one implicit Partner stands). */
export type ShowcaseServiceActor = InstallationActor & {
  partnerId?: string | null;
  /** Set only by `showcaseKeyActor` (showcase-keys.ts) for a person who comes with a Showcase Key: the key's scopes, the one
   * Showcase it is limited to, and that it is a key (which may make no key and manage no person). Never taken from a request. */
  viaKey?: { scopes: string[]; onlyShowcase: string | null; keyId?: string };
  /** Set only by `partnerSessionActor` (showcase-partner-signin.ts): the actor of a Partner link session, never taken from a request. */
  viaSession?: true;
};
/** A Showcase Partner as its Admins and the Installation's Admins see it. */
export type ShowcasePartner = { id: string; slug: string; name: string; status: "active" | "suspended"; maxShowcases: number };
/** A Showcase's record: whose it is is not shown, since only its Partner's people read it. */
export type ShowcaseRecord = {
  name: string; state: string; bundleDigest: string | null; expiresAt: string; buildDay: string | null; runnerVersion: number | null; createdAt: string;
  /** The line a Builder reads in the last seven days before the Showcase ends (decision 24); null before that. */
  warning: string | null;
  /** Why the Showcase "needs attention" (its file no longer passes the check); null when it does not. */
  attention: string | null;
  /** When the Showcase was last reset, and what that did (decision 26). */
  lastResetAt: string | null;
  lastReset: { workspaces?: { built: number; rebuilt: number; unchanged: number }; seconds?: number } | null;
  /** Whether a pin or a hold keeps what is live: a file pushed meanwhile is kept as a held Version, not built (spec 0102 decision 22). */
  held: boolean;
};
/** What a person is for a Partner. */
export type ShowcaseRole = "admin" | "builder";

/** The one answer for a Showcase that is not there or not the Partner's. */
export const NO_SUCH_SHOWCASE = "No such Showcase.";
/** The answer for someone who has no business with Showcases here. */
const NO_ACCESS = "You have no access to Showcases here.";
/** The slug of the implicit Partner of an Installation that does not host Partners. */
export const IMPLICIT_PARTNER_SLUG = "own";
/** The slug of the staff Partner, made by the migration. */
export const STAFF_PARTNER_SLUG = "ziffr";

/** Thrown for a Showcase that is not there or is another Partner's; never says which. */
export class ShowcaseNotFound extends ShowcaseRefused {
  constructor() {
    super(NO_SUCH_SHOWCASE);
    this.name = "ShowcaseNotFound";
  }
}

const NAME = /^[a-z][a-z0-9-]{0,38}$/;
const SLUG = /^[a-z][a-z0-9]{0,11}$/;
const PERSON = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 64;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type PartnerRow = { id: string; slug: string; name: string; status: "active" | "suspended"; max_showcases: number };
const asPartner = (r: PartnerRow): ShowcasePartner => ({ id: r.id, slug: r.slug, name: r.name, status: r.status, maxShowcases: r.max_showcases });

/** Whether this Installation hosts several Partners (installation_settings ZIFFR_SHOWCASE_PARTNERS); otherwise it has one
 * implicit Partner. A read that fails is an error, never "yes". */
export async function partnersAreHosted(): Promise<boolean> {
  const { data, error } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_PARTNERS").maybeSingle();
  if (error) throw new Error("The Installation could not be read.");
  return ["true", "1", "yes"].includes(String(data?.value ?? "").trim().toLowerCase());
}

/** An Installation Admin; for a person who comes with a key, the plain check (a key carries no sign-in, and its maker's
 * rights are looked up again on every call). */
async function installationAdminHere(actor: ShowcaseServiceActor): Promise<boolean> {
  if (actor.viaKey) return isInstallationAdmin(actor);
  return assertInstallationAdmin(actor).then(() => true, () => false);
}

/** For a change made on a web screen: a person who may make it only as an Installation Admin needs a recent sign-in (StaleSignIn).
 * A Partner's own people are not asked. The screen asks, not `gate`, because the operator's commands reach the gate with no session. */
export async function assertShowcaseChangeIsRecent(actor: ShowcaseServiceActor): Promise<void> {
  if (actor.viaKey || !(await isInstallationAdmin(actor))) return;
  if ((await partnersAreHosted()) && typeof actor.partnerId === "string" && UUID.test(actor.partnerId)) {
    const { data: held } = await db().from("showcase_partner_people").select("role").eq("partner_id", actor.partnerId).eq("person_id", actor.personId);
    if (held?.length) return;
  }
  await assertFreshInstallationAdmin(actor);
}

async function switchedOn(): Promise<void> {
  if (!(await showcasesAreOn())) throw new ShowcaseRefused("Showcases are switched off on this Installation (ZIFFR_SHOWCASES).");
}

/** The implicit Partner, made on first use. Two first calls at once end with the same row. */
async function implicitPartner(): Promise<PartnerRow> {
  const read = async () => (await db().from("showcase_partners").select("id, slug, name, status, max_showcases").eq("slug", IMPLICIT_PARTNER_SLUG).maybeSingle()).data as PartnerRow | null;
  const had = await read();
  if (had) return had;
  await db().from("showcase_partners").insert({ slug: IMPLICIT_PARTNER_SLUG, name: "This Installation", max_showcases: 100 });
  const made = await read();
  if (!made) throw new Error("The Showcase Partner could not be made.");
  return made;
}

/** The Partner the actor acts for and the roles they hold in it, or a refusal. The one gate every function below passes. */
async function resolve(actor: ShowcaseServiceActor): Promise<{ partner: PartnerRow; roles: Set<ShowcaseRole> }> {
  await switchedOn();
  if (!PERSON(actor?.personId)) throw new ShowcaseRefused(NO_ACCESS);
  if (!(await partnersAreHosted())) {
    if (!(await installationAdminHere(actor))) throw new ShowcaseRefused(NO_ACCESS);
    return { partner: await implicitPartner(), roles: new Set<ShowcaseRole>(["admin", "builder"]) };
  }
  if (typeof actor.partnerId !== "string" || !UUID.test(actor.partnerId)) throw new ShowcaseRefused(NO_ACCESS);
  const { data: partner } = await db().from("showcase_partners").select("id, slug, name, status, max_showcases").eq("id", actor.partnerId).maybeSingle();
  if (!partner) throw new ShowcaseRefused(NO_ACCESS);
  const { data: held } = await db().from("showcase_partner_people").select("role").eq("partner_id", actor.partnerId).eq("person_id", actor.personId);
  const roles = new Set<ShowcaseRole>((held ?? []).map((r) => r.role as ShowcaseRole));
  // An Installation Admin may administer any Partner (suspend, tear down, add its first Admin) without being its person.
  if (!roles.size && (await isInstallationAdmin(actor)) && (await installationAdminHere(actor))) roles.add("admin");
  if (!roles.size) throw new ShowcaseRefused(NO_ACCESS);
  // A suspended Partner builds nothing, changes nothing and makes nothing; its people still get this one answer.
  if ((partner as PartnerRow).status !== "active") throw new ShowcaseRefused("This Partner is suspended.");
  return { partner: partner as PartnerRow, roles };
}

/** As `resolve`, and the actor must hold the role (an Admin is a Builder for the Partner's Showcases, so it passes "builder" too). */
async function gate(actor: ShowcaseServiceActor, need: ShowcaseRole, scope?: "showcase:read" | "showcase:build" | "showcase:words") {
  const r = await resolve(actor);
  // A key manages no person and no key (spec 0101 decision 7), and holds only what its scopes say.
  if (actor.viaKey && need === "admin") throw new ShowcaseRefused("Only a Showcase Admin may do this.");
  if (actor.viaKey && scope && !actor.viaKey.scopes.includes(scope)) throw new ShowcaseRefused("This key may not do this.");
  if (need === "admin" && !r.roles.has("admin")) throw new ShowcaseRefused("Only a Showcase Admin may do this.");
  if (need === "builder" && !r.roles.has("builder") && !r.roles.has("admin")) throw new ShowcaseRefused("Only a Showcase Builder or Admin may do this.");
  return r;
}

/** The warning line for a Showcase ending at `expiresAt`: from seven days before, and again from one day before, in plain words. No
 * email carries it (decision 24): `status`, `list`, the CLI and the Partner's screen do. */
export function expiryWarning(expiresAt: string, now: Date = new Date()): string | null {
  const left = new Date(expiresAt).getTime() - now.getTime();
  const day = 86_400_000;
  if (!Number.isFinite(left) || left > 7 * day) return null;
  if (left <= 0) return "This Showcase has ended and is being taken down. Build it again from your folder.";
  const days = Math.ceil(left / day);
  return days <= 1 ? "This Showcase ends within a day. Extend it now, or build it again from your folder afterwards." : `This Showcase ends in ${days} days. Extend it, or build it again from your folder afterwards.`;
}

const asRecord = (r: Record<string, unknown>): ShowcaseRecord => ({
  name: r.name as string, state: r.state as string, bundleDigest: (r.bundle_digest as string | null) ?? null, expiresAt: r.expires_at as string,
  buildDay: (r.build_day as string | null) ?? null, runnerVersion: (r.runner_version as number | null) ?? null, createdAt: r.created_at as string,
  warning: expiryWarning(r.expires_at as string), attention: (r.attention as string | null) ?? null,
  lastResetAt: (r.last_reset_at as string | null) ?? null, lastReset: (r.reset_report as ShowcaseRecord["lastReset"]) ?? null, held: r.held === true,
});
const COLUMNS = "name, state, bundle_digest, expires_at, build_day, runner_version, created_at, attention, last_reset_at, reset_report, held";

function checkedName(name: unknown): string {
  if (typeof name !== "string" || !NAME.test(name)) throw new Refused("A Showcase's name is lower-case letters, digits and hyphens, starting with a letter.");
  return name;
}

// ---- Partners: made and ended by an Installation Admin ----

/** Makes a Partner (an Installation Admin only), and its first Admin if one is named. Not for the implicit Partner. */
export async function createPartner(actor: InstallationActor, input: { slug: string; name: string; maxShowcases?: number; adminPersonId?: string }): Promise<ShowcasePartner> {
  if ((actor as { viaKey?: unknown } | null)?.viaKey) throw new Refused("A key does not manage Partners.");
  await switchedOn();
  await assertFreshInstallationAdmin(actor);
  const partner = await insertPartner(input, actor.personId);
  await recordInstallationEvent(actor.personId, "showcase.partner_made", input.slug);
  return partner;
}

/** The Partner row and its first Admin, with NO check of who asks: only `createPartner` (an Installation Admin) and the operator's
 * command (showcase-operator.ts, which proves the job secret) may call it, and each writes the audit line itself. `by` is null for the operator. */
export async function insertPartner(input: { slug: string; name: string; maxShowcases?: number; adminPersonId?: string }, by: string | null): Promise<ShowcasePartner> {
  const name = String(input?.name ?? "").trim();
  if (typeof input?.slug !== "string" || !SLUG.test(input.slug) || input.slug === IMPLICIT_PARTNER_SLUG) throw new Refused("A Partner's slug is 1 to 12 lower-case letters and digits, starting with a letter.");
  if (!name || name.length > 120) throw new Refused("A Partner needs a name of at most 120 characters.");
  const max = input.maxShowcases ?? 10;
  if (!Number.isInteger(max) || max < 0 || max > 1000) throw new Refused("A Partner may have between 0 and 1000 Showcases.");
  const { data, error } = await db().from("showcase_partners").insert({ slug: input.slug, name, max_showcases: max, created_by: by }).select("id, slug, name, status, max_showcases").single();
  if (plainRefusal(error)) throw new Refused(plainRefusal(error)!);
  if (error || !data) throw new Refused("That Partner could not be made: is the slug taken?");
  if (input.adminPersonId !== undefined) await addPerson(data.id as string, input.adminPersonId, "admin", by);
  return asPartner(data as PartnerRow);
}

/** Says in plain words what the database refused for a Showcase record or a Partner, or null when it is something else. */
function plainRefusal(error: { message?: string } | null | undefined): string | null {
  const m = error?.message ?? "";
  if (m.includes("showcase_id_in_use")) return "That name is already used by a Workspace, an Organisation or a visit link of this Installation. Choose another name, or tear that Showcase down first.";
  if (m.includes("showcase_quota")) return "Your Partner has no place left for another Showcase. Tear one down or ask for more.";
  if (m.includes("showcase_not_torn_down")) return "This Showcase still has Workspaces or an Organisation. Tear it down first, then delete it.";
  if (m.includes("showcase_partner_not_empty")) return "This Partner still has Showcases. Tear its Showcases down first, then delete the Partner.";
  if (m.includes("showcase_partner_slug_reserved")) return "That slug was used by a Partner before and stays reserved.";
  if (m.includes("showcase_last_admin")) return "A Partner keeps at least one Showcase Admin.";
  return null;
}

/** The common start of the operations on one Partner: a person (never a key), the service on, an Installation Admin, a well-formed id. */
async function assertPartnerAdmin(actor: InstallationActor, partnerId: string): Promise<void> {
  if ((actor as { viaKey?: unknown } | null)?.viaKey) throw new Refused("A key does not manage Partners.");
  await switchedOn();
  await assertFreshInstallationAdmin(actor);
  if (typeof partnerId !== "string" || !UUID.test(partnerId)) throw new Refused("No such Partner.");
}

/** Suspends or restores a Partner (an Installation Admin only). Its Showcases stay; nothing is built, changed or listed for it meanwhile.
 * The implicit Partner of a self-hosted Installation is never suspended: the Installation Admin is its only person. */
export async function suspendPartner(actor: InstallationActor, partnerId: string, suspended: boolean): Promise<void> {
  await assertPartnerAdmin(actor, partnerId);
  const slug = await setPartnerSuspended(partnerId, suspended);
  await recordInstallationEvent(actor.personId, suspended ? "showcase.partner_suspended" : "showcase.partner_restored", slug);
}

/** The write of `suspendPartner` with NO check of who asks (callers: that function and the operator's command, which audit); answers the slug. */
export async function setPartnerSuspended(partnerId: string, suspended: boolean): Promise<string> {
  if (typeof partnerId !== "string" || !UUID.test(partnerId)) throw new Refused("No such Partner.");
  const { data: current } = await db().from("showcase_partners").select("slug").eq("id", partnerId).maybeSingle();
  if (current?.slug === IMPLICIT_PARTNER_SLUG) throw new Refused("This Partner stays active.");
  const { data, error } = await db().from("showcase_partners").update({ status: suspended ? "suspended" : "active" }).eq("id", partnerId).select("slug").maybeSingle();
  if (error || !data) throw new Refused("No such Partner.");
  return data.slug as string;
}

/** Deletes what was recorded for a Partner: switching recording off means gone, not only no more. */
async function forgetKpiRecords(partnerId: string): Promise<void> {
  const { data, error } = await db().from("showcases").select("id").eq("partner_id", partnerId);
  const ids = (data ?? []).map((s) => s.id as string);
  const gone = error || !ids.length ? { error } : await db().from("showcase_kpi_records").delete().in("showcase_uuid", ids);
  if (gone.error) throw new Refused("Recording is off, but the recorded rows could not be deleted. Switch it off again.");
}

/** Switches the recording of proposed against built key numbers (GLOSSARY: Showcase KPI Record) for a Partner, off until then.
 * NO check of who asks (caller: the operator's command, which checks and audits); answers the slug. */
export async function setKpiRecording(partnerId: string, on: boolean): Promise<string> {
  if (typeof partnerId !== "string" || !UUID.test(partnerId)) throw new Refused("No such Partner.");
  const { data, error } = await db().from("showcase_partners").update({ record_kpis: on === true }).eq("id", partnerId).select("slug").maybeSingle();
  if (error || !data) throw new Refused("No such Partner.");
  if (on !== true) await forgetKpiRecords(partnerId);
  return data.slug as string;
}

/** Deletes a Partner and its people (an Installation Admin only), but only once its Showcases are torn down and their records
 * deleted: the database refuses while a Showcase record, a Workspace, an Organisation or a visit still carries the Partner's slug,
 * so a later Partner cannot inherit them. The slug stays reserved. The staff Partner and the implicit Partner are never deleted. */
export async function deletePartner(actor: InstallationActor, partnerId: string): Promise<{ showcases: number }> {
  await assertPartnerAdmin(actor, partnerId);
  const { data: partner } = await db().from("showcase_partners").select("slug").eq("id", partnerId).maybeSingle();
  if (!partner) throw new Refused("No such Partner.");
  if (partner.slug === STAFF_PARTNER_SLUG || partner.slug === IMPLICIT_PARTNER_SLUG) throw new Refused("This Partner stays.");
  const { error } = await db().from("showcase_partners").delete().eq("id", partnerId);
  const plain = plainRefusal(error);
  if (plain) throw new Refused(plain);
  if (error) throw new Error("The Partner could not be deleted.");
  await recordInstallationEvent(actor.personId, "showcase.partner_deleted", partner.slug as string);
  return { showcases: 0 };
}

/** Every Partner with its Showcase count, for an Installation Admin on a hosting Installation; no file, no name of a Showcase. */
export async function listPartners(actor: InstallationActor): Promise<(ShowcasePartner & { showcases: number })[]> {
  if ((actor as { viaKey?: unknown } | null)?.viaKey) throw new Refused("A key does not manage Partners.");
  await switchedOn();
  await assertInstallationAdmin(actor);
  return allPartners();
}

/** The read of `listPartners` with NO check of who asks (callers: that function and the operator's command). */
export async function allPartners(): Promise<(ShowcasePartner & { showcases: number })[]> {
  const { data } = await db().from("showcase_partners").select("id, slug, name, status, max_showcases").order("slug");
  const { data: rows } = await db().from("showcases").select("partner_id");
  const counts = new Map<string, number>();
  for (const r of rows ?? []) counts.set(r.partner_id as string, (counts.get(r.partner_id as string) ?? 0) + 1);
  return ((data ?? []) as PartnerRow[]).map((p) => ({ ...asPartner(p), showcases: counts.get(p.id) ?? 0 }));
}

// ---- A Partner's people: managed by its Showcase Admin ----

async function addPerson(partnerId: string, personId: string, role: ShowcaseRole, by: string | null): Promise<void> {
  if (!PERSON(personId) || (role !== "admin" && role !== "builder")) throw new Refused("That person cannot be added.");
  const { data: person } = await db().from("profiles").select("id, made_up_in").eq("id", personId).maybeSingle();
  // An ordinary person who signs in; never a made-up person of a Showcase.
  if (!person || person.made_up_in) throw new Refused("That person cannot be added.");
  const { error } = await db().from("showcase_partner_people").upsert({ partner_id: partnerId, person_id: personId, role, added_by: by }, { onConflict: "partner_id,person_id,role", ignoreDuplicates: true });
  if (error) throw new Error("The person could not be added.");
}

/** Adds a person to the actor's Partner as Admin or Builder. Showcase Admins (and Installation Admins) only. */
export async function addPartnerPerson(actor: ShowcaseServiceActor, personId: string, role: ShowcaseRole): Promise<void> {
  const { partner } = await gate(actor, "admin");
  await addPerson(partner.id, personId, role, actor.personId);
  await recordInstallationEvent(actor.personId, `showcase.partner_${role}_added`, partner.slug);
}

/** Takes a role from a person of the actor's Partner. An Admin may not take their own last Admin role away (a Partner keeps one). */
export async function removePartnerPerson(actor: ShowcaseServiceActor, personId: string, role: ShowcaseRole): Promise<void> {
  const { partner } = await gate(actor, "admin");
  if (!PERSON(personId) || (role !== "admin" && role !== "builder")) throw new Refused("That person cannot be removed.");
  // One locking database function checks the last Admin and deletes, so two Admins removing each other cannot leave none.
  const { error } = await db().rpc("showcase_partner_person_remove", { p_partner: partner.id, p_person: personId, p_role: role });
  const plain = plainRefusal(error);
  if (plain) throw new Refused(plain);
  if (error) throw new Error("The person could not be removed.");
  await recordInstallationEvent(actor.personId, `showcase.partner_${role}_removed`, partner.slug);
}

/** The people of the actor's Partner and their roles. Showcase Admins only. */
export async function listPartnerPeople(actor: ShowcaseServiceActor): Promise<{ personId: string; role: ShowcaseRole }[]> {
  const { partner } = await gate(actor, "admin");
  const { data } = await db().from("showcase_partner_people").select("person_id, role").eq("partner_id", partner.id).order("added_at");
  return (data ?? []).map((r) => ({ personId: r.person_id as string, role: r.role as ShowcaseRole }));
}

// ---- Showcases: the records ----

/** The actor's Partner, for a screen that names it. */
export async function myPartner(actor: ShowcaseServiceActor): Promise<ShowcasePartner> {
  return asPartner((await gate(actor, "builder", "showcase:read")).partner);
}

/** Whether the actor is a Showcase Admin of their Partner, for a screen that names their role. It grants nothing: a sign-in link
 * or a key still does no Admin work (`gate`). Refused as `myPartner` is. */
export async function holdsPartnerAdminRole(actor: ShowcaseServiceActor): Promise<boolean> {
  return (await gate(actor, "builder", "showcase:read")).roles.has("admin");
}

/** Makes the record of a Showcase for the actor's Partner, within its quota. The name is the Partner's own; the id the database
 * sees is made from it by the database. A name the Partner already uses is refused. Builders and Admins. */
export async function createShowcase(actor: ShowcaseServiceActor, name: string): Promise<ShowcaseRecord> {
  const { partner } = await gate(actor, "builder", "showcase:build");
  if (actor.viaKey?.onlyShowcase) throw new ShowcaseRefused("This key is limited to one Showcase and makes no new one.");
  const n = checkedName(name);
  if (partner.slug.length + 1 + n.length > 40) throw new Refused("That name is too long: with the Partner's prefix a Showcase's id may have 40 characters.");
  const { count } = await db().from("showcases").select("id", { count: "exact", head: true }).eq("partner_id", partner.id);
  if ((count ?? 0) >= partner.max_showcases) throw new Refused(`Your Partner may have ${partner.max_showcases} Showcases; you have ${count}. Tear one down or ask for more.`);
  // The quota is checked again under a lock on the Partner by the database, so two at once cannot both take the last place.
  const { data, error } = await db().from("showcases").insert({ partner_id: partner.id, name: n, created_by: actor.personId }).select(COLUMNS).single();
  const plain = plainRefusal(error);
  if (plain) throw new Refused(plain);
  if (error || !data) throw new Refused("That Showcase could not be made: is the name taken?");
  await recordInstallationEvent(actor.personId, "showcase.record_created", `${partner.slug}-${n}`);
  return asRecord(data);
}

/** The Partner's Showcases, by name. Builders and Admins see all of them. */
export async function listShowcases(actor: ShowcaseServiceActor): Promise<ShowcaseRecord[]> {
  const { partner } = await gate(actor, "builder", "showcase:read");
  let q = db().from("showcases").select(COLUMNS).eq("partner_id", partner.id);
  // A key limited to one Showcase sees that one only.
  if (actor.viaKey?.onlyShowcase) q = q.eq("name", actor.viaKey.onlyShowcase);
  const { data } = await q.order("name");
  return (data ?? []).map(asRecord);
}

/** One Showcase of the Partner. Another Partner's, or none, is ShowcaseNotFound: the same answer. */
export async function getShowcase(actor: ShowcaseServiceActor, name: string): Promise<ShowcaseRecord> {
  const { partner } = await gate(actor, "builder", "showcase:read");
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data } = await db().from("showcases").select(COLUMNS).eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  return asRecord(data);
}

/** Deletes the record of one Showcase of the Partner, once it is torn down (through the Runner, with the id
 * `showcaseIdForRunner` gives): while Workspaces or an Organisation still carry its id, it is refused. Another Partner's, or none, is ShowcaseNotFound. */
export async function deleteShowcase(actor: ShowcaseServiceActor, name: string): Promise<void> {
  const { partner } = await gate(actor, "builder", "showcase:build");
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data, error } = await db().from("showcases").delete().eq("partner_id", partner.id).eq("name", name).select("id, showcase_id");
  const plain = plainRefusal(error);
  if (plain) throw new Refused(plain);
  if (error) throw new Error("The Showcase could not be deleted.");
  if (!data?.length) throw new ShowcaseNotFound();
  // The visit log goes with the Showcase (decision 40). The database deletes its Access Words with the record (they outlive its
  // Workspaces' people, for a rebuild).
  await deleteVisitLog(data[0].showcase_id as string);
  await recordInstallationEvent(actor.personId, "showcase.record_deleted", `${partner.slug}-${name}`);
}

/** The id the Runner and the database know a Showcase of the actor's Partner by, after the Partner check. The only way to it:
 * a Runner call for a Partner's Showcase takes this and nothing the caller typed. ShowcaseNotFound for another's or none. */
export async function showcaseIdForRunner(actor: ShowcaseServiceActor, name: string): Promise<string> {
  const { partner } = await gate(actor, "builder", "showcase:build");
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data } = await db().from("showcases").select("showcase_id").eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  return data.showcase_id as string;
}

/** The one gate for the people who make and check Showcase Keys (showcase-keys.ts): switched on, the Partner there and active, the
 * person's role in it, looked up now. */
export const resolveShowcaseActor = resolve;
/** As `resolveShowcaseActor`, and the actor must hold the role; a key's scopes and one-Showcase limit are checked too. */
export const showcaseGate = gate;
