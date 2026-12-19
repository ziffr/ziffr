// GET /api/canvas/goals-then-now?ids=1,2,3 or ?all=1, plus &scale=<key> (GLOSSARY: Then and now, Rating; spec 0124): the facts a Then and now widget draws, read for
// the signed-in person only. The core starts from the Ratings this person sees and keeps those on the one Scale, so a hidden Rating is in no line, list or count.
// A GET, not a server action, for the same reason as /api/canvas/series: actions run one after another and a widget must not wait for another.
import { goalsThenNow } from "@ziffr/core/goals-then-now";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasRead } from "@/lib/canvas-read";

/** Then and now of the Ratings named in `ids`, or of every Rating the person sees with `all=1`, on the Scale `scale` (a key; the core checks its shape). */
export const GET = (req: Request) =>
  canvasRead(req, MANY_RATINGS_MAX, `ids must be up to ${MANY_RATINGS_MAX} whole numbers.`, (actor, ids, params) =>
    goalsThenNow(actor, { metricIds: ids, ratingSource: params.get("all") === "1" ? "all" : null, scaleKey: params.get("scale") }));
