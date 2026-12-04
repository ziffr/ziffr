// GET /api/cloud/v2/organisations/{id} (spec 0086 step 2, ticket #1961): one Organisation's numbers for Ziffr Cloud. Signed like
// every Cloud call; the id is checked against this Installation, and an unknown one says only `exists: false`.
import { cloudOrganisation } from "@ziffr/core/cloud-organisations";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

type Ctx = { params: Promise<{ id: string }> };

/** Reads one Organisation's numbers. */
export const GET = cloudRoute(async (caller, _body, _req, ctx: Ctx) => cloudJson(await cloudOrganisation(caller, (await ctx.params).id)));
