// Home's Goals by week card (GLOSSARY: Home, Goals heatmap, Pinned Metric): the newest weeks of the pinned weekly Goal and other weekly
// Goals the person may see, one row each with the heatmap's cells. Each row opens its Metric. It draws only what `keyNumbers` returned;
// names are untrusted and drawn as text.
import Link from "next/link";
import type { KeyWeeks } from "@ziffr/core/home-key-numbers";
import { HeatCellBox } from "@/views/heat-cell";

/** The newest weeks a phone's half-width card has room for. */
const PHONE_WEEKS = 5;
const CELL = "h-4 w-auto min-w-0 flex-1 rounded-[3px] text-[10px] sm:h-6 sm:w-5 sm:flex-none sm:rounded-md sm:text-xs";
const ROW = "flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2";

/** The card, filling its place in the grid. */
export function GoalWeeksCard({ weeks }: { weeks: KeyWeeks }) {
  const older = (i: number) => (i < weeks.columns.length - PHONE_WEEKS ? " max-sm:hidden" : "");
  return (
    <li className="stock flex min-w-0 flex-col justify-between gap-1 overflow-hidden rounded-[var(--radius-card)] p-3 sm:p-5" data-card="weeks">
      <h3 className="text-sm font-semibold">Goals by week</h3>
      <ul className="flex flex-col">
        {weeks.rows.map((r) => (
          <li key={r.id}>
            <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className={`${ROW} min-h-11 justify-center rounded-[var(--radius-control)] no-underline hover:bg-muted`}>
              <span title={r.name} className="line-clamp-1 min-w-0 text-[11px] font-medium break-words max-sm:break-all sm:line-clamp-2 sm:flex-1 sm:text-xs">{r.name}</span>
              <span className="flex min-w-0 gap-0.5 sm:shrink-0 sm:gap-0.5">
                {r.cells.map((cell, i) => <HeatCellBox key={weeks.columns[i].start} cell={cell} column={weeks.columns[i].label} className={CELL + older(i)} />)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="truncate text-[11px] leading-none text-muted-foreground">
        Last <span className="sm:hidden">{Math.min(PHONE_WEEKS, weeks.columns.length)}</span><span className="max-sm:hidden">{weeks.columns.length}</span> weeks
      </p>
    </li>
  );
}
