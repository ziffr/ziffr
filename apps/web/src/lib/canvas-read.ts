// The shared front of the canvas read routes (GLOSSARY: Widget): GET /api/canvas/series and /api/canvas/goals-overview. Both answer one signed-in person from the
// core, which returns only what that person may see; this part refuses a request from another site, checks the shape of `ids` before the core is asked, asks the
// core with the person as the Actor, and maps a refusal to a plain 403. One copy, so a rule here is never fixed in one route and forgotten in the other.
import { NextResponse } from "next/server";
import { Forbidden } from "@ziffr/core/actor";
import type { Actor } from "@ziffr/core/actor";
import { currentActor } from "@/lib/viewer";

const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };

/** Answers a canvas GET: same-origin only, `ids` as at most `max` whole numbers (`tooMany` is the sentence when not), then `answer` with the person and the checked ids. */
// uncached: one read per canvas id, which differs per call
export async function canvasRead(
  req: Request,
  max: number,
  tooMany: string,
  answer: (actor: Actor, ids: number[], params: URLSearchParams) => Promise<unknown>,
): Promise<NextResponse> {
  // Only this app's own pages ask; another site cannot read the answer anyway (no CORS), and this says so early.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Not from this site." }, { status: 403, headers });
  const params = new URL(req.url).searchParams;
  // Whole numbers only and a short list: anything else is refused before the core is asked.
  const parts = (params.get("ids") ?? "").split(",").filter(Boolean);
  if (parts.length > max || !parts.every((p) => /^\d{1,12}$/.test(p))) return NextResponse.json({ error: tooMany }, { status: 400, headers });
  try {
    return NextResponse.json(await answer(await currentActor(), parts.map(Number), params), { headers });
  } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers });
    throw e;
  }
}
