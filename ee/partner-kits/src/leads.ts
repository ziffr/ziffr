// A partner reading its Partner Code and Partner Leads (GLOSSARY: Partner Code, Partner Lead, Feature Access, Organisation).
// Visibility: its own code, and per lead a sign-up date and whether it pays, nothing of the other Organisation; only for an Organisation Admin of the partner's own Organisation.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures } from "@ziffr/core/feature-access";
import type { PartnerLead } from "@ziffr/core/partner-leads";

/** The partner Organisation's own Partner Code (null before Ziffr Cloud sent one), its leads newest first, and when they were last sent. */
export async function partnerLeads(actor: Actor): Promise<{ code: string | null; leads: PartnerLead[]; updatedAt: string | null }> {
  if (actor.key) throw new Forbidden("Partner Leads are read in the app.");
  await assertPartnerFeatures(actor);
  const ws = await db().from("workspaces").select("organisation_id").eq("id", actor.workspaceId).maybeSingle();
  if (ws.error) throw new Error("The Partner Leads could not be read.");
  if (!ws.data) throw new Forbidden("Only an Organisation Admin may read Partner Leads.");
  const organisationId = ws.data.organisation_id as string;
  const [admin, list] = await Promise.all([
    db().from("organisation_admins").select("person_id").eq("organisation_id", organisationId).eq("person_id", actor.personId).maybeSingle(),
    db().from("organisation_partner_leads").select("partner_code, leads, updated_at").eq("organisation_id", organisationId).maybeSingle(),
  ]);
  if (admin.error || list.error) throw new Error("The Partner Leads could not be read.");
  if (!admin.data) throw new Forbidden("Only an Organisation Admin may read Partner Leads.");
  const leads = ((list.data?.leads ?? []) as PartnerLead[]).map((l) => ({ signedUpOn: l.signedUpOn, paying: l.paying }));
  return { code: (list.data?.partner_code as string | undefined) ?? null, leads: leads.sort((a, b) => b.signedUpOn.localeCompare(a.signedUpOn)), updatedAt: (list.data?.updated_at as string | undefined) ?? null };
}
