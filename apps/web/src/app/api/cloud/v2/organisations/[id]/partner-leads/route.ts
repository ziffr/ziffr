// PUT /api/cloud/v2/organisations/{id}/partner-leads (GLOSSARY: Partner Lead): Ziffr Cloud replaces what a partner's
// Organisation is told about the sign-ups through its Partner Code. Signed like every Cloud call (cloud-route.ts), plain JSON
// of at most 64 KB, checked here and in the core; a date and a yes or no per lead, nothing else is accepted.
import { z } from "zod";
import { PARTNER_LEADS_BODY_MAX, setCloudPartnerLeads } from "@ziffr/core/partner-leads";
import { cloudBody, cloudJson, cloudRoute } from "@/lib/cloud-route";

const Leads = z.object({ leads: z.array(z.unknown()) }).strict();
type Ctx = { params: Promise<{ id: string }> };

/** Replaces the partner's leads and answers how many are now held. */
export const PUT = cloudRoute(async (caller, body, _req, ctx: Ctx) => {
  const input = cloudBody(body, Leads);
  if (input instanceof Response) return input;
  return cloudJson(await setCloudPartnerLeads(caller, (await ctx.params).id, input.leads));
}, { maxBytes: PARTNER_LEADS_BODY_MAX });
