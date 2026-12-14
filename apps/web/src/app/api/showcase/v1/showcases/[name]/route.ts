// /api/showcase/v1/showcases/{name} (spec 0101 decisions 13, 16, 20 and 21; GLOSSARY: Showcase File, Showcase Partner).
// GET: one Showcase of the Partner, with the quota and its newest job. PUT: stores the Showcase File (a zip or JSON, at most 5 MB,
// read with a ceiling BEFORE anything looks at it) after the same checks as `check`; the same files again answer `unchanged`.
// PATCH: extends the expiry (decision 24). DELETE: queues the job that tears the Showcase down and deletes its record. A name that is not the Partner's, not there or not
// well formed gets the same 404; the core checks the name and never builds a filter from it.
import { extendShowcase } from "@ziffr/core/showcase-expiry";
import { getShowcaseWithQuota, SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { latestShowcaseJob, queueShowcaseJob, uploadShowcase } from "@ziffr/core/showcase-upload";
import { askFromHeaders, readBytesLimited, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

type Ctx = { params: Promise<{ name: string }> };

/** One Showcase, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute<Ctx>("showcase:read", async (actor, _req, ctx) => {
  const name = (await ctx.params).name;
  return showcaseJson({ ...(await getShowcaseWithQuota(actor, name)), job: await latestShowcaseJob(actor, name) });
});

/** Stores the Showcase File of one Showcase, with a Showcase Key that holds showcase:build. Header `x-showcase-digest`: the digest of the files, checked when sent; `x-showcase-source`: where it came from (JSON). */
export const PUT = showcaseRoute<Ctx>("showcase:build", async (actor, req, ctx) => {
  const name = (await ctx.params).name;
  const body = await readBytesLimited(req, SHOWCASE_BODY_BYTES);
  if (!body) return showcaseError(400, "body_too_big", "The bundle is larger than 5 MB.");
  // Where the file came from, as the pipeline states it: a Showcase linked to a repository takes a file only from that one.
  const ask = askFromHeaders(req);
  if (!ask.ok) return showcaseError(400, "bad_body", ask.message);
  const result = await uploadShowcase(actor, name, body, req.headers.get("content-type") ?? undefined, req.headers.get("x-showcase-digest"), ask.ask.source);
  if (!result.ok) return showcaseJson(result.check, 422);
  return showcaseJson({ status: result.status, digest: result.digest, workspaces: result.workspaces }, result.status === "stored" ? 201 : 200);
});

/** Tears the Showcase down and deletes it: queues the job, answers 202 with it. */
export const DELETE = showcaseRoute<Ctx>("showcase:build", async (actor, _req, ctx) => showcaseJson({ job: await queueShowcaseJob(actor, (await ctx.params).name, "delete") }, 202));

/** Extends the Showcase by `extendDays` (1 to 60, at most 180 days from its start), with a Showcase Key that holds showcase:build. Body: `{"extendDays": 30}`. */
export const PATCH = showcaseRoute<Ctx>("showcase:build", async (actor, req, ctx) => {
  const name = (await ctx.params).name;
  const body = await readBytesLimited(req, 1024);
  if (!body) return showcaseError(400, "body_too_big", "The body is larger than it may be.");
  let days: unknown;
  try { days = (JSON.parse(new TextDecoder().decode(body)) as { extendDays?: unknown }).extendDays; } catch { return showcaseError(400, "bad_body", "The body is JSON like {\"extendDays\": 30}."); }
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 60) return showcaseError(400, "bad_body", "extendDays is a whole number from 1 to 60.");
  return showcaseJson({ showcase: await extendShowcase(actor, name, days) });
});
