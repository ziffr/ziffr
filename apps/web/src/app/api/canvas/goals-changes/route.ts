// GET /api/canvas/goals-changes?ids=1,2,3 or ?all=1 (GLOSSARY: What changed, Rating; spec 0124): the Goals that moved, a What changed widget draws, read for
// the signed-in person only. The core starts from the Ratings this person sees, so a hidden Rating is in no row or count, and a note is read as they may see it.
import { goalsChanges } from "@ziffr/core/goals-changes";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasRead } from "@/lib/canvas-read";

/** What changed among the Ratings named in `ids`, or among every Rating the person sees with `all=1`. */
export const GET = (req: Request) =>
  canvasRead(req, MANY_RATINGS_MAX, `ids must be up to ${MANY_RATINGS_MAX} whole numbers.`, (actor, ids, params) =>
    goalsChanges(actor, { metricIds: ids, ratingSource: params.get("all") === "1" ? "all" : null }));
