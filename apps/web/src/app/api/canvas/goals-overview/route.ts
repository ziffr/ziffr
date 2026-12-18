// GET /api/canvas/goals-overview?ids=1,2,3 or ?all=1 (GLOSSARY: Goals overview, Rating; spec 0124): the roll-up a Goals overview widget draws, read for
// the signed-in person only. The core starts from the Ratings this person sees, so a hidden Rating is in no row, count or total. A GET, not a server
// action, for the same reason as /api/canvas/series: actions run one after another and a widget must not wait for another.
import { NextResponse } from "next/server";
import { Forbidden } from "@ziffr/core/actor";
import { goalsOverview } from "@ziffr/core/goals-overview";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { currentActor } from "@/lib/viewer";

const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };

/** The Goals overview of the Ratings named in `ids`, or of every Rating the person sees with `all=1`. */
export async function GET(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Not from this site." }, { status: 403, headers });
  const params = new URL(req.url).searchParams;
  const parts = (params.get("ids") ?? "").split(",").filter(Boolean);
  // Whole numbers only and a short list: anything else is refused before the core is asked.
  if (parts.length > MANY_RATINGS_MAX || !parts.every((p) => /^\d{1,12}$/.test(p))) return NextResponse.json({ error: `ids must be up to ${MANY_RATINGS_MAX} whole numbers.` }, { status: 400, headers });
  try {
    return NextResponse.json(await goalsOverview(await currentActor(), { metricIds: parts.map(Number), ratingSource: params.get("all") === "1" ? "all" : null }), { headers });
  } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers });
    throw e;
  }
}
