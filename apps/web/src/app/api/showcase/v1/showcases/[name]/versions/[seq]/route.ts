// GET /api/showcase/v1/showcases/{name}/versions/{seq} (spec 0102 decision 18): one Version with its plan (what the file builds, as
// data). Only the Partner's own people; a number that is not one, or not there, is the same 404 as another Partner's Showcase.
import { getShowcaseVersion } from "@ziffr/core/showcase-versions";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** One Version, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute<{ params: Promise<{ name: string; seq: string }> }>("showcase:read", async (actor, _req, ctx) => {
  const { name, seq } = await ctx.params;
  return showcaseJson({ version: await getShowcaseVersion(actor, name, seq) });
});
