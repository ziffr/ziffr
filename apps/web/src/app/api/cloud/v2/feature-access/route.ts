// GET /api/cloud/v2/feature-access?after=<id>&limit=<n> (spec 0086 step 2, ticket #1961; GLOSSARY: Feature Access): what Ziffr Cloud
// set by Organisation, a page at a time by Organisation id, to reconcile. Signed like every Cloud call; keys, values and ids only.
import { cloudFeatureAccessByOrganisation } from "@ziffr/core/feature-access";
import { cloudJson, cloudPageQuery, cloudRoute } from "@/lib/cloud-route";

/** One page of what Ziffr Cloud set by Organisation. */
export const GET = cloudRoute(async (caller, _body, req) => cloudJson(await cloudFeatureAccessByOrganisation(caller, cloudPageQuery(req))));
