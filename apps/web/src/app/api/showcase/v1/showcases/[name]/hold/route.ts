// POST /api/showcase/v1/showcases/{name}/hold (spec 0102 decision 22): holds the Showcase as it is. Files pushed meanwhile are checked and
// kept as one held Version, not built. No body. 200 with `{held, pinned, job}`.
import { holdShowcase } from "@ziffr/core/showcase-hold";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Holds a Showcase, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, _req, ctx) => showcaseJson(await holdShowcase(actor, (await ctx.params).name)));
