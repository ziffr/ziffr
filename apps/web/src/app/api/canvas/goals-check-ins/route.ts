// GET /api/canvas/goals-check-ins?ids=1,2,3 or ?all=1 (GLOSSARY: Check-in status, Rating; spec 0124 section 6): who has checked in, read for the signed-in
// person only. The core starts from the Ratings this person sees and names only people they may see, so a hidden Rating or person is in no row. A GET, not a
// server action, for the same reason as /api/canvas/goals-overview: a widget must not wait for another.
import { checkInStatus } from "@ziffr/core/check-in-status";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasRead } from "@/lib/canvas-read";

/** The Check-in status of the Ratings named in `ids`, or of every Rating the person sees with `all=1`. */
export const GET = (req: Request) =>
  canvasRead(req, MANY_RATINGS_MAX, `ids must be up to ${MANY_RATINGS_MAX} whole numbers.`, (actor, ids, params) =>
    checkInStatus(actor, { metricIds: ids, ratingSource: params.get("all") === "1" ? "all" : null }));
