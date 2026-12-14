// GET /api/cloud/v2/organisations/{id}/billing (spec 0114a, ticket #3033; GLOSSARY: Billing Owner, Organisation): who the Billing Owner of one
// Organisation is, for Ziffr Cloud's mails and the customer's address. Signed like every Cloud call; one id and one address per person and nothing
// about other members. 404, one answer, for an id Ziffr Cloud may not hold a Plan for (unknown, implicit, the demo's). No body, never cached.
import { cloudOrganisationBilling } from "@ziffr/core/cloud-handover";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

type Ctx = { params: Promise<{ id: string }> };

/** Reads the Organisation's Billing Owner and the person who holds billing in effect. */
export const GET = cloudRoute(async (caller, _body, _req, ctx: Ctx) => cloudJson(await cloudOrganisationBilling(caller, (await ctx.params).id)));
