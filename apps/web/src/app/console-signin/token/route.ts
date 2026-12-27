// POST /console-signin/token (GLOSSARY: Console Sign-in): the console on this server trades a one-time code for who the
// person is. No session: the shared secret in the Authorization header is the authority, so no browser can use it. The
// answer carries an address and a role, nothing of any Workspace.
import { consoleSignIn, exchangeConsoleCode } from "@ziffr/core/console-signin";
import { readLimited } from "@/lib/limited-body";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/** Answers who a code stood for, or refuses without saying why. */
export async function POST(req: Request) {
  if (!consoleSignIn()) return new Response("Not found.", { status: 404, headers });
  const body = await readLimited(req, 2048);
  const form = new URLSearchParams(body ?? "");
  const secret = /^Bearer (.{1,500})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  const person = await exchangeConsoleCode({ secret, code: form.get("code"), verifier: form.get("code_verifier") });
  return person ? Response.json(person, { headers }) : Response.json({ error: "invalid_grant" }, { status: 400, headers });
}
