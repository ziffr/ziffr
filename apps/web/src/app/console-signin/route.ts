// GET /console-signin (GLOSSARY: Console Sign-in): the console on this server sends a person here to be vouched for. The
// middleware sends anyone signed out to sign in and back. Where the person may, the browser goes on to the address the
// server's settings name, with a one-time code; otherwise a short page says why. Not found where it is not set up.
import { consoleSignIn, issueConsoleCode } from "@ziffr/core/console-signin";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { isDemo } from "@/lib/auth";
import { SECOND_FACTOR_PATH, signedInActor } from "@/lib/installation";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

// Fixed words only: nothing from the request is written into the page.
const page = (status: number, words: string, link?: { href: string; text: string }) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to the server page</title>` +
      `<body style="font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem; color-scheme: light dark"><h1 style="font-size: 1.25rem">Sign in to the server page</h1><p>${words}</p>` +
      (link ? `<p><a href="${link.href}" style="display: inline-block; padding: 10px 0">${link.text}</a></p>` : "") + "</body></html>",
    { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );

/** Sends a vouched person back to the console with a code. */
export async function GET(req: Request) {
  if (!consoleSignIn()) return new Response("Not found.", { status: 404, headers });
  const actor = (await isDemo()) ? null : await signedInActor();
  if (!actor) return page(403, "Sign in with your own account first.", { href: "/login", text: "Sign in" });
  const query = new URL(req.url).searchParams;
  const result = await issueConsoleCode(actor, { state: query.get("state"), codeChallenge: query.get("code_challenge") });
  if ("redirect" in result) return new Response(null, { status: 303, headers: { ...headers, Location: result.redirect } });
  if (result.refused === "not_allowed") return page(403, "Only an Owner or Admin of a Workspace on this server can sign in to the server page. The Workspace for Ziffr operations does not count: if you have no other one, create a new Workspace in Ziffr, then open the server page again.");
  if (result.refused === "second_factor") {
    return (await isInstallationAdmin(actor))
      ? page(403, "The server page needs your second factor. Give a code from your authenticator app, then open the server page again.", { href: SECOND_FACTOR_PATH, text: "Give a code" })
      : page(403, "The server page needs a second factor, which only the people who run this server can set up.");
  }
  if (result.refused === "locked") return page(403, "Too many wrong codes. Wait 15 minutes, then open the server page again.");
  return page(400, "This sign-in request is not complete. Open the server page and start again.");
}
