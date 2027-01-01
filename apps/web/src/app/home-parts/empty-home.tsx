// Home before the person sees any Metric (spec 0080; GLOSSARY: Home, Metric, Starter Kit): a strong greeting, a few
// example names that fill the New metric form in, the one next step, and a lively drawing of what Home will show. The
// drawing is marked as an example and holds no numbers. It draws only what it is handed: the person's own first name and
// their Workspace's name.
import Link from "next/link";
import { ArrowRight, Banknote, Send, Ticket, UserPlus, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { PACKS_PAGE } from "@/app/use-pack/paths";
import { cn } from "@/lib/utils";

/** Names people often start with, each with its icon and colour; choosing one opens the New metric form with it filled in. */
export const EXAMPLE_METRICS: { name: string; icon: LucideIcon; tone: string }[] = [
  { name: "Revenue", icon: Banknote, tone: "var(--chart-1)" },
  { name: "New customers", icon: UserPlus, tone: "var(--chart-5)" },
  { name: "Open tickets", icon: Ticket, tone: "var(--chart-3)" },
];

/** A soft wash of the chart colours over the card; it follows the theme because the tokens do. */
const WASH = "bg-[radial-gradient(80%_90%_at_100%_0%,color-mix(in_oklab,var(--chart-1)_22%,transparent),transparent_70%),radial-gradient(60%_80%_at_0%_100%,color-mix(in_oklab,var(--chart-4)_18%,transparent),transparent_70%),radial-gradient(50%_60%_at_55%_110%,color-mix(in_oklab,var(--chart-5)_16%,transparent),transparent_70%)]";
const RISE = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both";
const DRAW = "motion-safe:[stroke-dasharray:1] motion-safe:animate-[draw-line_1.6s_ease-out_both]";

type Props = { name: string; workspace: string; /** May add a Metric (not a Guest). */ mayCreate: boolean; /** May add a Starter Kit. */ kit: boolean };

/** The empty Home. */
export function EmptyHome({ name, workspace, mayCreate, kit }: Props) {
  const place = workspace || "your Workspace";
  const hello = "text-[length:var(--text-3xl)] leading-[1.05] [overflow-wrap:anywhere] text-balance sm:text-5xl";
  const panel = cn("stock relative overflow-hidden rounded-[var(--radius-card)] shadow-lg", WASH);
  if (!mayCreate) {
    return (
      <section aria-labelledby="empty-home-heading" className={cn(panel, "px-5 py-14 text-center sm:py-24")}>
        <h2 id="empty-home-heading" className={hello}>{name ? `Hello ${name}` : "Hello"}</h2>
        <p className="mx-auto mt-5 max-w-[46ch] text-lg">You are in {place}. No Metric is shared with you yet. When someone shares one, or asks you for a value, you will find it here.</p>
      </section>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <section aria-labelledby="empty-home-heading" className={cn(panel, "grid items-center gap-10 px-4 py-8 sm:px-10 sm:py-12 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
        <div className={cn("min-w-0", RISE)}>
          <h2 id="empty-home-heading" className={hello}>{name ? `Hello ${name}` : "Hello"}</h2>
          <p className="mt-4 max-w-[24ch] text-[length:var(--text-2xl)] leading-tight text-balance [overflow-wrap:anywhere]">What should <span className="inline-block">{place}</span> keep an eye on?</p>
          <p className="mt-3 max-w-[46ch] text-muted-foreground">A Metric is a number you follow over time. Pick one to start with, you can change everything later.</p>
          <ul aria-label="Examples" className="mt-6 grid gap-3 sm:grid-cols-3">
            {EXAMPLE_METRICS.map(({ name: example, icon: Icon, tone }) => (
              <li key={example} className="min-w-0">
                <Link href={`/metrics/new?name=${encodeURIComponent(example)}`} style={{ "--tone": tone } as React.CSSProperties} className="stock group flex h-full min-h-14 items-center gap-3 rounded-xl border-t-4 border-t-[var(--tone)] p-3 font-medium outline-none hover:bg-[color-mix(in_oklab,var(--tone)_10%,var(--card))] focus-visible:ring-3 focus-visible:ring-ring motion-safe:transition motion-safe:hover:-translate-y-1 sm:flex-col sm:items-start">
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--tone)_18%,transparent)] text-[var(--tone)]"><Icon className="size-5" /></span>
                  {example}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-7 flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Link href="/metrics/new" className={buttonVariants({ size: "lg", className: "h-12 px-6 text-base shadow-md" })}>Add your first Metric<ArrowRight aria-hidden /></Link>
            {kit && <Link href={PACKS_PAGE} className={buttonVariants({ variant: "link", className: "h-11 px-2 text-foreground underline" })}>Take a ready-made set</Link>}
          </div>
        </div>
        <ExampleHome />
      </section>
      <section aria-label="What happens next" className={cn("stock flex items-center gap-4 rounded-[var(--radius-card)] p-4 sm:p-6", RISE, "motion-safe:delay-300")}>
        <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--chart-4)_20%,transparent)] text-[var(--chart-4)]"><Send className="size-5" /></span>
        <div className="min-w-0">
          <h3 className="font-medium">Then someone sends the value</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">You or a colleague. Ziffr asks when it is due, and Home draws the answers over time.</p>
        </div>
      </section>
    </div>
  );
}

/** What Home looks like once values arrive: three drawn cards with no numbers in them, said to be an example. */
function ExampleHome() {
  const card = "stock min-w-0 rounded-xl p-4 shadow-lg";
  return (
    <figure className="min-w-0">
      <div role="img" aria-label="An example of Home with values: a line chart, a bar chart and a falling line" className="grid grid-cols-2 gap-3">
        <div aria-hidden className={cn(card, RISE, "col-span-2 motion-safe:delay-150")}>
          <p className="flex items-center justify-between gap-2 text-sm font-medium">Revenue<Badge variant="outline">Example</Badge></p>
          <svg viewBox="0 0 300 110" className="mt-3 block h-auto w-full">
            <path d="M4 88 L46 78 L88 82 L130 60 L172 68 L214 42 L256 46 L296 16 L296 108 L4 108 Z" fill="var(--chart-1)" opacity="0.18" />
            <path d="M4 88 L46 78 L88 82 L130 60 L172 68 L214 42 L256 46 L296 16" pathLength="1" fill="none" stroke="var(--chart-1)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={DRAW} />
            <circle cx="296" cy="16" r="5" fill="var(--chart-1)" />
          </svg>
        </div>
        <div aria-hidden className={cn(card, RISE, "motion-safe:delay-300")}>
          <p className="text-sm font-medium">New customers</p>
          <svg viewBox="0 0 120 60" className="mt-3 block h-auto w-full" fill="var(--chart-5)">
            {[22, 30, 26, 40, 36, 56].map((h, i) => <rect key={i} x={i * 20 + 3} y={60 - h} width="14" height={h} rx="3" opacity={i === 5 ? 1 : 0.5} />)}
          </svg>
        </div>
        <div aria-hidden className={cn(card, RISE, "motion-safe:delay-500")}>
          <p className="text-sm font-medium">Open tickets</p>
          <svg viewBox="0 0 120 60" className="mt-3 block h-auto w-full">
            <path d="M4 10 L26 18 L48 14 L70 32 L92 38 L116 50" pathLength="1" fill="none" stroke="var(--chart-3)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={DRAW} />
            <circle cx="116" cy="50" r="4" fill="var(--chart-3)" />
          </svg>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-sm text-muted-foreground">An example of your Home once values arrive.</figcaption>
    </figure>
  );
}
