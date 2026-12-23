"use client";
// The Front page reading of a dashboard (GLOSSARY: Dashboard, Edition, Dashboard Design, Placement; spec 0074): the
// nameplate and dateline, the lead, the stories, the briefs, what else is on the dashboard, a table of the figures, what
// is still to come and the closing line. It draws what the core's front page says (front-page.ts); no number, score or
// sentence is worked out here. Nothing here changes the dashboard: a value is recorded through the usual slide-over.
// On a phone it is one column: lead, stories, briefs, also on this dashboard, table, still to come.
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Archive, ArrowDown, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, Lock, Plus, TriangleAlert } from "lucide-react";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import type { FrontAwaited, FrontEntry, FrontMetric, FrontPage, FrontValue } from "@ziffr/core/front-page";
import { periodLabel } from "@ziffr/core/periods";
import type { RecordingOffer } from "@ziffr/core/record-own-value";
import { themeDrawn } from "@ziffr/core/font-sets";
import { observationDetailsAction } from "@/app/observation-actions";
import { RecordSheet, forWhomLabel } from "@/app/metrics/[slug]/record-value";
import { SeriesProvider } from "@/canvas/series-store";
import { DashboardReader, type ReadDashboard } from "@/components/dashboard-reader";
import { OpenActionsButton } from "@/components/metric-actions-panel";
import { ThemeScope } from "@/components/theme-scope";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { NotApprovedMark, SoFarMark } from "@/views/approval-mark";
import { DesignView } from "@/views/design-view";
import { recordLabel } from "@/views/no-values-words";
import { cachedLoader, ObservationDetailsProvider } from "@/views/observation-tip";
import { Sparkline } from "@/views/sparkline";

/** The line every Front page ends with. */
const CLOSING_LINE = "Every sentence on this page follows from the values by fixed rules. It states no cause and no opinion.";

// Labels are set in the Theme's figures font, headlines condensed in its heading font, sentences in its body font.
const LABEL = "text-xs tracking-wide uppercase text-muted-foreground [font-family:var(--font-mono)]";
const HEADLINE = "text-balance break-words font-semibold [font-family:var(--font-heading)] [font-stretch:condensed]";
const SECTION = cn(LABEL, "mb-3 border-b border-[var(--border)] pb-1 font-semibold text-foreground");
const TAP = "inline-flex min-h-11 min-w-11 items-center md:min-h-0";

const WORD = { day: "day", week: "week", month: "month", quarter: "quarter", year: "year" } as const;
const COLUMN = { change: "Change", target: "Target", sparkline: "Trend" } as const;

const tone = (value: FrontValue | null) => (!value?.standing ? "neutral" : value.standing.good ? "good" : "bad");

function Name({ of }: { of: FrontMetric }) {
  return <Link href={`/metrics/${of.slug}`} className={cn(TAP, "underline-offset-2 hover:underline")}>{of.name}</Link>;
}

/** Good or bad against the target: always a symbol and words. */
function Standing({ value }: { value: FrontValue }) {
  if (!value.standing) return <span className="text-muted-foreground">No target</span>;
  const { good, word } = value.standing;
  const Icon = good ? Check : TriangleAlert;
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", good ? "text-[var(--good)]" : "text-destructive")}><Icon aria-hidden className="size-3.5" />{word}</span>;
}

/** What a value carries on the Grid: Approval, Lock, archived, open questions and tasks, and warnings. */
function Marks({ of, value = null, standing = false, children }: { of: FrontMetric; value?: FrontValue | null; standing?: boolean; children?: ReactNode }) {
  const open = `${of.openActions} open ${of.openActions === 1 ? "question or task" : "questions or tasks"} for ${of.name}`;
  const any = (standing && value) || value?.waiting || value?.locked || of.archived || of.openActions || of.warning || children;
  if (!any) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {standing && value && <Standing value={value} />}
      {value?.waiting === "unapproved" && <NotApprovedMark />}
      {value?.waiting === "soFar" && <SoFarMark />}
      {value?.locked && <span className="inline-flex items-center gap-1 text-muted-foreground"><Lock aria-hidden className="size-3" />Locked</span>}
      {of.archived && <span title="Its Metric is archived: it takes no new values." className="inline-flex items-center gap-1 text-muted-foreground"><Archive aria-hidden className="size-3" />Archived</span>}
      {of.openActions > 0 && <OpenActionsButton slugs={[of.slug]} count={of.openActions} label={open} />}
      {of.warning && <span className="inline-flex items-start gap-1 text-[var(--ring)]"><TriangleAlert aria-hidden className="mt-0.5 size-3 shrink-0" />{of.warning}</span>}
      {children}
    </div>
  );
}

