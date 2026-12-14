// POST /api/showcase/v1/login (spec 0101 ticket 13, decision 35): `showcase login`. A one-time link, valid ten minutes, that opens the
// Partner's screen for the person the key stands for. Takes nothing; answers {url, expiresAt}. The token is in the address after the #
// sign, so no server log or referrer sees it, and is kept only as a hash. Needs a key with every scope and no one-Showcase limit.
import { makeOwnPartnerSignIn } from "@ziffr/core/showcase-partner-signin";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";
import { SITE_URL } from "@/lib/sign-in";

/** Makes the link. */
export const POST = showcaseRoute("showcase:build", async (actor) => {
  const link = await makeOwnPartnerSignIn(actor);
  return showcaseJson({ url: `${SITE_URL}/showcase/partner/enter#t=${link.token}`, expiresAt: link.expiresAt }, 201);
});
