"use client";
// GLOSSARY: Schedule, Action. The Schedule's look-ahead as the person sees it: one headline with one button, the lines
// grouped by time, each one plain line that opens in place. It draws what the server gave and nothing more: every line
// was chosen by the core for what this person may see, and carries only the words and the one address it needs.
// A line that needs the person has a dot and stronger text, and says so in words for a screen reader, never by colour alone.
import { useState } from "react";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PickSelect } from "./pick-select";
import { RhythmCard } from "./rhythm-card";
import type { RhythmChoices } from "@ziffr/core/schedule-rhythm";

/** One line: when, what, the quiet note on the right, the longer words shown when it opens, and where it opens. */
export type Item = { id: string; when: string; text: string; right: string; needsMe: boolean; detail: string | null; open: string | null; openLabel: string; fillIn: string | null; checkFeed: string | null };
/** A group of lines under a heading. */
export type ViewGroup = { id: string; label: string; late: boolean; items: Item[] };
type Option = { id: string; label: string };

function Line({ item, open, toggle }: { item: Item; open: boolean; toggle: () => void }) {
  const expandable = Boolean(item.detail || item.open || item.fillIn);
  const body = (
    <>
      <span className={cn("whitespace-nowrap text-[13px] tabular-nums", item.needsMe ? "text-foreground" : "text-muted-foreground")}>{item.when}</span>
      <span className={cn("relative min-w-0 pl-4 [overflow-wrap:anywhere]", item.needsMe ? "font-semibold text-foreground" : "text-muted-foreground")}>
        {item.needsMe && <><span aria-hidden className="absolute top-[.62em] left-0 size-[7px] rounded-full bg-[var(--ring)]" /><span className="sr-only">Needs you: </span></>}
        {item.text}
      </span>
      {item.right && <span className="col-start-2 pl-4 text-[13px] text-muted-foreground [overflow-wrap:anywhere] md:col-start-3 md:pl-0 md:text-right">{item.right}</span>}
    </>
  );
  const grid = "h-auto justify-items-stretch justify-start whitespace-normal rounded-none px-0 font-normal hover:bg-transparent grid min-h-14 w-full grid-cols-[4.75rem_minmax(0,1fr)] text-sm items-baseline gap-x-4 py-3.5 text-left md:grid-cols-[5.5rem_minmax(0,1fr)_auto]";
  return (
    <li id={`row-${item.id}`} className="scroll-mt-24 border-b border-[var(--border)]">
      {expandable ? <Button type="button" variant="ghost" aria-expanded={open} onClick={toggle} className={grid}>{body}</Button> : <div className={grid}>{body}</div>}
      {open && expandable && (
        <div className="space-y-3 pb-5 md:pl-[6.5rem]">
          {item.detail && <p className="text-sm [overflow-wrap:anywhere]">{item.detail}</p>}
          <div className="flex flex-wrap items-center gap-x-4">
            {item.open && <Link href={item.open} className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>{item.openLabel}</Link>}
            {item.checkFeed && <Link href={item.checkFeed} className="inline-flex min-h-11 items-center text-[13px] underline underline-offset-4">Check the feed</Link>}
            {item.fillIn && <Link href={item.fillIn} className="inline-flex min-h-11 items-center text-[13px] text-muted-foreground underline underline-offset-4">Fill in the value</Link>}
          </div>
        </div>
      )}
    </li>
  );
}

