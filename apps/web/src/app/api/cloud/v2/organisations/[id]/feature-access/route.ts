// GET and PUT /api/cloud/v2/organisations/{id}/feature-access (spec 0086 step 2, ticket #1961; GLOSSARY: Feature Access): Ziffr Cloud
// reads and sets the Size and overrides of one Organisation. Signed like every Cloud call (cloud-route.ts), plain JSON of at
// most 4 KB checked with zod (the shapes of an account's push), the id checked against this Installation: 404, nothing written, for any other.
import { getCloudFeatureOrganisation, setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { OrganisationAccess } from "@/lib/feature-access-schemas";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

type Ctx = { params: Promise<{ id: string }> };

/** What Ziffr Cloud set for the Organisation. */
export const GET = cloudRoute(async (caller, _body, _req, ctx: Ctx) => cloudJson(await getCloudFeatureOrganisation(caller, (await ctx.params).id)));

/** Sets the Organisation's Size and overrides, both replaced, and answers what is now set. */
export const PUT = cloudRoute(async (caller, body, _req, ctx: Ctx) => {
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return cloudJson({ error: { code: "invalid_request", message: "The body is not valid JSON." } }, 400); }
  const input = OrganisationAccess.parse(parsed);
  return cloudJson(await setCloudFeatureOrganisation(caller, (await ctx.params).id, input));
});
