// The address of a Spreadsheet Link (spec 0092): answers CSV to whoever holds the secret in it. GET only, no cookie or
// session, and nothing about the caller is read or kept; the core decides what the file holds.
import { readSpreadsheetLink } from "@ziffr/core/spreadsheet-links";

export const dynamic = "force-dynamic";

// The address is the secret: nothing may cache it, pass it on as a referrer or list it.
const HEADERS = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex",
};

const say = (words: string, status: number, more: Record<string, string> = {}) => new Response(words, { status, headers: { ...HEADERS, ...more } });

/** The CSV of one link. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const secret = /^([A-Za-z0-9_-]{43})\.csv$/.exec((await params).file)?.[1];
  if (!secret) return say("Not found.", 404);
  try {
    const read = await readSpreadsheetLink(secret);
    if (read.status === "not_found") return say("Not found.", 404);
    if (read.status === "rate_limited") return say("Too many reads of this link; try again in an hour.", 429, { "retry-after": "3600" });
    return new Response(read.csv, { headers: { ...HEADERS, "content-type": "text/csv; charset=utf-8" } });
  } catch (e) {
    // A check that could not be made refuses the read. The address is never logged.
    console.error("A Spreadsheet Link could not be read:", e instanceof Error ? e.message : "unknown");
    return say("Try again in a moment.", 503);
  }
}
