"use client";
// A Metric's quick look (GLOSSARY: Quick look, Slide-over): wherever a Metric is named in a list or on a widget, its
// latest value, target, trend, owner and Timeline open beside the page, with `?panel=metric-<slug>` as the direct URL. The data
// is read on open by a server action that checks the Metric is visible to this person.
import { provisionalMark } from "@ziffr/core/provisional-words";
import { ratingValueWords } from "@/lib/rating-words";
import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, PanelRightOpen } from "lucide-react";
import { metricQuickLook } from "@/app/quick-look-actions";
import type { QuickLook } from "@ziffr/core/quick-look";
import { isActionError } from "@/lib/action-error";
import { lookPanel, useOpenPanel, writePanel } from "@/lib/panel-param";
import { RecordValue } from "@/app/metrics/[slug]/record-value";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Change, TargetChip } from "@/components/target-chip";
import { QuickLookTimeline } from "@/components/quick-look-timeline";
import { CalculationDisclosure } from "@/components/calculation-note";
import { LoadFailure } from "@/components/load-failure";
import { MetricFeedRuns } from "@/components/metric-feed-run";
import { UpdateRequest } from "@/components/update-request";
import { formatValue, health, viaWords } from "@ziffr/core/format";
import { PERIOD_LABEL, periodLabel } from "@ziffr/core/periods";

/** The chart is loaded when the panel is opened: the panel is in the layout, and the chart library is too big for every page. */
const Sparkline = dynamic(() => import("@/views/sparkline").then((m) => m.Sparkline), { ssr: false, loading: () => <div style={{ height: 64 }} aria-hidden /> });

const LOOK_PREFIX = lookPanel("");

type Look = { state: "loading" } | { state: "refused"; words: string } | { state: "failed"; error: unknown } | { state: "ready"; look: QuickLook };

/** The inside of a Metric's quick look. `back` leads to the list it was opened from (the Dashboard status panel). */
export function QuickLookPanel({ slug, back }: { slug: string; back?: { label: string; onBack: () => void } }) {
  const [look, setLook] = useState<Look>({ state: "loading" });
  // Counts the presses of "Try again", each of which reads once more.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    metricQuickLook(slug).then((r) => live && setLook(isActionError(r) ? { state: "refused", words: r.error } : { state: "ready", look: r })).catch((error: unknown) => live && setLook({ state: "failed", error }));
    return () => { live = false; };
  }, [slug, tries]);
  const retry = () => { setLook({ state: "loading" }); setTries((n) => n + 1); };
  const name = look.state === "ready" ? look.look.metric.name : "Quick look";
  const frame = (body: React.ReactNode) => (
    <>
      <SheetHeader>
        {back && <Button type="button" variant="ghost" size="sm" onClick={back.onBack} className="-ml-2 self-start max-md:h-11"><ArrowLeft aria-hidden /> {back.label}</Button>}
        <SheetTitle>{name}</SheetTitle>
        <SheetDescription>Quick look</SheetDescription>
      </SheetHeader>
      <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 pb-4">{body}</div>
      <div className="flex flex-col gap-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {look.state === "ready" && look.look.record && <RecordValue offer={look.look.record} wide />}
        <Link href={`/metrics/${encodeURIComponent(slug)}`} className={buttonVariants({ variant: look.state === "ready" && look.look.record ? "outline" : "default", className: "w-full" })}>Open the Metric</Link>
      </div>
    </>
  );
  if (look.state === "loading") return frame(<p className="text-sm text-muted-foreground" aria-live="polite">Loading…</p>);
  if (look.state === "refused") return frame(<p className="text-sm">{look.words}</p>);
  if (look.state === "failed") return frame(<LoadFailure error={look.error} words="The quick look did not load." onRetry={retry} />);
  const { metric: m, points: pts, target, ownerName, yearStart, numberStyle, provisional } = look.look;
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const change = m.kind !== "rating" && last && prev && prev.value ? (last.value - prev.value) / Math.abs(prev.value) : null;
  const against = { ...m, target_min: target.min, target_max: target.max };
  return frame(
    <>
      <p className="text-sm text-muted-foreground">{PERIOD_LABEL[m.period]}{m.total ? ", adds up other metrics" : m.derived ? ", derived from other metrics" : viaWords(m.sources)}</p>
      <div>
        <div className="fig text-3xl font-semibold tracking-tight">{last ? ratingValueWords(m, last.value) ?? formatValue(m, last.value, numberStyle) : "–"}</div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <TargetChip numberStyle={numberStyle} metric={against} value={last?.value} />
          {last ? periodLabel(last.period, m.period, yearStart, true) : m.empty}
          <Change numberStyle={numberStyle} pct={change} />
        </div>
      </div>
      {provisional && <p className="text-sm" data-provisional><span className="fig font-semibold">{ratingValueWords(m, provisional.value) ?? formatValue(m, provisional.value, numberStyle)}</span> <span className="text-muted-foreground">{provisionalMark(provisional.asOf)}</span></p>}
      {m.kind !== "rating" && pts.length > 1 && <Sparkline provisional={provisional?.value} points={pts} height={64} tone={health(against, last?.value)} />}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Target</dt><dd className="fig min-w-0 text-right">{target.words}</dd>
        <dt className="text-muted-foreground">Owner</dt><dd className="min-w-0 text-right [overflow-wrap:anywhere]">{ownerName ?? "–"}</dd>
      </dl>
      <UpdateRequest of={{ slug }} label="Get today's number" />
      <MetricFeedRuns slug={slug} />
      <CalculationDisclosure note={m.calculation_note} derived={m.derived} formula={m.formula} />
      <QuickLookTimeline metric={m} numberStyle={numberStyle} />
    </>
  );
}

/** Opens the quick look of a Metric through the address; the host below draws it. */
export function openQuickLook(slug: string) {
  writePanel(lookPanel(slug));
}

/** The quick look panel, once per page (in the app shell): open whenever the address names a Metric's panel, so every
 * "Quick look" button and every deep link share it. */
export function QuickLookHost() {
  const panel = useOpenPanel();
  const wanted = panel?.startsWith(LOOK_PREFIX) ? panel.slice(LOOK_PREFIX.length) : null;
  // Kept after closing so the panel slides out with its content instead of emptying first.
  const [slug, setSlug] = useState<string | null>(null);
  useEffect(() => { if (wanted) setSlug(wanted); }, [wanted]);
  if (!slug) return null;
  return (
    <Sheet open={wanted !== null} onOpenChange={(o) => { if (!o) writePanel(null); }}>
      <SheetContent>
        <QuickLookPanel key={slug} slug={slug} />
      </SheetContent>
    </Sheet>
  );
}

/** The small "Quick look" button beside a Metric's name. */
export function QuickLookButton({ slug, name, className }: { slug: string; name: string; className?: string }) {
  return (
    <Button type="button" variant="ghost" size="icon-xs" aria-label={`Quick look at ${name}`} title="Quick look" onClick={(e) => { e.stopPropagation(); openQuickLook(slug); }} className={className ?? "relative z-10 ml-1 text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100 max-sm:size-11"}>
      <PanelRightOpen aria-hidden className="size-3.5" />
    </Button>
  );
}
