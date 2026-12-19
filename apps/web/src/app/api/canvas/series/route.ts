// GET /api/canvas/series?ids=1,2,3 (ticket #125; GLOSSARY: Widget, Metric): more series for a dashboard, deck or
// canvas that is open, when someone places or picks a Metric the page did not send. A page sends only the series it
// draws, so this keeps what goes to a browser small. Signed-in people only (the proxy refuses others); the core
// answers only Metrics this person sees. A GET, not a server action: server actions run one after another, and a
// widget placed while another action is pending must not wait for its numbers.
import { canvasSeries, MAX_SERIES_REQUEST } from "@ziffr/core/access";
import { canvasRead } from "@/lib/canvas-read";

/** The series, Breakdowns, Target Series and Projections of the Metrics named in `ids` that the person sees. */
export const GET = (req: Request) =>
  canvasRead(req, MAX_SERIES_REQUEST, "ids must be up to 200 whole numbers.", (actor, ids) => canvasSeries(actor, ids));
