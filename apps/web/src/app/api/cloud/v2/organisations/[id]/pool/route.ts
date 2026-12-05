// GET and PUT /api/cloud/v2/organisations/{id}/pool (spec 0086 step 3, ticket #1962; GLOSSARY: Organisation, Metric): Ziffr Cloud reads and
// sets the Metric pool of one Organisation, numbers only. Signed like every Cloud call (cloud-route.ts), plain JSON of at most 4 KB checked
// with zod, the id checked against this Installation: 404, nothing written, for any other; 409 for the implicit Organisation.
import { z } from "zod";
import { getCloudOrganisationPool, setCloudOrganisationPool } from "@ziffr/core/organisation-pool";
import { POOL_MAX } from "@ziffr/core/workspace-limits";
import { cloudBody, cloudJson, cloudRoute } from "@/lib/cloud-route";

type Ctx = { params: Promise<{ id: string }> };

const Pool = z.object({ metrics: z.number().int().min(-1).max(POOL_MAX) }).strict();

/** The pool Ziffr Cloud set for the Organisation, and how much of it is used. */
export const GET = cloudRoute(async (caller, _body, _req, ctx: Ctx) => cloudJson(await getCloudOrganisationPool(caller, (await ctx.params).id)));

/** Sets or replaces the Organisation's pool and answers what is now set. */
export const PUT = cloudRoute(async (caller, body, _req, ctx: Ctx) => {
  const input = cloudBody(body, Pool);
  if (input instanceof Response) return input;
  return cloudJson(await setCloudOrganisationPool(caller, (await ctx.params).id, input.metrics));
});
