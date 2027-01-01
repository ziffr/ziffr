// Home before the person sees any Metric (spec 0080; GLOSSARY: Home, Metric, Starter Kit): a personal question, a few
// example names that fill the New metric form in, the one next step, and a small drawing of what Home will show. It is drawn
// like the rest of the app: one reading column, the usual type sizes, plain rows and cards. The drawing is marked as an
// example and holds no numbers. It draws only what it is handed: the person's own first name and their Workspace's name.
import Link from "next/link";
import { ArrowRight, Banknote, Send, Ticket, UserPlus, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { PACKS_PAGE } from "@/app/use-pack/paths";
import { cn } from "@/lib/utils";

/** Names people often start with, each with its icon; choosing one opens the New metric form with it filled in. */
const EXAMPLE_METRICS: { name: string; icon: LucideIcon }[] = [
  { name: "Revenue", icon: Banknote },
  { name: "New customers", icon: UserPlus },
  { name: "Open tickets", icon: Ticket },
];

const DRAW = "motion-safe:[stroke-dasharray:1] motion-safe:animate-[draw-line_1.6s_ease-out_both]";

type Props = { name: string; workspace: string; /** May add a Metric (not a Guest). */ mayCreate: boolean; /** May add a Starter Kit. */ kit: boolean };

/** The empty Home. */
export function EmptyHome({ name, workspace, mayCreate, kit }: Props) {
  const place = workspace || "your Workspace";
  const hello = "text-xl font-semibold text-balance [overflow-wrap:anywhere]";
  if (!mayCreate) {
    return (
      <section aria-labelledby="empty-home-heading" className="layout-reading space-y-1">
        <h2 id="empty-home-heading" className={hello}>{name ? `Hello ${name}` : "Hello"}</h2>
        <p className="text-muted-foreground">You are in {place}. No Metric is shared with you yet. When someone shares one, or asks you for a value, you will find it here.</p>
      </section>
    );
  }
  return (
    <div className="layout-reading space-y-5">
      <section aria-labelledby="empty-home-heading" className="space-y-5">
        <div className="space-y-1">
          <h2 id="empty-home-heading" className={hello}>{name ? `Hello ${name}` : "Hello"}</h2>
          <p className="[overflow-wrap:anywhere]">What should {place} keep an eye on?</p>
          <p className="text-muted-foreground">A Metric is a number you follow over time. Pick one to start with, you can change everything later.</p>
        </div>
        <ul aria-label="Examples" className="space-y-2">
          {EXAMPLE_METRICS.map(({ name: example, icon: Icon }) => (
            <li key={example}>
              <Link href={`/metrics/new?name=${encodeURIComponent(example)}`} className={buttonVariants({ variant: "outline", className: "h-auto min-h-14 w-full justify-start gap-3 px-4 py-3 font-semibold whitespace-normal" })}>
                <Icon aria-hidden className="size-5 text-[var(--chart-1)]" />
                {example}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Link href="/metrics/new" className={buttonVariants({ className: "h-11 px-4" })}>Add your first Metric<ArrowRight aria-hidden /></Link>
          {kit && <Link href={PACKS_PAGE} className={buttonVariants({ variant: "link", className: "h-11 px-2 text-foreground underline" })}>Take a ready-made set</Link>}
        </div>
      </section>
      <ExampleHome />
      <section aria-label="What happens next" className="flex items-start gap-3 text-sm">
        <Send aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h3 className="font-medium">Then someone sends the value</h3>
          <p className="text-muted-foreground">You or a colleague. Ziffr asks when it is due, and Home draws the answers over time.</p>
        </div>
      </section>
    </div>
  );
}

/** What Home looks like once values arrive: three drawn cards with no numbers in them, said to be an example. */
function ExampleHome() {
  const card = "stock min-w-0 rounded-xl p-4";
  return (
    <figure className="min-w-0">
      <div role="img" aria-label="An example of Home with values: a line chart, a bar chart and a falling line" className="grid grid-cols-2 gap-3">
        <div aria-hidden className={cn(card, "col-span-2")}>
          <p className="flex items-center justify-between gap-2 text-sm font-medium">Revenue<Badge variant="outline">Example</Badge></p>
          <svg viewBox="0 0 300 110" className="mt-3 block h-auto w-full">
            <path d="M4 88 L46 78 L88 82 L130 60 L172 68 L214 42 L256 46 L296 16 L296 108 L4 108 Z" fill="var(--chart-1)" opacity="0.18" />
            <path d="M4 88 L46 78 L88 82 L130 60 L172 68 L214 42 L256 46 L296 16" pathLength="1" fill="none" stroke="var(--chart-1)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={DRAW} />
            <circle cx="296" cy="16" r="5" fill="var(--chart-1)" />
          </svg>
        </div>
        <div aria-hidden className={card}>
          <p className="text-sm font-medium">New customers</p>
          <svg viewBox="0 0 120 60" className="mt-3 block h-auto w-full" fill="var(--chart-1)">
            {[22, 30, 26, 40, 36, 56].map((h, i) => <rect key={i} x={i * 20 + 3} y={60 - h} width="14" height={h} rx="3" opacity={i === 5 ? 1 : 0.5} />)}
          </svg>
        </div>
        <div aria-hidden className={card}>
          <p className="text-sm font-medium">Open tickets</p>
          <svg viewBox="0 0 120 60" className="mt-3 block h-auto w-full">
            <path d="M4 10 L26 18 L48 14 L70 32 L92 38 L116 50" pathLength="1" fill="none" stroke="var(--chart-1)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={DRAW} />
            <circle cx="116" cy="50" r="4" fill="var(--chart-1)" />
          </svg>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-sm text-muted-foreground">An example of your Home once values arrive.</figcaption>
    </figure>
  );
}
