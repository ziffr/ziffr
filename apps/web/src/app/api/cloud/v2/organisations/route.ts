// GET /api/cloud/v2/organisations?after=<id>&limit=<n> (spec 0086 step 2, ticket #1961): the Organisations by id, a page at a time,
// with their Workspace counts. Signed like every Cloud call (cloud-route.ts); an id, a name, a flag and a count, nothing from inside a Workspace.
import { z } from "zod";
import { cloudOrganisations } from "@ziffr/core/cloud-organisations";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

const Query = z.object({ after: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

/** One page of Organisations. */
export const GET = cloudRoute(async (caller, _body, req) => {
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return cloudJson(await cloudOrganisations(caller, { after: q.after ?? null, limit: q.limit }));
});
