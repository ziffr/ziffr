// /api/showcase/v1/jobs/{id} (spec 0101 decisions 13 and 19): GET shows one job of the Partner with exact progress; DELETE cancels it
// (the job route then tears down what it built). Another Partner's job, none and a badly written id are the same 404.
import { cancelShowcaseJob, getShowcaseJob } from "@ziffr/core/showcase-upload";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

type Ctx = { params: Promise<{ id: string }> };

/** One job, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute<Ctx>("showcase:read", async (actor, _req, ctx) => showcaseJson({ job: await getShowcaseJob(actor, (await ctx.params).id) }));

/** Cancels a job, with a Showcase Key that holds showcase:build. */
export const DELETE = showcaseRoute<Ctx>("showcase:build", async (actor, _req, ctx) => showcaseJson({ job: await cancelShowcaseJob(actor, (await ctx.params).id) }));
