"use client";
// The cohort mark of a View Design (GLOSSARY: Cohort Grid, Breakdown; spec 0117, chart 6): one Metric's Breakdown whose rows are start
// periods, as a grid of start period (rows) by periods since start (columns). The cells, the shares and every word are worked out by
// the core (cohort-figures.ts, cohort-words.ts); this file only turns them into boxes from Theme tokens, so a widget, a Snapshot and a
// View Link show the same grid. Nothing is told by colour alone: every cell writes its value (and, after the first, its share of the
// row's first value); lightness means only "higher". A blank cell is an empty outline, never a 0; a cell of a period still running is
// dashed and says so. The grid is the one chart wider than a phone: it scrolls sideways INSIDE its own card with the start period fixed
// at the left, cells at least 44 px, and nothing is only on hover. VISIBILITY: it reads only the Breakdown of the widget's own Metric
// that the core gave this viewer (`data.breakdowns`).
import { cohortFigures } from "@ziffr/core/cohort-figures";
import { cohortWords } from "@ziffr/core/cohort-words";
import { formatValue } from "@ziffr/core/format";
import { periodLabel } from "@ziffr/core/periods";
import type { DesignValues } from "./design-view";

// Five steps of the data tone mixed with the card's paper, so the scale follows the Theme and the written value stays readable on all.
const STEP_SHARE = [6, 18, 30, 42, 54];
const fill = (step: number) => `color-mix(in oklab, var(--chart-1) ${STEP_SHARE[step]}%, var(--card))`;

/** A Metric's Breakdown of start periods as a grid, or the plain lines saying what shape of Breakdown it needs. */
export function CohortMark({ v }: { v: DesignValues }) {
  const { m, data } = v;
  const label = (start: string) => periodLabel(start, m.period, data.yearStart, true);
  const figures = cohortFigures({ name: m.name, span: m.period, yearStart: data.yearStart, unit: m.unit ?? "", byPeriod: data.breakdowns[m.id] ?? {}, today: data.today, label });
  const write = (x: number) => formatValue(m, x, data.numberStyle);
  const words = cohortWords(figures, m.name, write, label);
  if (!figures.ok || !words.ok) {
    return (
      <div className="widget-text-xs mt-0.5 flex flex-col gap-0.5 text-muted-foreground">
        {(words.ok ? [] : words.lines).map((l) => <p key={l}>{l}</p>)}
        <p>{words.needs}</p>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-[0.5em]">
      {/* One picture with its text alternative: every start period and cell is in it. The scroll box is the card's own, never the page's. */}
      <div role="img" aria-label={words.alt} className="min-h-0 w-full max-w-full overflow-x-auto overscroll-x-contain" data-cohort-scroll>
        <table className="widget-text-xs border-separate border-spacing-[2px] text-center">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-[var(--card)] px-[0.5em] text-left font-medium text-muted-foreground">{words.since}</th>
              {Array.from({ length: figures.columns }, (_, k) => <th key={k} className="min-w-[52px] font-medium text-muted-foreground">{k}</th>)}
            </tr>
          </thead>
          <tbody>
            {figures.rows.map((r) => (
              <tr key={r.start}>
                <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-[var(--card)] px-[0.5em] text-left font-medium">{label(r.start)}</th>
                {r.cells.map((c, k) => (
                  <td key={k} data-cohort-cell={c.value === null ? (c.notYet ? "later" : "blank") : c.running ? "running" : "value"} className={`h-11 min-h-11 min-w-[52px] rounded-sm px-[0.3em] align-middle ${c.value === null ? (c.notYet ? "" : "border border-dashed border-[var(--muted-foreground)]") : c.running ? "border-2 border-dashed border-[var(--foreground)]" : ""}`} style={c.step === null ? undefined : { background: fill(c.step), color: "var(--foreground)" }}>
                    {c.value === null ? (c.notYet ? null : <span className="text-muted-foreground" aria-hidden>–</span>) : (
                      <>
                        <span className="fig block font-medium">{write(c.value)}</span>
                        {c.share !== null && k > 0 && <span className="block text-muted-foreground">{`${Math.round(c.share * 100)} %`}</span>}
                        {c.running && <span className="block text-muted-foreground">running</span>}
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="widget-text-xs flex flex-col gap-0.5 text-muted-foreground">
        {figures.columns > 3 && <p>Swipe for later periods.</p>}
        {words.notes.map((n) => <p key={n}>{n}</p>)}
        <p>{words.needs}</p>
      </div>
    </div>
  );
}