const sentBy = (value: FrontValue | null) => [value?.sender, value?.source].filter(Boolean).join(", ");

function SentBy({ value }: { value: FrontValue | null }) {
  const text = sentBy(value);
  return text ? <p className="text-xs text-muted-foreground [font-family:var(--font-mono)]">Sent by {text}</p> : null;
}

/** A lead's chart or a story's bars: the built-in View, over the approved values the page was sent. */
function Chart({ entry, page, view, className }: { entry: FrontEntry; page: FrontPage; view: "line" | "bars"; className: string }) {
  const metric = page.chartData.metrics.find((m) => m.id === entry.metric);
  const widget = useMemo(() => ({ template: view, metric_ids: [entry.metric], settings: { window: page.charts.window, showTarget: true } }), [view, entry.metric, page.charts.window]);
  const details = useMemo(() => cachedLoader(observationDetailsAction), []);
  if (!metric) return null;
  return (
    <ObservationDetailsProvider value={details}>
      <div className={className}><DesignView design={BUILT_IN_DESIGNS[view]} widget={widget} metrics={[metric]} data={page.chartData} /></div>
    </ObservationDetailsProvider>
  );
}

function Tally({ entry }: { entry: FrontEntry }) {
  const { value, before } = entry;
  if (!value) return null;
  const rows: [string, string, ReactNode?][] = [
    [value.periodLabel, value.text],
    ...(before ? [[before.periodLabel, before.text] as [string, string]] : []),
    ["Target", value.target ?? "No target"],
    ["Sent by", sentBy(value) || "Not shown"],
  ];
  return (
    <dl className="divide-y divide-[var(--border)] border-y border-[var(--border)] text-sm">
      {rows.map(([term, text]) => (
        <div key={term} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className={LABEL}>{term}</dt>
          <dd className="fig min-w-0 text-right break-words">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

function Lead({ entry, page }: { entry: FrontEntry; page: FrontPage }) {
  const { points, value } = entry;
  const metric = page.chartData.metrics.find((m) => m.id === entry.metric);
  const at = (period: string) => periodLabel(period, entry.span, page.chartData.yearStart);
  return (
    <section aria-label="Lead" className="@container space-y-4 border-b border-[var(--border)] pb-6">
      <div>
        <p className={cn(LABEL, "font-semibold")}><Name of={entry} /></p>
        <h2 className={cn(HEADLINE, "mt-1", page.banner ? "text-[clamp(1.375rem,7cqi,4rem)] leading-[1.05]" : "text-[clamp(1.25rem,5.5cqi,3.25rem)] leading-[1.08]")}>{entry.headline}</h2>
      </div>
      <div className="grid gap-x-8 gap-y-4 @3xl:grid-cols-[4fr_8fr]">
        <div className="min-w-0 space-y-3">
          {entry.sentences.map((s) => <p key={s} className="text-base leading-relaxed">{s}</p>)}
          {page.charts.tally && <Tally entry={entry} />}
          <Marks of={entry} value={value} standing />
        </div>
        <figure className="min-w-0">
          <Chart entry={entry} page={page} view={page.charts.lead === "bars" ? "bars" : "line"} className="h-64 @3xl:h-80" />
          {metric && points.length > 0 && (
            <figcaption className="mt-2 text-xs text-muted-foreground">
              {entry.name} by {WORD[entry.span]}, {at(points[0].period)} to {at(points[points.length - 1].period)}.{value?.target ? ` Target ${value.target}.` : ""}
            </figcaption>
          )}
          {!page.charts.tally && <SentBy value={value} />}
        </figure>
      </div>
    </section>
  );
}

function Stories({ page }: { page: FrontPage }) {
  const n = page.stories.length;
  return (
    <section aria-label="Stories" className="@container border-b border-[var(--border)] pb-6">
      <div className={cn("grid gap-x-8 gap-y-6", n > 1 && "@2xl:grid-cols-2", n > 2 && "@4xl:grid-cols-3")}>
        {page.stories.map((e) => (
          <article key={e.metric} className="min-w-0 space-y-2">
            <p className={cn(LABEL, "font-semibold")}><Name of={e} /></p>
            <h3 className={cn(HEADLINE, "text-xl leading-[1.15] @2xl:text-2xl @2xl:leading-[1.15]")}>{e.headline}</h3>
            {page.charts.story === "spark-line" && e.points.length > 1 && <Sparkline points={e.points} tone={tone(e.value)} />}
            {page.charts.story === "bars" && <Chart entry={e} page={page} view="bars" className="h-40" />}
            {e.sentences.map((s) => <p key={s} className="text-sm leading-relaxed">{s}</p>)}
            {e.value && <p className="fig text-sm"><span className="font-semibold">{e.value.text}</span> <span className="text-muted-foreground">{e.value.periodLabel}</span></p>}
            <Marks of={e} value={e.value} standing />
            <SentBy value={e.value} />
          </article>
        ))}
      </div>
    </section>
  );
}

function Briefs({ entries }: { entries: FrontEntry[] }) {
  return (
    <section aria-labelledby="front-briefs">
      <h2 id="front-briefs" className={SECTION}>In brief</h2>
      <ul className="divide-y divide-[var(--border)]">
        {entries.map((e) => (
          <li key={e.metric} className="space-y-1 py-3 first:pt-0">
            <h3 className={cn(HEADLINE, "text-lg leading-snug")}>{e.headline}</h3>
            <p className="text-sm"><Name of={e} />{e.value && <span className="fig text-muted-foreground"> · {e.value.text}, {e.value.periodLabel}</span>}</p>
            <Marks of={e} value={e.value} standing />
            <SentBy value={e.value} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Note Widgets, Findings and other widgets the figures say nothing about, drawn as in Read; Free layouts are linked. */
function Also({ dashboard, page }: { dashboard: ReadDashboard; page: FrontPage }) {
  return (
    <section aria-labelledby="front-also" className="space-y-4">
      <h2 id="front-also" className={SECTION}>Also on this dashboard</h2>
      {page.also && (
        // The page was sent every series these cards draw, so nothing more is fetched for them.
        <SeriesProvider ensure={null}>
          <DashboardReader dashboard={{ ...dashboard, intro: "" }} widgets={page.also.widgets} data={page.also.data} header={false} />
        </SeriesProvider>
      )}
      {page.layouts.length > 0 && (
        <ul className="text-sm">
          {page.layouts.map((l) => (
            <li key={l.id}>{l.title}: <Link href={`/dashboards/${dashboard.id}`} className={cn(TAP, "underline underline-offset-2")}>Shown in Grid</Link></li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Figures({ page }: { page: FrontPage }) {
  const { columns } = page.charts;
  const arrow = { rose: ArrowUp, fell: ArrowDown, held: ArrowRight };
  // Narrower than a table can be read, each row becomes a block with its column named beside the cell.
  const cell = "px-0 py-1 align-top whitespace-normal @max-2xl:flex @max-2xl:items-baseline @max-2xl:justify-between @max-2xl:gap-3 @2xl:px-2 @2xl:py-2";
  const inline = (text: string) => <span aria-hidden className={cn(LABEL, "@2xl:hidden")}>{text}</span>;
  return (
    <section aria-labelledby="front-figures" className="@container">
      <h2 id="front-figures" className={SECTION}>All the figures</h2>
      <Table className="@max-2xl:block">
        <TableHeader className="@max-2xl:sr-only">
          <TableRow className="hover:bg-transparent">
            {["Metric", page.label ?? "Value", "Status", "Sent by", ...columns.map((c) => COLUMN[c])].map((h, i) => (
              <TableHead key={h} scope="col" className={cn(LABEL, "h-auto px-2 pb-1 align-bottom whitespace-normal first:pl-0", i === 1 && "text-right")}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="@max-2xl:block">
          {page.table.map((e) => (
            <TableRow key={e.metric} className="hover:bg-transparent @max-2xl:block @max-2xl:py-2">
              <TableHead scope="row" className="h-auto px-0 py-1 align-top whitespace-normal text-foreground @max-2xl:block @2xl:py-2 @2xl:pr-2"><Name of={e} /></TableHead>
              <TableCell className={cn(cell, "fig @2xl:text-right")}>
                {inline("Value")}
                <span className="text-right">
                  <span className="font-semibold whitespace-nowrap">{e.value?.text ?? "No value"}</span>
                  {e.value && e.value.periodLabel !== page.label && <span className="block text-xs text-muted-foreground">{e.value.periodLabel}</span>}
                </span>
              </TableCell>
              <TableCell className={cell}>
                {inline("Status")}
                <div className="flex min-w-0 flex-col items-start gap-1 text-xs @max-2xl:items-end @max-2xl:text-right">
                  {e.value && <Standing value={e.value} />}
                  <Marks of={e} value={e.value} />
                </div>
              </TableCell>
              <TableCell className={cn(cell, "text-xs text-muted-foreground")}>{inline("Sent by")}<span className="min-w-0 break-words @max-2xl:text-right">{sentBy(e.value) || "Not shown"}</span></TableCell>
              {columns.map((c) => {
                if (c === "change") {
                  const Icon = e.change ? arrow[e.change.direction] : null;
                  return (
                    <TableCell key={c} className={cell}>
                      {inline(COLUMN[c])}
                      {e.change && Icon
                        ? <span className="fig inline-flex items-center gap-1 whitespace-nowrap"><Icon aria-hidden className="size-3.5" />{e.change.direction !== "held" && <span className="sr-only">{e.change.direction} </span>}{e.change.text}</span>
                        : <span className="text-xs text-muted-foreground @max-2xl:text-right">{e.notScored}</span>}
                    </TableCell>
                  );
                }
                if (c === "target") return <TableCell key={c} className={cn(cell, "fig text-muted-foreground")}>{inline(COLUMN[c])}<span className="@max-2xl:text-right">{e.value?.target ?? "None"}</span></TableCell>;
                return (
                  <TableCell key={c} className={cn(cell, "@2xl:w-24")}>
                    {inline(COLUMN[c])}
                    <div className="w-24">{e.points.length > 1 && <Sparkline points={e.points} height={28} tone={tone(e.value)} />}</div>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

function Awaited({ entries }: { entries: FrontAwaited[] }) {
  // The offer itself is kept, so the slide-over and its answer stay when the recorded value takes the row away.
  const [chosen, setChosen] = useState<RecordingOffer | null>(null);
  return (
    <>
      {entries.length > 0 && (
        <section aria-labelledby="front-awaited">
          <h2 id="front-awaited" className={SECTION}>Still to come</h2>
          <ul className="divide-y divide-[var(--border)]">
            {entries.map((a) => (
              <li key={a.metric} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium"><Name of={a} /></p>
                  <p className="text-xs text-muted-foreground">{a.asked.length ? `Asked: ${a.asked.join(", ")}` : a.calculated ? "Worked out from other Metrics" : "No one is asked"}</p>
                  <Marks of={a} />
                </div>
                {a.offer && [a.offer, ...(a.offer.also ?? [])].map((o) => <Button key={o.forWhom?.token ?? 0} variant="outline" size="sm" className="max-md:h-11" onClick={() => setChosen(o)}><Plus aria-hidden /> {forWhomLabel(o) ?? recordLabel(a.span)}</Button>)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {chosen && <RecordSheet offer={chosen} open onOpenChange={(open) => { if (!open) setChosen(null); }} />}
    </>
  );
}

function Quiet({ page }: { page: FrontPage }) {
  const { quiet } = page;
  if (!quiet) return null;
  return (
    <section aria-label="Summary" className="@container border-b border-[var(--border)] pb-6">
      <div className="grid gap-x-8 gap-y-6 @3xl:grid-cols-[5fr_7fr]">
        <div className="@container min-w-0 space-y-3">
          <h2 className={cn(HEADLINE, "text-[clamp(1.5rem,9cqi,3rem)] leading-[1.08]")}>{quiet.headline}</h2>
          {quiet.sentences.map((s) => <p key={s} className="text-base leading-relaxed">{s}</p>)}
        </div>
        {quiet.tiles.length > 0 && (
          <ul className="grid min-w-0 grid-cols-2 content-start gap-4 @4xl:grid-cols-3">
            {quiet.tiles.map((e) => (
              <li key={e.metric} className="min-w-0 space-y-1 border-t border-[var(--border)] pt-2">
                <p className={LABEL}><Name of={e} /></p>
                <p className="fig text-lg font-semibold break-words">{e.value?.text}</p>
                {e.points.length > 1 && <Sparkline points={e.points} height={36} tone={tone(e.value)} />}
                <Marks of={e} value={e.value} standing />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Step({ dashboard, to, children }: { dashboard: number; to: { period: string | null } | null; children: ReactNode }) {
  const look = cn(LABEL, "inline-flex min-h-11 min-w-11 items-center gap-1 whitespace-nowrap");
  if (!to) return <span aria-hidden className={look} />;
  return <Link href={`/dashboards/${dashboard}?view=front${to.period ? `&period=${to.period}` : ""}`} scroll={false} className={cn(look, "text-foreground hover:underline")}>{children}</Link>;
}

/** One dashboard read as a front page. */
export function FrontPageReading({ dashboard, page }: { dashboard: ReadDashboard; page: FrontPage }) {
  const side = page.briefs.length > 0 || Boolean(page.also) || page.layouts.length > 0;
  return (
    <ThemeScope theme={themeDrawn(page.chartData, dashboard)} className="@container mx-auto w-full max-w-6xl rounded-[var(--radius-card)] bg-background px-3 py-4 text-foreground [font-family:var(--font-sans)] sm:px-6">
      <article className="space-y-6">
        <div>
          <header className="grid items-end gap-x-4 gap-y-1 border-b-4 border-double border-foreground pb-2 text-center @2xl:grid-cols-[1fr_minmax(0,3fr)_1fr]">
            <p className={cn(LABEL, "@2xl:text-left")}>{page.cadence}</p>
            <p className={cn(HEADLINE, "order-first text-[clamp(1.5rem,6cqi,3rem)] leading-[1.08] @2xl:order-none")}>{dashboard.name}</p>
            <p className={cn(LABEL, "hidden @2xl:block @2xl:text-right")}>Front page</p>
          </header>
          {page.label && (
            <nav aria-label="Periods" className="flex flex-wrap items-center justify-between gap-x-2 border-b border-[var(--border)]">
              <Step dashboard={dashboard.id} to={page.older}>{page.older && <><ChevronLeft aria-hidden className="size-4" /><span className="sr-only">Earlier: </span>{page.older.label}</>}</Step>
              <span aria-current="page" className="order-first w-full pt-2 text-center text-sm font-semibold [font-family:var(--font-mono)] @md:order-none @md:w-auto @md:pt-0">{page.label}</span>
              <Step dashboard={dashboard.id} to={page.newer}>{page.newer && <><span className="sr-only">Later: </span>{page.newer.label}<ChevronRight aria-hidden className="size-4" /></>}</Step>
            </nav>
          )}
        </div>
        {page.empty && <p className="text-center text-sm text-muted-foreground">This dashboard has no widgets yet.</p>}
        {!page.empty && !page.label && <p className="text-center text-sm text-muted-foreground">No Metric on this dashboard has a value yet.</p>}
        {page.lead && <Lead entry={page.lead} page={page} />}
        <Quiet page={page} />
        {page.stories.length > 0 && <Stories page={page} />}
        {(side || page.table.length > 0 || page.awaited.length > 0) && (
          // In the order a phone reads it; on a wide screen the figures take the broad column on the left.
          <div className={cn("grid gap-x-8 gap-y-8", side && "@5xl:grid-cols-[8fr_4fr] @5xl:items-start")}>
            {side && (
              <div className="min-w-0 space-y-8 @5xl:col-start-2 @5xl:row-start-1">
                {page.briefs.length > 0 && <Briefs entries={page.briefs} />}
                {(page.also || page.layouts.length > 0) && <Also dashboard={dashboard} page={page} />}
              </div>
            )}
            <div className={cn("min-w-0 space-y-8", side && "@5xl:col-start-1 @5xl:row-start-1")}>
              {page.table.length > 0 && <Figures page={page} />}
              <Awaited entries={page.awaited} />
            </div>
          </div>
        )}
        <footer className="border-t-4 border-double border-foreground pt-3 text-center text-xs text-muted-foreground">{CLOSING_LINE}</footer>
      </article>
    </ThemeScope>
  );
}
