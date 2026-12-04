// GET /api/cloud/v2/organisations?after=<id>&limit=<n> (spec 0086 step 2, ticket #1961): the Organisations by id, a page at a time,
// with their Workspace counts. Signed like every Cloud call (cloud-route.ts); an id, a name, a flag and a count, nothing from inside a Workspace.
import { cloudOrganisations } from "@ziffr/core/cloud-organisations";
import { cloudJson, cloudPageQuery, cloudRoute } from "@/lib/cloud-route";

/** One page of Organisations. */
export const GET = cloudRoute(async (caller, _body, req) => cloudJson(await cloudOrganisations(caller, cloudPageQuery(req))));
