// This app's own origins (GLOSSARY: none): which sites a form post may come from. Shared by the middleware and by routes
// that must not be started from another site.

/** The origin the request reached, and the public one (ZIFFR_SITE_URL) when a proxy is in front. */
export function ownOrigins(requestOrigin: string): Set<string> {
  const own = new Set([requestOrigin]);
  try {
    if (process.env.ZIFFR_SITE_URL) own.add(new URL(process.env.ZIFFR_SITE_URL).origin);
  } catch {
    // A malformed setting adds nothing.
  }
  return own;
}

/** A 403 when a form post was not started from this site's own page (another site, or a sibling subdomain), else null. */
export function refuseOtherSites(req: Request, headers: Record<string, string>): Response | null {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if ((origin !== null && !ownOrigins(new URL(req.url).origin).has(origin)) || (site && site !== "same-origin")) return new Response("Not from this site.", { status: 403, headers });
  return null;
}
