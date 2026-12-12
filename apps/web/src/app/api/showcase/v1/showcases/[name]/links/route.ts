// POST /api/showcase/v1/showcases/{name}/links (spec 0101 ticket 10, decision 35): a one-time sign-in link, valid ten minutes, for a made-up
// person of the Showcase File. Takes {person, workspace?}; answers {url}. The link is the answer and is kept only as a hash.
import { makePartnerLink } from "@ziffr/core/showcase-word-api";
import { readJsonObject, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Makes the link, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, req, ctx) => {
  const read = await readJsonObject(req, 2048, "2 KB");
  if ("response" in read) return read.response;
  const b = read.body;
  return showcaseJson(await makePartnerLink(actor, (await ctx.params).name, { person: b.person, workspace: b.workspace }), 201);
});
