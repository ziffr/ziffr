// The Plan page of an Organisation and the way back from Organisation billing (GLOSSARY: Organisation, Organisation Admin, Billing Owner,
// Plan, Allowance, Metric Pool; spec 0114a, ticket #3035). The Organisation is a roster and a rule-setter, never a reader: this page
// holds its name, its Plan, the Allowances and one count of Metrics against the Metric Pool, and no Workspace content, no name of a
// Workspace and no member list. Visibility: an Organisation Admin sees all of it; the Billing Owner who is not an Admin sees the Plan's name,
// who pays and the way to billing and invoices, nothing else; everyone else, a key, a made-up person, the implicit Organisation, one that
// does not exist and any Installation with the switch off get the same refusal. Every check runs against the database, never from a role
// the caller carries.
import { Forbidden, Refused } from "./actor";
import { billingAtOrganisationOn, billingAtOrganisationOnFresh } from "./billing-at-organisation";
import { cloudEnabled, cloudUrl } from "./cloud-api";
import { holdsRole, isAdminHoldingRole } from "./cloud-handover";
import { db } from "./db";
import { actingAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { resolveGuestAllowance } from "./guest-allowance";
import { assertNotMadeUp } from "./made-up-person";
import { effectiveBillingOwnerOf } from "./organisation-billing";
import { personBlocked } from "./user-block";
import { resolvePeopleAllowance } from "./people-allowance";
import { boughtPlanOf, type BoughtPlan } from "./plan-status";
import { resolveWorkspaceAllowance } from "./workspace-allowance";
import { DEMO_WORKSPACE_ID } from "./team";

const NOT_SHOWN = "You cannot see the plan of this Organisation.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the Organisation's Plan page shows. `allowances` and `pool` are null for a Billing Owner who is not an Admin. */
export type OrganisationPlanView = {
  organisation: { id: string; name: string };
  /** The bought plan (its name, a coming change, a payment problem), or null: the Organisation is on the free plan. */
  plan: BoughtPlan | null;
  /** Most Workspaces, people and Guests the Organisation holds (null: no limit). */
  allowances: { workspaces: number | null; people: number | null; guests: number | null } | null;
  /** The Metrics all its Workspaces share and how many are used: a count, never a name. Null where there is no Metric Pool. */
  pool: { metrics: number; used: number } | null;
  billingOwner: { id: string; name: string } | null;
  isAdmin: boolean;
  isBillingOwner: boolean;
  /** Whether there is a Ziffr Cloud to hand over to. The buttons below show only then; the handover checks again. */
  hosted: boolean;
  mayChangePlan: boolean;
  mayCancel: boolean;
  mayOpenBilling: boolean;
};

/** The Plan page of the Organisation, for an Organisation Admin or its Billing Owner; Forbidden (one answer) for anyone else and while billing is not at the Organisation. */
export async function organisationPlanView(person: { personId: string; key?: unknown }, organisationId: string, now = new Date()): Promise<OrganisationPlanView> {
  if (person.key) throw new Forbidden(NOT_SHOWN);
  await assertNotMadeUp({ personId: person.personId }, "do that in a Showcase");
  if (!(await billingAtOrganisationOn())) throw new Forbidden(NOT_SHOWN);
  // An account an Installation Admin blocked sees no plan (the Organisation Block is checked with the role below).
  if (await personBlocked(person.personId)) throw new Forbidden(NOT_SHOWN);
  if (typeof organisationId !== "string" || !UUID.test(organisationId)) throw new Forbidden(NOT_SHOWN);
  const { data: org, error } = await db().from("organisations").select("id, name, implicit").eq("id", organisationId).maybeSingle();
  if (error) throw new Error("The plan could not be read.");
  if (!org || org.implicit) throw new Forbidden(NOT_SHOWN);
  const [admin, holder] = await Promise.all([isAdminHoldingRole(person.personId, organisationId), effectiveBillingOwnerOf(organisationId)]);
  const isBillingOwner = holder === person.personId && (await holdsRole(organisationId, person.personId));
  if (!admin && !isBillingOwner) throw new Forbidden(NOT_SHOWN);
  const hosted = cloudEnabled() && cloudUrl() !== null;
  const plan = hosted ? await boughtPlanOf(organisationId, admin, now) : null;
  const { data: p } = holder ? await db().from("profiles").select("name").eq("id", holder).maybeSingle() : { data: null };
  const [workspaces, people, guests] = admin ? await Promise.all([resolveWorkspaceAllowance(organisationId, now), resolvePeopleAllowance(organisationId, now), resolveGuestAllowance(organisationId, now)]) : [null, null, null];
  return {
    organisation: { id: organisationId, name: String(org.name ?? "") },
    // A Billing Owner who is not an Admin sees the Plan's name and a coming change, not the Metric Pool.
    plan: admin || !plan ? plan : { ...plan, pool: null, workspaces: null, people: null, guests: null },
    allowances: admin ? { workspaces, people, guests } : null,
    pool: admin && plan?.pool && plan.pool.used !== null ? { metrics: plan.pool.metrics, used: plan.pool.used } : null,
    billingOwner: holder ? { id: holder, name: (p?.name as string | null | undefined) || "Someone" } : null,
    isAdmin: admin, isBillingOwner, hosted,
    mayChangePlan: hosted && admin,
    mayCancel: hosted && admin && plan !== null,
    mayOpenBilling: hosted,
  };
}

/** What the Workspace's own Plan page shows once billing is at the Organisation: who the Billing Owner is and whether this person may go to the Organisation's page. Null while the switch is off or for the implicit Organisation (those keep today's page). */
export type WorkspacePlanAtOrganisation = { organisationId: string; billingOwnerName: string | null; organisationAdmin: boolean };

/** The read-only view of a Workspace's Plan page for an Owner or Admin of that Workspace. Names only who pays, which the page showed before. */
export async function workspacePlanAtOrganisation(actor: { personId: string; workspaceId: string; role: string; key?: unknown }): Promise<WorkspacePlanAtOrganisation | null> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin") || actor.workspaceId === DEMO_WORKSPACE_ID) return null;
  if (!(await billingAtOrganisationOn())) return null;
  const { data: w, error } = await db().from("workspaces").select("organisation_id, organisations(implicit)").eq("id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The plan could not be read.");
  const o = (w as unknown as { organisation_id: string; organisations: { implicit: boolean } | null } | null);
  if (!o || o.organisations?.implicit !== false) return null;
  const [holder, admin] = await Promise.all([effectiveBillingOwnerOf(o.organisation_id), isAdminHoldingRole(actor.personId, o.organisation_id)]);
  const { data: p } = holder ? await db().from("profiles").select("name").eq("id", holder).maybeSingle() : { data: null };
  return { organisationId: o.organisation_id, billingOwnerName: holder ? ((p?.name as string | null | undefined) || "Someone") : null, organisationAdmin: admin };
}

