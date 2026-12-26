// A partner reading its Partner Leads (GLOSSARY: Partner Lead, Feature Access, Organisation). Visibility: a sign-up date and
// whether it pays, nothing of the other Organisation; only for an Organisation Admin of the partner's own Organisation.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures } from "@ziffr/core/feature-access";
import type { PartnerLead } from "@ziffr/core/partner-leads";

/** The leads of the partner's Organisation, newest first, and when Ziffr Cloud last sent them (null before the first). */
export async function partnerLeads(actor: Actor): Promise<{ leads: PartnerLead[]; updatedAt: string | null }> {
  if (actor.key) throw new Forbidden("Partner Leads are read in the app.");
  await assertPartnerFeatures(actor);
  const ws = await db().from("workspaces").select("organisation_id").eq("id", actor.workspaceId).maybeSingle();
  if (ws.error) throw new Error("The Partner Leads could not be read.");
  if (!ws.data) throw new Forbidden("Only an Organisation Admin may read Partner Leads.");
  const organisationId = ws.data.organisation_id as string;
  const [admin, list] = await Promise.all([
    db().from("organisation_admins").select("person_id").eq("organisation_id", organisationId).eq("person_id", actor.personId).maybeSingle(),
    db().from("organisation_partner_leads").select("leads, updated_at").eq("organisation_id", organisationId).maybeSingle(),
  ]);
  if (admin.error || list.error) throw new Error("The Partner Leads could not be read.");
  if (!admin.data) throw new Forbidden("Only an Organisation Admin may read Partner Leads.");
  const leads = ((list.data?.leads ?? []) as PartnerLead[]).map((l) => ({ signedUpOn: l.signedUpOn, paying: l.paying }));
  return { leads: leads.sort((a, b) => b.signedUpOn.localeCompare(a.signedUpOn)), updatedAt: (list.data?.updated_at as string | undefined) ?? null };
}
