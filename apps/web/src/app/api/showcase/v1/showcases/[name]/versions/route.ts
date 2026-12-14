// GET /api/showcase/v1/showcases/{name}/versions (spec 0102 decision 18): the Versions of one Showcase, newest first, with no plan
// and no file. Only the Partner's own people see them; any other name gets the same 404. Nothing is read from the request.
import { listShowcaseVersions } from "@ziffr/core/showcase-versions";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The Versions of a Showcase, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:read", async (actor, _req, ctx) => showcaseJson({ versions: await listShowcaseVersions(actor, (await ctx.params).name) }));
