"use client";
import type { ChartNotes } from "@ziffr/core/chart-notes";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { MessageSquarePlus, MousePointerClick, X } from "lucide-react";
import { LazyMetricChart } from "@/components/lazy-metric-chart";
import { JudgementLine } from "@/components/judgement-line";
import { createAction } from "@/app/actions";
import type { ShownProvisional } from "@ziffr/core/provisional-words";
import { judgedAgainst } from "@ziffr/core/compare";
import { formatValue, health } from "@ziffr/core/format";
import type { ForecastPoint } from "@ziffr/core/forecast";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { Metric, Point, Profile } from "@ziffr/core/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PageCard } from "@/components/page-templates";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { periodRecordUrl } from "@/lib/period-record-url";

export function MetricWorkspace({
  metric,
  points,
  targets,
  forecast,
  forecastNote,
  planned,
  given,
  markers,
  notes,
  people,
  viewer,
  yearStart,
  numberStyle,
  title,
  range,
  provisional,
}: {
  /** The running period's Provisional value, for the chart (spec 0149). */
  provisional?: ShownProvisional;
  /** The chart card's heading: the stretch of history it draws. */
  title: string;
  /** The switch between the recent stretch and all of it, where there is older history. */
  range?: React.ReactNode;
  /** The workspace's year start, for naming periods. */
  yearStart: YearStart;
  /** How the workspace writes numbers. */
  numberStyle: NumberStyle;
  metric: Metric;
  points: Point[];
  /** The Target Series the values are judged against, period by period. */
  targets?: Point[];
  forecast: ForecastPoint[] | null;
  /** Why there is no forecast yet, such as for a yearly Metric with fewer than four years of values. */
  forecastNote?: string | null;
  /** Planned values (GLOSSARY: Projection) of this Metric, drawn as a dashed line after the last actual value. */
  planned?: Point[];
  /** Values given ahead that no actual has replaced (GLOSSARY: Forecast): marked, never judged. */
  given?: Point[];
  markers: string[];
  /** Value Notes of the drawn periods, as this person may read them. */
  notes?: ChartNotes;
  people: Profile[];
  viewer: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  // Oneself is offered too, last.
  const others = [...people.filter((p) => p.id !== viewer && !p.contact), ...people.filter((p) => p.id === viewer)];
  const [assignee, setAssignee] = useState(others[0]?.id);
  const [question, setQuestion] = useState("");
  const [pending, start] = useTransition();
  const point = points.find((p) => p.period === selected);

  // The box opens under the chart, often below the window: bring it fully on screen (clear of the bottom tab bar, see scroll-mb below), and move focus into it.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!selected || !el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const field = el.querySelector<HTMLElement>("textarea") ?? el;
    field.focus({ preventScroll: true });
    // After layout, so the measured box is the final one.
    const frame = requestAnimationFrame(() => el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  const pick = (period: string) => {
    setSelected(period);
    const v = points.find((p) => p.period === period)?.value;
    const bad = metric.polarity === "lower" ? "high" : "low";
    const off = health(judgedAgainst(metric, period, targets), v) === "bad";
    setQuestion(off ? `Why is ${metric.name.toLowerCase()} so ${bad} in ${periodLabel(period, metric.period, yearStart)}?` : `What happened with ${metric.name.toLowerCase()} in ${periodLabel(period, metric.period, yearStart)}?`);
  };

  return (
    <PageCard title={title} action={range}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 max-sm:hidden"><MousePointerClick className="size-3.5" /> <span className="pointer-coarse:hidden">Click</span><span className="hidden pointer-coarse:inline">Tap</span> a point to ask someone about it</span>
        <span className="flex flex-wrap items-center gap-3">
          <Legend className="bg-[var(--target-band)]" label="Target" />
          {planned && planned.length > 0 && <Legend className="border-t-2 border-dashed border-[var(--chart-3)]" label="Planned values" />}
          {given && given.length > 0 && <Legend className="border-t-2 border-dotted border-[var(--chart-2)]" label="Given forecast" />}
          {forecast && <Legend className="border-t-2 border-dashed border-[var(--muted-foreground)]" label="Forecast" />}
          {!forecast && forecastNote && <span>{forecastNote}</span>}
          {markers.length > 0 && <Legend className="rounded-full border border-chart-5 bg-chart-5/25" label="Action" />}
          {notes && Object.keys(notes).length > 0 && <Legend className="rounded-[2px] bg-foreground" label="Note" />}
        </span>
      </div>
      <LazyMetricChart provisional={provisional} numberStyle={numberStyle} metric={metric} points={points} forecast={forecast} planned={planned} given={given} markers={markers} notes={notes} noteSlug={metric.slug} selected={selected} onSelect={pick} yearStart={yearStart} height={280} />
      {forecast && <JudgementLine className="mt-2" />}
      {/* On a phone only, under the chart, where the thumb is: the wide-screen hint sits above it. Space is kept so nothing moves. */}
      {points.length > 0 && <p className="mt-2 min-h-5 text-sm text-muted-foreground sm:hidden">Tap a point on the chart to ask someone about it</p>}
      {selected && point && (
        <div
          ref={box}
          tabIndex={-1}
          role="group"
          aria-label="New Action about this point"
          onKeyDown={(e) => { if (e.key === "Escape") setSelected(null); }}
          // scroll-mb keeps it above the fixed bottom tab bar (3.25rem + safe area) on a phone.
          className="mt-3 scroll-mb-4 rounded-[var(--radius-control)] border border-border bg-muted p-3 outline-none max-md:scroll-mb-[calc(4.5rem+env(safe-area-inset-bottom))]"
        >
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <MessageSquarePlus className="size-4 text-primary" />
            <span className="font-medium">New Action about {periodLabel(selected, metric.period, yearStart)}</span>
            <span className="fig text-muted-foreground">{formatValue(metric, point.value, numberStyle)}</span>
            <Link href={periodRecordUrl(metric.slug, selected)} className="text-xs underline">Open this period</Link>
            <Button variant="ghost" size="icon-sm" onClick={() => setSelected(null)} className="ml-auto" aria-label="Cancel"><X /></Button>
          </div>
          {others.length === 0 ? <p className="text-sm text-muted-foreground">Nobody can be asked about this Metric yet. Share it first to ask about it.</p> : <div className="flex flex-col gap-2 sm:flex-row">
            <label className="flex shrink-0 items-center gap-2 text-sm">
              Assign to
              <NativeSelect aria-label="Assign to" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                {others.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.id === viewer ? "Me" : `${p.name.split(" ")[0]} (${p.role})`}</NativeSelectOption>)}
              </NativeSelect>
            </label>
            <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={1} className="min-h-9 min-w-0 flex-1" />
            <Button
              disabled={pending || !question.trim() || !assignee}
              onClick={() =>
                start(async () => {
                  const id = await createAction({ metricId: metric.id, period: selected, assigneeId: assignee!, question });
                  router.push(`/actions/${id}`);
                })
              }
            >
              Assign Action
            </Button>
          </div>}
        </div>
      )}
    </PageCard>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="hidden items-center gap-1.5 sm:flex">
      <span className={`inline-block h-2.5 w-4 ${className}`} />
      {label}
    </span>
  );
}
