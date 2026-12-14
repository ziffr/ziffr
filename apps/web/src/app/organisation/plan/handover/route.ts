// POST /organisation/plan/handover (spec 0114a, ticket A5): hands an Organisation Admin, or the Billing Owner for billing, over to Ziffr Cloud with a version 2
// token (`organisationHandover`). The Organisation comes from the signed-in Workspace on the server, never from the browser; the core checks the person.
// Same page, fragment and Origin rules as /settings/size/handover below, whose header follows. It hands an Owner over to Ziffr Cloud to change or cancel the plan,
// or see billing and invoices. The core checks that they are an Owner of the Workspace, signed in as themselves, and signs a
// token that works for five minutes. The page opens Ziffr Cloud with the token in the address FRAGMENT (#handover=...),
// which a browser never sends to a server, so it never sits in a server log or a Referer, and never in a query string. Only from this app's own pages (the Origin), never cached.
// With `embed=1` (the Plan and billing page, ticket #2302) the same checks answer the frame's address as JSON instead:
// the page's script holds it in memory only. No CORS header, so no other origin can read it.
import { createHash } from "node:crypto";
import { Forbidden } from "@ziffr/core/actor";
import { handoverAddress } from "@ziffr/core/cloud-api";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";
import { organisationHandover } from "@ziffr/core/cloud-handover";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { currentActor, viewerId } from "@/lib/viewer";

const HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };

// The page's one script, allowed by its hash and nothing else. It follows the link the page also shows, so the page works
// without it. Replacing the entry keeps the token out of this page's own history.
const SCRIPT = `location.replace(document.getElementById("go").href);`;
const SCRIPT_HASH = createHash("sha256").update(SCRIPT).digest("base64");
const csp = () => `default-src 'none'; script-src 'sha256-${SCRIPT_HASH}'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;

/** Text for an HTML attribute. */
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** This app's own origins, as the middleware reads them. */
function ownOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const own = new Set([new URL(req.url).origin]);
  try { if (process.env.ZIFFR_SITE_URL) own.add(new URL(process.env.ZIFFR_SITE_URL).origin); } catch { /* a malformed setting adds nothing */ }
  return origin !== null && own.has(origin);
}

/** Builds the token and the page that posts it on. */
export async function POST(req: Request) {
  if (!ownOrigin(req)) return new Response("Not from this site.", { status: 403, headers: { "cache-control": "no-store" } });
  const form = await req.formData().catch(() => null);
  const to = form?.get("to");
  const purpose = to === "billing" || to === "cancel" ? to : "size";
  try {
    // The signed-in person themselves, never a Stand-in's Actor: billing is not something one acts on for another.
    const actor = await currentActor();
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    // The same gate as the page: with the Organisation screens off the route answers as if it did not exist (the core refuses too, on its own).
    if (!(await organisationAdminScreensOn(organisation.id))) return new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
    const { url, token } = await organisationHandover({ personId: await viewerId() }, organisation.id, purpose, { fromWorkspaceId: actor.workspaceId });
    if (form?.get("embed") === "1") {
      return Response.json({ src: handoverAddress({ url: `${url}?embed=1`, token }) }, { headers: { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" } });
    }
    const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Ziffr Cloud</title></head>
<body><p>Taking you to Ziffr Cloud…</p><p><a id="go" href="${attr(handoverAddress({ url, token }))}" rel="noreferrer">Continue</a></p>
<script>${SCRIPT}</script></body></html>`;
    return new Response(page, { status: 200, headers: { ...HEADERS, "content-security-policy": csp() } });
  } catch (e) {
    if (e instanceof Forbidden) return new Response(e.message === "Forbidden" ? "You cannot do that here." : e.message, { status: 403, headers: { "cache-control": "no-store" } });
    throw e;
  }
}
