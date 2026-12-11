// DELETE /api/showcase/v1/showcases/{name}/words/{id} (spec 0101 ticket 10, decision 37): revokes a word; the visits it opened end on their
// next request. A word of another Showcase, or none, is the same 404.
import { revokePartnerWord } from "@ziffr/core/showcase-word-api";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Revokes the word, with a Showcase Key that holds showcase:words. */
export const DELETE = showcaseRoute<{ params: Promise<{ name: string; id: string }> }>("showcase:words", async (actor, _req, ctx) => {
  const { name, id } = await ctx.params;
  await revokePartnerWord(actor, name, id);
  return showcaseJson({ revoked: true });
});
