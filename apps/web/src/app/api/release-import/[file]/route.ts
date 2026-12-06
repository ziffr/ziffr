// An Import Link's address, /api/release-import/<secret>.csv (spec 0081, ticket #1713; GLOSSARY: Import Link): spreadsheets
// fetch it without signing in, so the secret in the path is the only credential. ee/release-lists checks it on every read,
// works out what its Recipient may see now, and counts the read towards its hourly limit. Unknown, stopped and ended links all
// answer the same 404, so the address tells nothing about a link that is gone. Nothing is cached by anyone but the reader.
import { readImportLink } from "@ziffr/ee-release-lists";

const PLAIN = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

/** The list's numbers as a CSV. */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const { file } = await params;
  const secret = /^([A-Za-z0-9_-]{43})\.csv$/.exec(file)?.[1];
  const res = secret ? await readImportLink(secret, req.headers.get("user-agent")) : ({ status: "not_found" } as const);
  if (res.status === "not_found") return new Response("Not found.", { status: 404, headers: PLAIN });
  if (res.status === "rate_limited") return new Response("Too many reads of this link; try again in an hour.", { status: 429, headers: { ...PLAIN, "retry-after": "3600" } });
  return new Response(res.csv, { status: 200, headers: { ...PLAIN, "content-type": "text/csv; charset=utf-8" } });
}
