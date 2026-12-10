// POST /api/showcase/v1/showcases/{name}/reset (spec 0101 decision 20): queues the one destructive repeat, a build again from nothing. 202 with the job.
import { queueShowcaseJob } from "@ziffr/core/showcase-upload";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Queues a reset, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, _req, ctx) => showcaseJson({ job: await queueShowcaseJob(actor, (await ctx.params).name, "reset") }, 202));
