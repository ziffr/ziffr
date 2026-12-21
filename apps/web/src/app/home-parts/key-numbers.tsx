// Home's "Key numbers" (GLOSSARY: Home, Pinned Metric, Metric Owner, Target Range, Rating, Scale): up to six large cards, each a
// Metric's latest value, how it stands against its target, the change and the picture that fits it (trend line, bars, gauge or the
// Scale of a Rating), or Goals by week. It draws only
// what the core's `keyNumbers` returned; nothing here decides who may see what. Three across on a wide screen, two on a
// phone, where the status chip and the target line give their room to the figure.
import Link from "next/link";
import type { KeyNumber, KeyNumbers } from "@ziffr/core/home-key-numbers";
import { formatChange, formatValue, targetLabel, targetStatus } from "@ziffr/core/format";
import { RATING_TARGET_VERDICT_WORDS } from "@ziffr/core/rating-target";
import type { NumberStyle } from "@ziffr/core/number-style";
import { LinkPressed } from "@/components/link-pressed";
import { cn } from "@/lib/utils";
import { GoalWeeksCard } from "./goal-weeks";
import { KeyPicture } from "./key-picture";

/** The target in words: "Target 130,000 € or more", or null without one. */
function targetLine(r: KeyNumber, style: NumberStyle): string | null {
  const word = (v: number) => formatValue(r, v, style);
  if (r.rating) return r.rating.target && `Target: ${r.rating.target.words}`;
  if (r.target_min === null && r.target_max === null) return null;
  if (r.target_max === null) return `Target ${word(r.target_min!)} or more`;
  if (r.target_min === null) return `Target ${word(r.target_max)} or less`;
  return `Target ${r.targetWords}`;
}

/** The figure without its unit, which stands beside it smaller. */
function figureOf(r: KeyNumber, style: NumberStyle): string {
  if (r.rating) return r.valueWords;
  return r.value === null ? "–" : formatValue({ unit: "", unit_position: r.unit_position, decimals: r.decimals }, r.value, style);
}

/** How many figure widths a number and its unit take. */
function figureLength(r: KeyNumber, style: NumberStyle): number {
  return figureOf(r, style).length + (r.value === null ? 0 : (r.unit ?? "").trim().length * 0.6);
}

function KeyCard({ r, numberStyle, length }: { r: KeyNumber; numberStyle: NumberStyle; length: number }) {
  const status = r.rating ? r.rating.verdict : targetStatus(r, r.value);
  const label = r.rating ? (r.rating.verdict && RATING_TARGET_VERDICT_WORDS[r.rating.verdict]) : status ? targetLabel(r.polarity, status as NonNullable<ReturnType<typeof targetStatus>>) : null;
  const off = status !== null && status !== "on" && status !== "met";
  const figure = figureOf(r, numberStyle);
  const unit = r.value === null || r.rating ? "" : (r.unit ?? "").trim();
  const prefix = r.unit_position === "before";
  const change = r.change === null || !r.previousWords ? null : `${formatChange(r.change * 100, numberStyle)} on ${r.previousWords}`;
  const target = targetLine(r, numberStyle);
  const unitEl = unit && <span className="text-[0.5em] font-medium text-muted-foreground">{unit}</span>;
  return (
    <li className="stock group relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] [container-type:inline-size] hover:bg-muted">
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3 pb-2 sm:gap-2 sm:p-5 sm:pb-3">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="line-clamp-2 min-w-0 text-sm font-semibold no-underline [overflow-wrap:anywhere] after:absolute after:inset-0 group-hover:underline">{r.name}<LinkPressed /></Link>
          {label && (
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap max-sm:hidden", off ? "bg-[color-mix(in_oklab,var(--destructive)_12%,transparent)] text-destructive" : "bg-[color-mix(in_oklab,var(--good)_12%,transparent)] text-[var(--good)]")}>{label}</span>
          )}
        </div>
        <div className="fig flex items-baseline gap-1 leading-none font-semibold tracking-tight whitespace-nowrap" style={{ fontSize: `clamp(1.125rem, calc((100cqi - 2rem) / ${(length * 0.62).toFixed(2)}), 3rem)` }}>
          {prefix && unitEl}<span>{figure}</span>{!prefix && unitEl}
        </div>
        <div className="space-y-0.5 text-xs text-muted-foreground sm:text-[13px]">
          {r.value === null && !(r.rating && r.valueWords !== "–") ? <p>{r.periodWords}</p> : (
            <>
              <p className={cn("fig", off && "max-sm:text-destructive")}>
                {off && <span className="sm:hidden">{label}{change && r.card !== "gauge" && ", "}</span>}
                {/* On a phone an off-target line keeps to the status and the change, so it stays on one line. */}
                {change && r.card !== "gauge" ? <>{change.slice(0, change.indexOf(" on "))}<span className={cn(off && "max-sm:hidden")}>{change.slice(change.indexOf(" on "))}</span></> : <span className={cn(off && "max-sm:hidden")}>{r.periodWords}</span>}
              </p>
              {/* A gauge names its Target among the comparisons below it. */}
              {target && r.card !== "gauge" && <p className="max-sm:hidden">{target}</p>}
            </>
          )}
        </div>
      </div>
      <KeyPicture r={r} style={numberStyle} className="h-20 px-3 pb-3 sm:h-36 sm:px-5 sm:pb-5" />
    </li>
  );
}

/** The cards. Nothing is drawn when there is no number to show; a pinned Metric shows even before its first value. */
export function KeyNumbersSection({ numbers }: { numbers: KeyNumbers }) {
  // Without a pin, a Metric with no value yet says nothing a Next step card has not said.
  const rows = numbers.heading === "pinned" ? numbers.rows : numbers.rows.filter((r) => r.value !== null);
  if (!rows.length) return null;
  // One figure size for all cards, set by the longest number, so that the grid reads as one.
  const length = Math.max(4, ...rows.map((r) => figureLength(r, numbers.numberStyle)));
  return (
    <section aria-labelledby="key-numbers-heading" className="space-y-2">
      <h2 id="key-numbers-heading" className={numbers.heading === "recent" ? "text-sm font-semibold text-muted-foreground" : "sr-only"}>{numbers.heading === "recent" ? "Recently updated" : "Key numbers"}</h2>
      <ul className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-5">
        {rows.map((r) => (r.weeks ? <GoalWeeksCard key={r.slug} weeks={r.weeks} /> : <KeyCard key={r.slug} r={r} numberStyle={numbers.numberStyle} length={length} />))}
      </ul>
    </section>
  );
}
