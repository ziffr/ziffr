"use client";
// Peers in order of place (GLOSSARY: Peer standing, Takeaway; spec 0097, ticket 2): one row for each peer, best first, a bar from zero to its value, a line at the
// middle and the middle half shaded behind the bars. It draws the numbers the core's chart holds and no others. Nothing here is told apart by colour alone: each
// row says its place and its value in words, and the line and the shade are named under the chart. Plain rows (no chart library), so it reads on a phone.
import type { NumberStyle } from "@ziffr/core/number-style";
import type { RankedChart } from "@ziffr/core/result-chart";
import { written } from "./words";

/** English ordinal of a place: 1st, 2nd, 3rd, 4th, 11th, 21st. */
function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** The title of a ranked chart. */
export const rankedTitle = (c: RankedChart): string => `${c.unit.name}: each peer's place, with the middle${c.half ? " and the middle half" : ""}`;

/** Peers by place: see the file's header. */
export function RankedView({ chart: c, style }: { chart: RankedChart; style: NumberStyle }) {
  const all = [...c.rows.map((r) => r.value), c.middle, ...(c.half ? [c.half.lo, c.half.hi] : [])];
  // The bars start at zero (or at the lowest value below it), so a bar's length is its value and not a piece of it.
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const span = hi - lo || 1;
  const at = (v: number) => `${(((v - lo) / span) * 100).toFixed(2)}%`;
  const zero = (0 - lo) / span;
  const text = (v: number) => written(c.unit, v, all, style);
  return (
    <div data-chart="ranked">
      <ul className="m-0 list-none space-y-1.5 p-0 text-sm">
        {c.rows.map((r, i) => {
          const from = Math.min(zero, (r.value - lo) / span);
          const to = Math.max(zero, (r.value - lo) / span);
          return (
            <li key={i} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-center gap-2" data-label={r.label} data-value={r.value} data-place={r.place}>
              <span dir="auto" className="break-words text-xs">
                <span className="text-muted-foreground">{ordinal(r.place)}</span> {r.label}
              </span>
              <span className="relative block h-3 rounded-sm bg-[var(--target-band)]" aria-hidden>
                {c.half && <span className="absolute inset-y-[-3px] bg-[var(--chart-1)] opacity-15" style={{ left: at(c.half.lo), width: `${(((c.half.hi - c.half.lo) / span) * 100).toFixed(2)}%` }} data-part="half" />}
                <span className="absolute inset-y-0 rounded-sm border border-[var(--chart-1)] bg-[var(--chart-1)]" style={{ left: `${(from * 100).toFixed(2)}%`, width: `${((to - from) * 100).toFixed(2)}%` }} />
                <span className="absolute inset-y-[-3px] w-0.5 bg-[var(--foreground)]" style={{ left: at(c.middle) }} data-part="middle" />
              </span>
              <span className="fig text-xs">{text(r.value)}</span>
            </li>
          );
        })}
      </ul>
      <p className="m-0 mt-2 text-xs text-muted-foreground">
        The dark line is the middle ({text(c.middle)}).{c.half ? ` The shaded stretch is the middle half, ${text(c.half.lo)} to ${text(c.half.hi)}.` : ""}
      </p>
    </div>
  );
}
