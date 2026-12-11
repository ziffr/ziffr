// POST /api/showcase/v1/showcases/{name}/apply (spec 0101 decisions 19-21): queues the build from the stored file. 202 with the job;
// 409 while another job of this Showcase is not finished. Nothing is read from the request: the build is what the stored file says.
import { queueShowcaseJob } from "@ziffr/core/showcase-upload";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Queues an apply, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, _req, ctx) => showcaseJson({ job: await queueShowcaseJob(actor, (await ctx.params).name, "apply") }, 202));
