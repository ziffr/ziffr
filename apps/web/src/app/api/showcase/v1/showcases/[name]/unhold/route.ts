// POST /api/showcase/v1/showcases/{name}/unhold (spec 0102 decision 22): ends the hold and every pin, and applies the newest held Version
// once, through an ordinary apply, if one waits. No body. 200 with `{held, pinned, job}`; 409 while another job runs (the hold stays).
import { unholdShowcase } from "@ziffr/core/showcase-hold";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Ends a hold, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, _req, ctx) => showcaseJson(await unholdShowcase(actor, (await ctx.params).name)));
