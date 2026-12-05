// The Schedule's one timeline (GLOSSARY: Schedule, Action, Period Timeline): lines grouped by day, earliest first, under
// sticky day headings; late ones are drawn apart by the page. The core decides what this viewer may see and where a
// line opens; this only draws it. Flat on a thin line with dots, no card. A whole line is the link (44 px tall) with a faint chevron; a line without a path
// is plain text. Each line has an id so a page it opened can lead back to it. Neutral dots; a line that needs attention or
// is finished also says so in words and a mark, never by colour alone.
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { addDays, format, parseISO } from "date-fns";
import type { TimelineRow } from "@ziffr/core/schedule-timeline";
import type { Profile } from "@ziffr/core/types";
import { LinkPressed } from "@/components/link-pressed";
import { StatusBadge } from "@/components/status";
import { withBack } from "@/components/back-link";
import { periodRecordUrl } from "@/lib/period-record-url";
import { cn } from "@/lib/utils";

const dayName = (d: string) => format(parseISO(d), "EEE d MMM");

/** The lines grouped by day, in the order given; lines without a day are left out (the page draws those as late). */
function byDay(rows: TimelineRow[]) {
  const days: { day: string; rows: TimelineRow[] }[] = [];
  for (const r of rows) {
    if (r.day === null) continue;
    const last = days.at(-1);
    if (last?.day === r.day) last.rows.push(r);
    else days.push({ day: r.day, rows: [r] });
  }
  return days;
}

function Body({ r, people }: { r: TimelineRow; people: Record<string, Profile | undefined> }) {
  return (
    <>
      {r.time && <span className="w-11 shrink-0 text-xs tabular-nums text-muted-foreground">{r.time}</span>}
      <span className="min-w-0 flex-1">
        <span className={cn("block [overflow-wrap:anywhere]", r.group !== "activity" && "font-medium", r.asked?.done && "text-muted-foreground")}>
          {r.asked && <span className="mr-2 inline-flex align-middle"><StatusBadge status={r.asked.status} kind={r.asked.kind} size="sm" /></span>}
          {r.text}
          {r.tone === "attention" && <span className="ml-2 rounded-[var(--radius-control)] border border-foreground px-1.5 text-xs font-medium">Needs attention</span>}
          {r.tone === "finished" && <Check aria-label="Finished" className="ml-1.5 inline size-3.5 text-muted-foreground" />}
        </span>
        {(r.note || r.asked) && (
          <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {r.asked && <>You asked {people[r.asked.assigneeId]?.name ?? "someone"}{r.note ? " · " : ""}</>}
            {r.note}
          </span>
        )}
      </span>
    </>
  );
}

/** One line on the thin vertical line: a link when it has a path (with the way back to this timeline), else plain text. `address` is the timeline's own address. */
function Row({ r, people, address }: { r: TimelineRow; people: Record<string, Profile | undefined>; address: string }) {
  return (
    <li id={`row-${r.id}`} className="relative scroll-mt-24 pl-4">
      <span aria-hidden className={cn("absolute top-[1.1rem] left-0 size-[7px] rounded-full border bg-background", r.tone === "attention" ? "border-foreground bg-foreground" : "border-[var(--border)]")} />
      {r.path ? (
        <Link href={withBack(r.path, address, r.id)} className="relative flex min-h-11 items-center gap-3 py-2.5 hover:bg-[var(--muted)]">
          <Body r={r} people={people} />
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/40" />
          <LinkPressed />
        </Link>
      ) : (
        <div className="flex min-h-11 items-center gap-3 py-2.5"><Body r={r} people={people} /></div>
      )}
      {/* An Escalation says a value is missing: its Metric's owner may enter it for the submitter from the Period Record, where the core shows the button only if filling in is open (spec 0046). */}
      {r.fillIn && <Link href={`${periodRecordUrl(r.fillIn.slug, r.fillIn.period)}#fill-in`} className="mb-2 inline-block text-xs underline max-sm:flex max-sm:min-h-11 max-sm:items-center">Fill in the value…</Link>}
    </li>
  );
}

/** Flat lines on one thin vertical line, no card. */
export function Rows({ rows, people, address }: { rows: TimelineRow[]; people: Record<string, Profile | undefined>; address: string }) {
  return <ul className="relative before:absolute before:top-4 before:bottom-4 before:left-[3px] before:w-px before:bg-[var(--border)]">{rows.map((r) => <Row key={r.id} r={r} people={people} address={address} />)}</ul>;
}

/** The days: a sticky heading per day with its lines, and one line where a stretch of days has nothing ("Nothing until 14 Dec"). Days with nothing are not drawn. */
export function Days({ rows, from, today, people, address }: { rows: TimelineRow[]; from: string; today: string; people: Record<string, Profile | undefined>; address: string }) {
  const days = byDay(rows);
  if (!days.length) return <p className="py-2 text-sm text-muted-foreground">Nothing in the rest of this quarter.</p>;
  const nothingUntil = (next: string) => <p key={`gap-${next}`} className="py-1 pl-4 text-xs text-muted-foreground">Nothing until {format(parseISO(next), "d MMM")}</p>;
  const dayAfter = (d: string) => format(addDays(parseISO(d), 1), "yyyy-MM-dd");
  return (
    <div className="space-y-2">
      {days[0].day > from && nothingUntil(days[0].day)}
      {days.map((d, i) => (
        <div key={d.day} className="space-y-2">
          <section aria-label={dayName(d.day)}>
            <h3 className="sticky top-0 z-10 bg-background py-1.5 text-xs font-medium text-muted-foreground">{d.day === today ? `Today, ${dayName(d.day)}` : dayName(d.day)}</h3>
            <Rows rows={d.rows} people={people} address={address} />
          </section>
          {days[i + 1] && days[i + 1].day > dayAfter(d.day) && nothingUntil(days[i + 1].day)}
        </div>
      ))}
    </div>
  );
}