/** The page body: headline and button, the quiet controls, the groups and, if asked for, what happened. */
export function ScheduleView(props: {
  /** False when Waiting for you stands above: its count is then the one the page says. */
  headline?: boolean;
  /** The Metrics without a Workflow, given when nothing is scheduled: their card stands in for the empty one. */
  rhythm?: RhythmChoices | null;
  nowIds: string[]; groups: ViewGroup[]; past: Item[]; today: string;
  mine: boolean; mineHref: string; hidden: Record<string, string>;
  workflows: Option[]; metrics: Option[]; workflow: string; metric: string; filtered: boolean; openAtStart: string[];
}) {
  const [opened, setOpened] = useState<Set<string>>(new Set(props.openAtStart));
  const [showPast, setShowPast] = useState(false);
  const [showFilter, setShowFilter] = useState(props.filtered);
  const flip = (id: string) => setOpened((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const n = props.nowIds.length;
  const openThem = () => {
    setOpened((s) => new Set([...s, ...props.nowIds]));
    // After the lines have opened, bring the first to the top.
    requestAnimationFrame(() => document.getElementById(`row-${props.nowIds[0]}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const link = "h-auto min-h-11 min-w-11 justify-center rounded-none px-0 font-normal hover:bg-transparent text-[13px] text-muted-foreground underline underline-offset-[3px] decoration-[var(--input)] hover:text-foreground";
  const empty = !props.groups.length;
  // Nothing at all and no filter: a calm card instead of a headline that says nothing, then the switches below it.
  const bare = empty && !props.filtered && n === 0 && props.headline !== false;
  return (
    <>
      {bare && props.rhythm?.rows.length ? <RhythmCard choices={props.rhythm} others={props.mine ? props.mineHref : null} /> : bare && (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-10 text-center max-md:p-6">
          <CalendarCheck aria-hidden className="mx-auto mb-3 size-7 text-muted-foreground" />
          <p className="font-medium">Nothing is scheduled for you</p>
          <p className="mx-auto mt-1 max-w-prose text-sm text-muted-foreground">Requests for values, and what you asked of others, appear here as they come up, soonest first.</p>
          <Link href="/metrics" className={buttonVariants({ variant: "outline", className: "mt-4 min-h-11" })}>See your Metrics</Link>
          {props.mine && <p className="mt-3 text-sm"><Link href={props.mineHref} className="inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-[3px]">Include what others have scheduled</Link></p>}
        </div>
      )}
      {!bare && props.headline === false && <h2 className="text-base font-semibold">Coming up</h2>}
      {!bare && props.headline !== false && <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <p className="text-2xl font-semibold tracking-tight max-md:w-full md:text-[26px]">{n === 0 ? "Nothing needs you now" : n === 1 ? "1 thing needs you now" : `${n} things need you now`}</p>
        {n > 0 && <Button type="button" onClick={openThem} className="h-11 px-5 max-md:w-full">Open {n === 1 ? "it" : "them"}</Button>}
      </div>
      <p className="mt-2.5 text-[13px] text-muted-foreground">The rest is what is coming, soonest first.</p>
      </>}

      {!bare && <>
      <div className={cn(props.headline === false ? "mt-1" : "mt-7", "flex flex-wrap items-center gap-x-5 text-[13px] text-muted-foreground")}>
        <Link href={props.mineHref} role="switch" aria-checked={props.mine} className="inline-flex min-h-11 items-center gap-2.5">
          <span aria-hidden className={cn("relative h-5 w-[34px] flex-none rounded-full border", props.mine ? "border-foreground bg-foreground" : "border-[var(--input)]")}>
            <span className={cn("absolute top-[2px] size-[14px] rounded-full", props.mine ? "left-4 bg-background" : "left-0.5 bg-[var(--input)]")} />
          </span>
          Only mine
        </Link>
        <Button type="button" variant="ghost" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)} className={link}>{showPast ? "Hide what happened" : "Show what happened"}</Button>
        <Button type="button" variant="ghost" aria-expanded={showFilter} onClick={() => setShowFilter((v) => !v)} className={link}>Filter</Button>
      </div>
      {showFilter && (
        <form action="/schedule" className="mt-1 flex flex-wrap gap-3">
          {Object.entries(props.hidden).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <PickSelect id="pick-workflow" name="workflow" defaultValue={props.workflow} aria-label="Workflow" className="max-md:w-full md:w-auto">
            <option value="">All Workflows</option>
            {props.workflows.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </PickSelect>
          <PickSelect id="pick-metric" name="metric" defaultValue={props.metric} aria-label="Metric" className="max-md:w-full md:w-auto">
            <option value="">All Metrics</option>
            {props.metrics.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </PickSelect>
          <noscript><Button type="submit" variant="outline" className="min-h-11">Show</Button></noscript>
        </form>
      )}
      </>}

      {showPast && (
        <section aria-label="What happened" className="mt-9">
          <h2 className="border-b border-[var(--border)] pb-2 text-[13px] font-semibold text-muted-foreground">What happened</h2>
          {props.past.length ? <ul>{props.past.map((i) => <Line key={i.id} item={i} open={opened.has(i.id)} toggle={() => flip(i.id)} />)}</ul> : <p className="py-3 text-sm text-muted-foreground">Nothing happened lately that you may see.</p>}
        </section>
      )}

      {props.groups.map((g) => (
        <section key={g.id} aria-label={g.label} className="mt-9">
          <h2 className={cn("border-b border-[var(--border)] pb-2 text-[13px] font-semibold", g.late ? "text-destructive" : "text-muted-foreground")}>{g.label}</h2>
          <ul>{g.items.map((i) => <Line key={i.id} item={i} open={opened.has(i.id)} toggle={() => flip(i.id)} />)}</ul>
        </section>
      ))}
      {empty && !bare && <p className="mt-9 text-sm text-muted-foreground">{props.filtered ? "Nothing matches. Change the filter." : "Nothing is coming up that you may see."}</p>}
    </>
  );
}
