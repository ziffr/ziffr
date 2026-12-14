// POST /api/showcase/v1/auth/exchange (spec 0102 decision 26, ticket 8b; GLOSSARY: Showcase Trust): a GitHub Actions workflow sends
// {token, showcase, partner?} and gets {key, expiresAt, showcase}: a Showcase Key of 15 minutes for that one Showcase, showcase:build
// only. No Showcase Key comes with the call; the token is the proof. Off (a bare 404) unless the API and ZIFFR_SHOWCASE_OIDC are on.
// Every refusal is the same 401 with the same words, and nothing about the token is logged or answered.
import { connectingAddress } from "@ziffr/core/installation-address";
import { exchangeGithubToken, ShowcaseOidcOff, SHOWCASE_OIDC_REFUSED } from "@ziffr/core/showcase-oidc";
import { showcaseOidcIsOn } from "@ziffr/core/showcase-switch";
import { overTls, readJsonObject, showcaseError, showcaseJson } from "@/lib/showcase-api";
import { SITE_URL } from "@/lib/sign-in";

/** The most bytes of the request: a token of 8 KB and two names. */
const BODY_BYTES = 12 * 1024;

/** Exchanges the token. */
export async function POST(req: Request): Promise<Response> {
  const refuse = () => showcaseError(401, "unauthorized", SHOWCASE_OIDC_REFUSED);
  try {
    if (!(await showcaseOidcIsOn())) throw new ShowcaseOidcOff();
    if (!overTls(req)) return refuse();
    const read = await readJsonObject(req, BODY_BYTES, "12 KB");
    if ("response" in read) return refuse();
    // The audience is this server's address, exactly as the client asked GitHub for it.
    const made = await exchangeGithubToken({ token: read.body.token, partner: read.body.partner, showcase: read.body.showcase, audience: new URL(SITE_URL).origin, address: connectingAddress(req.headers) });
    return showcaseJson(made);
  } catch (e) {
    if (e instanceof ShowcaseOidcOff) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    return refuse();
  }
}