/** What the rollback did. */
export type BillingRollback = { organisations: number; written: number; cleared: number };

/** Best-effort way back from Organisation billing (spec 0114a section 3), for an Installation Admin AFTER the switch ZIFFR_BILLING_AT_ORGANISATION is off:
 * for every Organisation (or the one named), writes its effective Billing Owner into `workspace_billing` of each Workspace of it where that person is an
 * Owner, and clears the stored Billing Owner of every other Workspace of it (an Owner there then needs an offer, as when nobody holds it). Open offers
 * in `workspace_billing` and `organisation_billing` are left as they are; so is every Organisation that is implicit and every Workspace of the demo.
 * Not automatic and not atomic: it can be run again, and it never invents a holder where the Organisation has none. */
export async function rollbackBillingToWorkspaces(actor: InstallationActor, opts: { organisationId?: string } = {}): Promise<BillingRollback> {
  const admin = await actingAdmin(actor, { fresh: true });
  if (await billingAtOrganisationOnFresh()) throw new Refused("Switch ZIFFR_BILLING_AT_ORGANISATION off first, then run the rollback.");
  let q = db().from("organisations").select("id").eq("implicit", false).order("id");
  if (opts.organisationId !== undefined) {
    if (typeof opts.organisationId !== "string" || !UUID.test(opts.organisationId)) throw new Refused("That Organisation was not found.");
    q = q.eq("id", opts.organisationId);
  }
  const { data: orgs, error } = await q;
  if (error) throw new Error("The Organisations could not be read.");
  let written = 0, cleared = 0;
  for (const o of orgs ?? []) {
    const holder = await effectiveBillingOwnerOf(o.id as string);
    const { data: ws, error: we } = await db().from("workspaces").select("id").eq("organisation_id", o.id as string).neq("id", DEMO_WORKSPACE_ID);
    if (we) throw new Error("The Workspaces could not be read.");
    for (const w of ws ?? []) {
      const id = w.id as string;
      const { data: m } = holder ? await db().from("memberships").select("role").eq("workspace_id", id).eq("user_id", holder).maybeSingle() : { data: null };
      if (holder && m?.role === "owner") {
        const { error: ue } = await db().from("workspace_billing").upsert({ workspace_id: id, billing_owner_id: holder }, { onConflict: "workspace_id" });
        if (ue) throw new Error("Billing could not be written back.");
        written++;
      } else {
        const { data: gone, error: ce } = await db().from("workspace_billing").update({ billing_owner_id: null }).eq("workspace_id", id).not("billing_owner_id", "is", null).select("workspace_id");
        if (ce) throw new Error("Billing could not be written back.");
        cleared += gone?.length ?? 0;
      }
    }
  }
  await recordInstallationEvent(actor.personId, "billing.rolled-back", `${admin.name}: ${written} written, ${cleared} cleared`);
  return { organisations: orgs?.length ?? 0, written, cleared };
}
