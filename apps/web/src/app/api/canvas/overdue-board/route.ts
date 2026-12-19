// GET /api/canvas/overdue-board?ids=1,2,3 or ?all=1 (GLOSSARY: Overdue board; spec 0126): the values that are late or due soon, read for the signed-in person only. The core starts from the
// Metrics this person sees and names only the people they may see, and the day is the Workspace's own, so nothing here comes from the browser but the ids.
import { overdueBoard } from "@ziffr/core/overdue-board";
import { BOARD_PICK_MAX } from "@ziffr/core/overdue-board-rules";
import { canvasRead } from "@/lib/canvas-read";

/** The Overdue board for the Metrics named in `ids`, or for every Metric the person sees with `all=1`. */
export const GET = (req: Request) =>
  canvasRead(req, BOARD_PICK_MAX, `ids must be up to ${BOARD_PICK_MAX} whole numbers.`, (actor, ids, params) => overdueBoard(actor, { metricIds: ids, metricSource: params.get("all") === "1" ? "all" : null }));
