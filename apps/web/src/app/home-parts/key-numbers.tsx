// Home's "Key numbers" (GLOSSARY: Home, Metric Owner, Target Range): up to six Metrics with their latest value, the same
// status chip as the Metrics list and the Metric page, target, change and trend line. It draws only what the core's
// `keyNumbers` returned; nothing here decides who may see what. A table on a wide screen, cards on a phone.
import Link from "next/link";
import type { KeyNumbers } from "@ziffr/core/home-key-numbers";
import { health } from "@ziffr/core/format";
import { LinkPressed } from "@/components/link-pressed";
import { Card } from "@/components/ui/card";
import { Change, TargetChip } from "@/components/target-chip";
import { Sparkline } from "@/views/sparkline";

const GRID = "md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_7rem] md:items-center md:gap-4";

/** The section: a heading, the rows and a link to all Metrics. Nothing is drawn when the person sees no Metric. */
export function KeyNumbersSection({ numbers }: { numbers: KeyNumbers }) {
  // A Metric with no value yet says nothing a Next step card has not said: draw only rows with a latest value.
  const rows = numbers.rows.filter((r) => r.value !== null);
  if (!rows.length) return null;
  const { numberStyle } = numbers;
  return (
    <section aria-labelledby="key-numbers-heading" className="space-y-2 max-sm:order-3">
      <div>
        <h2 id="key-numbers-heading" className="text-base font-semibold">{numbers.heading === "mine" ? "Key numbers" : "Recently updated"}</h2>
        {numbers.heading === "mine" && <p className="text-sm text-muted-foreground">Numbers you are responsible for</p>}
      </div>
      <Card className="gap-0 py-0 max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <div aria-hidden className={`${GRID} hidden border-b px-4 py-2 text-xs font-medium text-muted-foreground`}>
          <span>Metric</span><span>Latest</span><span>Target</span><span>Change</span><span>Trend</span>
        </div>
        <ul className="max-md:grid max-md:grid-cols-2 max-md:gap-2">
          {rows.map((r) => {
            const tone = health({ target_min: r.target_min, target_max: r.target_max }, r.value);
            return (
              <li key={r.slug} className={`${GRID} group relative flex flex-col gap-1 rounded-lg border bg-card p-3 hover:bg-muted md:gap-2 md:rounded-none md:border-0 md:border-b md:bg-transparent md:px-4 md:py-3 md:last:border-0`}>
                <div className="min-w-0">
                  <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="line-clamp-2 font-medium no-underline [overflow-wrap:anywhere] after:absolute after:inset-0 group-hover:underline">{r.name}<LinkPressed /></Link>
                </div>
                <div className="min-w-0">
                  <div className="fig text-base font-medium whitespace-nowrap">{r.valueWords}</div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground md:text-xs">
                    <TargetChip numberStyle={numberStyle} metric={r} value={r.value} />
                    <span className="max-md:hidden">{r.periodWords}</span>
                  </div>
                </div>
                <div className="fig text-sm max-md:hidden md:text-xs"><span className="text-muted-foreground md:sr-only">Target </span>{r.targetWords}</div>
                <div className="text-sm md:text-xs"><span className="text-muted-foreground md:sr-only">Change </span><Change numberStyle={numberStyle} pct={r.change} /></div>
                <div className="hidden md:block">{r.trend.length > 1 && <Sparkline points={r.trend} height={28} tone={tone} />}</div>
              </li>
            );
          })}
        </ul>
      </Card>
      <Link href="/metrics" className="inline-flex min-h-11 items-center text-sm underline-offset-2 hover:underline md:min-h-0">All Metrics</Link>
    </section>
  );
}
