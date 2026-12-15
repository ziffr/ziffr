// The questions about what changed (GLOSSARY: Analysis, Method, Takeaway; spec 0116, ticket 5, part 1): change point, after a date,
// bridge and top share. Each runner reads the Metrics the person may see, as the open core hands them over, and writes the Takeaway
// of its Method; the statistics and the wording of the Takeaway stay in the open Methods library.
import { ownPoints, one, refuse, rowsOf, shareOf, type Runner } from "@ziffr/core/method-picker-run";
import { afterDateTakeaway } from "@ziffr/core/methods/before-after";
import { bridgeTakeaway, type Part } from "@ziffr/core/methods/bridge";
import { changePointTakeaway } from "@ziffr/core/methods/change-point";
import { topShareTakeaway, type Row } from "@ziffr/core/methods/concentration";
import type { Span } from "@ziffr/core/periods";

// Why did it change?: the Breakdown rows of the last two periods as a bridge.
const bridge: Runner = (w, p) => {
  const m = one(p, "metric");
  const pts = ownPoints(w, m);
  const [was, now] = [rowsOf(w, m, pts.at(-2)?.period), rowsOf(w, m, pts.at(-1)?.period)];
  // Rows for both periods mean both periods have a value.
  if (!was || !now) return refuse("numbers-method-bridge", w, `${m.name} needs a Breakdown for its latest period and the one before.`);
  const labels = [...new Set([...was, ...now].map((r) => r.label))];
  const at = (rows: Row[], l: string) => rows.find((r) => r.label === l)?.value ?? null;
  const parts: Part[] = labels.map((label) => ({ label, before: at(was, label), after: at(now, label) }));
  return bridgeTakeaway(m.name, parts, m, w.ctx, { before: pts.at(-2)!.value, after: pts.at(-1)!.value });
};

/** The run code of the four questions about what changed, by entry id. */
export const CHANGED_RUNNERS = {
  /** Did something change, and when?: the change point. */
  "change-point": (w, p) => changePointTakeaway(one(p, "metric").name, ownPoints(w, one(p, "metric")), one(p, "metric").period as Span, one(p, "metric"), w.ctx),
  /** Did it work?: the periods after a day against the earlier trend. */
  "after-date": (w, p) => {
    const m = one(p, "metric");
    const beside = p.slots.beside?.[0];
    return afterDateTakeaway(m.name, ownPoints(w, m), m.period as Span, p.settings.date as string, m, w.ctx, beside && { name: beside.name, points: ownPoints(w, beside), unit: beside });
  },
  /** Why did it change?: the Breakdown rows of the last two periods as a bridge. */
  bridge,
  /** How much do the biggest rows make up?: the share of the top rows. */
  "top-share": (w, p) => shareOf("numbers-method-share", w, p, (name, rows) => topShareTakeaway(name, rows, p.settings.rows as number, w.ctx)),
} satisfies Record<string, Runner>;
