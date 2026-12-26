// Storing a partner's Partner Leads, which Ziffr Cloud sends (GLOSSARY: Partner Lead, Organisation). Ziffr Cloud decides who
// is a partner, its Partner Code and which Organisations count; the Installation keeps the code and, per lead, only a date and whether it pays. Reading them is a
// paid feature (ee/partner-kits).
import type { CloudCaller } from "./cloud-api";
import { db } from "./db";
import { InvalidFeatureInput, knownOrganisation, refuseImplicitOrganisation } from "./feature-access";
import { recordServiceEvent } from "./installation-admins";
import { cleanPartnerCode } from "./partner-code-shape";

/** The most leads one partner holds. */
export const PARTNER_LEADS_MAX = 1000;
/** The largest body of the call that sends them; the Cloud API's usual 4 KB would hold about a hundred. */
export const PARTNER_LEADS_BODY_MAX = 65_536;

/** One lead as sent and stored: the day of sign-up and whether that Organisation pays. */
export type PartnerLead = { signedUpOn: string; paying: boolean };

const realDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

/** The leads of a call, or InvalidFeatureInput (400). Strict: a name or an id of the other Organisation is refused, not dropped. */
function checkLeads(input: unknown): PartnerLead[] {
  if (!Array.isArray(input) || input.length > PARTNER_LEADS_MAX) throw new InvalidFeatureInput(`leads is a list of at most ${PARTNER_LEADS_MAX}.`);
  return input.map((l: unknown) => {
    const o = (l ?? {}) as Record<string, unknown>;
    if (Object.keys(o).length !== 2 || !realDay(o.signedUpOn) || typeof o.paying !== "boolean") throw new InvalidFeatureInput("A lead is signedUpOn (a day) and paying (true or false), nothing else.");
    return { signedUpOn: o.signedUpOn, paying: o.paying };
  });
}

/** The partner's own code as sent: none, or a Partner Code. */
function checkCode(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  const code = cleanPartnerCode(input);
  if (!code) throw new InvalidFeatureInput("partnerCode is a Partner Code: 4 to 40 letters, digits and inner hyphens.");
  return code;
}

/** Ziffr Cloud replaces the leads and the Partner Code of a partner's Organisation; no leads and no code takes both away. 404 for an Organisation this
 * Installation does not hold, 409 for the implicit one. */
export async function setCloudPartnerLeads(_caller: CloudCaller, organisationId: string, input: unknown, partnerCode?: unknown): Promise<{ organisation: string; count: number }> {
  const leads = checkLeads(input);
  const code = checkCode(partnerCode);
  const id = await knownOrganisation(organisationId);
  await refuseImplicitOrganisation(id, "This Organisation cannot hold Partner Leads.");
  const { error } = leads.length || code
    ? await db().from("organisation_partner_leads").upsert({ organisation_id: id, leads, partner_code: code, updated_at: new Date().toISOString() })
    : await db().from("organisation_partner_leads").delete().eq("organisation_id", id);
  if (error) throw new Error("The Partner Leads could not be stored.");
  await recordServiceEvent("Ziffr Cloud", "partner_leads.set", id);
  return { organisation: id, count: leads.length };
}
