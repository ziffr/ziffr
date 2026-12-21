// GET /api/canvas/goals?q=[{"kind":"goals-overview","query":"all=1"},...] (GLOSSARY: Goals overview, What changed, Below target, Check-in status, Then and now, Goals
// heatmap, Rating; spec 0124): the answers of every Goals widget a dashboard shows, in one request, read for the signed-in person only. The core starts each widget
// from the Ratings this person sees (as the single routes next to it do) and makes the reads they share once, so a dashboard of six widgets asks the database for
// the visibility of its Ratings once, not six times. A GET for the same reason as /api/canvas/series.
import { goalsBatch } from "@ziffr/core/goals-batch";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasBatchRead } from "@/lib/canvas-read";

/** One answer per ask, in the order asked: the facts, or `{ error }` for an ask that was refused or failed. */
export const GET = (req: Request) => canvasBatchRead(req, MANY_RATINGS_MAX, (actor, asks) => goalsBatch(actor, asks));
