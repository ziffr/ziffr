// GET /api/showcase/v1/showcases/{name}/visits (spec 0101 ticket 10, decision 38): the Showcase's visit log, newest first, 90 days at most.
// A label, the time, the persona it started as and switched to, a count per area, a duration and a device class; no address, no browser string.
import { partnerVisits } from "@ziffr/core/showcase-word-api";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The visits, with a Showcase Key that holds showcase:words. */
export const GET = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:words", async (actor, _req, ctx) => showcaseJson({ visits: await partnerVisits(actor, (await ctx.params).name) }));
