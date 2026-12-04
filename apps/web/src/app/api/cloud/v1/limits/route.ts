// GET /api/cloud/v1/limits?after=<id>&limit=<n> (spec 0029, ticket #267): the Workspaces whose limit Ziffr Cloud set,
// by id, a page at a time, for reconciling with its payments. The same numbers as one Workspace's, nothing more.
import { cloudLimits } from "@ziffr/core/cloud-api";
import { cloudJson, cloudPageQuery, cloudRoute } from "@/lib/cloud-route";

/** One page of Workspaces with a limit Ziffr Cloud set. */
export const GET = cloudRoute(async (caller, _body, req) => cloudJson(await cloudLimits(caller, cloudPageQuery(req))));
