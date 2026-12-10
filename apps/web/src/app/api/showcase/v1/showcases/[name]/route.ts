// GET /api/showcase/v1/showcases/{name} (spec 0101 decision 13; GLOSSARY: Showcase Partner): one Showcase of the Partner. A name
// that is not the Partner's, not there or not well formed gets the same 404; the core checks the name and never builds a filter from it.
import { getShowcaseWithQuota } from "@ziffr/core/showcase-api";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** One Showcase, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:read", async (actor, _req, ctx) => showcaseJson(await getShowcaseWithQuota(actor, (await ctx.params).name)));
