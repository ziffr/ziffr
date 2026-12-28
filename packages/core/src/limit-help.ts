// Who can do something about a Workspace Limit (GLOSSARY: Plan, Billing Owner, Organisation Admin; specs 0029, 0081 and
// 0114a). Only Owners and Admins read who pays; anybody else is told to ask an Owner and learns no name.
import type { Actor } from "./actor";
import { billingOwnerName } from "./billing-owner";
import { cloudEnabled } from "./cloud-api";
import { db } from "./db";
import type { LimitHelp } from "./limit-words";
import { workspacePlanAtOrganisation } from "./organisation-plan";

/** The way out of a limit for this person. Without Ziffr Cloud there is no plan to sell: the limit is the Installation's. */
export async function limitHelp(actor: Actor): Promise<LimitHelp> {
  if (!cloudEnabled()) return { seePlans: false, ask: "Ask whoever runs this Ziffr to raise the limit." };
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) return { seePlans: false, ask: "Ask an Owner to change the plan." };
  const atOrganisation = await workspacePlanAtOrganisation(actor);
  if (atOrganisation) return { seePlans: true, ask: atOrganisation.organisationAdmin ? null : "An Organisation Admin can change the plan." };
  const [{ data, error }, payer] = await Promise.all([
    db().from("workspace_billing").select("billing_owner_id").eq("workspace_id", actor.workspaceId).maybeSingle(), billingOwnerName(actor),
  ]);
  if (error) throw new Error("Billing could not be read.");
  if (payer && data?.billing_owner_id === actor.personId) return { seePlans: true, ask: null };
  return { seePlans: true, ask: payer ? `${payer}, the Billing Owner, can change the plan.` : actor.role === "owner" ? null : "An Owner can change the plan." };
}
