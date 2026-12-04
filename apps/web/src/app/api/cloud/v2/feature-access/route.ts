// GET /api/cloud/v2/feature-access?after=<id>&limit=<n> (spec 0086 step 2, ticket #1961; GLOSSARY: Feature Access): what Ziffr Cloud
// set by Organisation, a page at a time by Organisation id, to reconcile. Signed like every Cloud call; keys, values and ids only.
import { z } from "zod";
import { cloudFeatureAccessByOrganisation } from "@ziffr/core/feature-access";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

const Query = z.object({ after: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

/** One page of what Ziffr Cloud set by Organisation. */
export const GET = cloudRoute(async (caller, _body, req) => {
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return cloudJson(await cloudFeatureAccessByOrganisation(caller, { after: q.after ?? null, limit: q.limit }));
});
