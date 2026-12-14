// POST /api/showcase/v1/showcases/{name}/verify (spec 0101 decision 19): queues the check that what stands is what the file says. 202 with the job.
import { queueShowcaseJob } from "@ziffr/core/showcase-upload";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Queues a verify, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, _req, ctx) => showcaseJson({ job: await queueShowcaseJob(actor, (await ctx.params).name, "verify") }, 202));
