// The Schedule (GLOSSARY: Schedule, Action, Home): what is coming and what the person asked of others, in three views
// switched at the top: Days (opens first), Asked by me and Timeline (spec 0080, ticket #1641). The old Actions page
// redirects here; the old "To do" address (?view=todo) opens Days. What is the person's own to do now is Home's
// "Waiting for you"; Days still lists it by date, and keeps what Home does not hold: the Share Proposals waiting for
// confirmation and the Calendar Link (ticket #243). It shows the core's Schedule as it is; every entry links to where
// it is done (spec 0027, ticket #242; GLOSSARY: Due Date, Stand-in, Approval, Task, Question).
import Link from "next/link";
import { LinkPressed } from "@/components/link-pressed";
import { addDays, format, parseISO } from "date-fns";
import { entryTitle, schedule, type ScheduleEntry } from "@ziffr/core/schedule";
import { localTime, workspaceClock } from "@ziffr/core/workspace-clock";
import { workspaceQuickAdd } from "@ziffr/core/workspace-settings";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { myCalendarLink } from "@ziffr/core/calendar-links";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { calendarSpan } from "@ziffr/core/schedule-calendar";
import { CalendarLink } from "./calendar-link";
import { ScheduleViews, type Duty } from "./views";
import { PageHeader } from "@/components/page-header";
import { actionsAskedByMe, actionsTimeline } from "@ziffr/core/actions-overview";
import { listShareProposals } from "@ziffr/core/share-proposals";
import { getProfileMap } from "@/lib/data";
import { ShareProposalButtons } from "@/components/share-proposal-buttons";
import { ProposalFacts, proposalTitle } from "@/components/share-proposal-summary";
import { AskedView } from "./asked-view";
import { TimelineList } from "./timeline-view";
import { Choices, Pick, href, type Params } from "./choices";
import { PhoneFilters } from "./filters-sheet";
import { periodRecordUrl } from "@/lib/period-record-url";

/** How many days ahead the page shows, today included. */
const DAYS_SHOWN = 14;

const dayName = (d: string) => format(parseISO(d), "EEE d MMM");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** When the earliest reminder goes out, counted in days before the Due Date. */
const reminderDay = (daysBefore: number) => (daysBefore === 0 ? "on the due date" : daysBefore === 1 ? "the day before" : `${daysBefore} days before`);

/** What else to say about an entry, in a few words. */
function notes(e: ScheduleEntry): string[] {
  const out: string[] = [];
  if (e.overdue) out.push(`${e.date ? `${e.kind === "approval" ? "asked" : "due"} ${dayName(e.date)}, ` : ""}${plural(e.overdueWorkingDays, "working day")} late`);
  if (e.standingInFor) out.push(`standing in for ${e.standingInFor.name}`);
  if (e.noDueDate) out.push("no Due Date set");
  if (e.escalation) out.push("Escalation");
  if (e.kind === "value_due" && !e.overdue && e.remindDaysBefore !== null) out.push(`Ziffr reminds you ${reminderDay(e.remindDaysBefore)}`);
  if (e.text && e.kind !== "value_due") out.push(`${e.metric?.name ?? e.workflow?.name}, ${e.period.label}`);
  return out;
}

function Entries({ list }: { list: ScheduleEntry[] }) {
  return (
    <ul className="overflow-hidden stock rounded-[var(--radius-card)]">
      {list.map((e, i) => (
        <li key={`${e.kind}-${e.metric?.id ?? `w${e.workflow?.id}`}-${e.period.start}-${e.actionId ?? ""}-${e.standingInFor?.id ?? ""}-${i}`} className="border-b border-border last:border-0">
          <Link href={e.path} className="relative flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 hover:bg-[var(--muted)]">
            <span className="min-w-[12rem] flex-1 font-medium">{entryTitle(e)}</span>
            <span className="text-xs text-muted-foreground">{notes(e).join(" · ")}</span>
            <LinkPressed />
          </Link>
          {/* An Escalation says a value is missing: its Metric's owner may enter it for the submitter from the Period Record, where the core shows the button only if filling in is open (spec 0046). */}
          {e.mayFillIn && e.metric && <Link href={`${periodRecordUrl(e.metric.slug, e.period.start)}#fill-in`} className="mb-3 ml-4 inline-block text-xs underline">Fill in the value…</Link>}
        </li>
      ))}
    </ul>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">{title}{hint && <span className="font-normal text-muted-foreground"> {hint}</span>}</h2>
      {children}
    </section>
  );
}

/** A duty as a calendar chip needs it: its words, its day and where it opens, nothing more than the list shows. */
// The key carries the date, the stand-in and the position: the same Metric and period can appear twice (own and stood-in-for), and React needs each child unique.
const duty = (e: ScheduleEntry, i: number): Duty => ({ key: `${e.kind}-${e.metric?.id ?? `w${e.workflow?.id}`}-${e.period.start}-${e.actionId ?? ""}-${e.date ?? ""}-${e.standingInFor?.id ?? ""}-${i}`, kind: e.kind, title: entryTitle(e), date: e.date!, overdue: e.overdue, lateDays: e.overdueWorkingDays, path: e.path });

const KINDS = [{ id: "", label: "All" }, { id: "value_due", label: "Values" }, { id: "approval", label: "Approvals" }, { id: "task", label: "Tasks" }, { id: "question", label: "Questions" }];

/** Days: values to submit, Approvals, Tasks and Questions waiting for the person, overdue first, then by Due Date. */
async function Days({ sp }: { sp: Params }) {
  const actor = await currentActor();
  const kind = KINDS.some((k) => k.id && k.id === sp.kind) ? sp.kind : "";
  const only = (list: ScheduleEntry[]) => (kind ? list.filter((e) => e.kind === kind) : list);
  // Today is the Workspace's, as the core counts it.
  const { timeZone, weekStart } = await workspaceClock(actor);
  const today = localTime(new Date(), timeZone).day;
  // One fetch serves the list (its next 14 days) and the week and month views (from this week on): the same function.
  const span = calendarSpan(today, weekStart);
  const [s0, link, demo, proposals] = await Promise.all([schedule(actor, span), myCalendarLink(actor), isDemo(), listShareProposals(actor)]);
  // Answered Questions to close are Home's and "Asked by me"; they are not repeated here.
  const s = { ...s0, overdue: only(s0.overdue), days: s0.days.map((d) => ({ ...d, entries: only(d.entries) })).filter((d) => d.entries.length), undated: only(s0.undated) };
  // "Show the next 3 months" lists as far as the core was asked (the span of the week and month views).
  const more = sp.ahead === "3m";
  const listDays = s.days.filter((d) => d.date <= (more ? span.to : format(addDays(parseISO(today), DAYS_SHOWN - 1), "yyyy-MM-dd")));
  const nothing = !s.overdue.length && !listDays.length && !s.undated.length;
  return (
    <>
      <div className="space-y-6">
        {/* On a phone the kinds are one Filters button and a sheet; from md up they stay the row of links. */}
        <div className="max-md:hidden"><Choices label="Kind" current={kind ?? ""} options={KINDS} make={(id) => href(sp, { kind: id })} /></div>
        <PhoneFilters
          base={{ ...sp, kind: "" }}
          clearHref={href(sp, { kind: "" })}
          filters={[{ name: "kind", label: "Kind", value: kind ?? "", options: KINDS.filter((k) => k.id), removeHref: href(sp, { kind: "" }) }]}
        />
        {proposals.length > 0 && (
          <section aria-label="Share Proposals">
            <h2 className="mb-2 text-sm font-semibold">Waiting for your confirmation <span className="font-normal text-muted-foreground">{proposals.length}</span></h2>
            <p className="mb-2 text-xs text-muted-foreground">An assistant or program prepared these. Nothing is shared or sent until you confirm.</p>
            <ul className="overflow-hidden stock rounded-[var(--radius-card)]">
              {proposals.map((p) => (
                <li key={p.id} className="space-y-3 border-b border-border px-4 py-3 last:border-0">
                  <p className="font-medium">{proposalTitle(p)}</p>
                  <ProposalFacts p={p} />
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href={`/actions/share/${p.id}`} className="text-sm font-medium underline">{p.kind === "view_link" ? "See what they will see, and confirm" : "Review and confirm"}</Link>
                    <ShareProposalButtons id={p.id} showConfirm={false} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ScheduleViews
          person={s.personId}
          today={s.today}
          span={span}
          weekStart={weekStart}
          overdue={s.overdue.map((e, i) => duty(e, i))}
          days={s.days.map((d, di) => ({ date: d.date, entries: d.entries.map((e, i) => duty(e, di * 1000 + i)) }))}
          // The key is for React, not the list: an element passed from here into the client ScheduleViews' child array counts as an unkeyed child in dev, and the console logs "unique key" on every load.
          list={
            <div key="list" className="space-y-6">
              {nothing && <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 text-sm text-muted-foreground">{more ? "Nothing in the next 3 months." : `Nothing in the next ${DAYS_SHOWN} days.`}</p>}
              {s.overdue.length > 0 && <Section title="Overdue" hint={String(s.overdue.length)}><Entries list={s.overdue} /></Section>}
              {listDays.map((d) => (
                <Section key={d.date} title={d.date === s.today ? `Today, ${dayName(d.date)}` : dayName(d.date)} hint={d.date === s.today ? "on Home" : undefined}><Entries list={d.entries} /></Section>
              ))}
              {!nothing && !listDays.length && <p className="text-sm text-muted-foreground">Nothing due in the next {more ? "3 months" : `${DAYS_SHOWN} days`}.</p>}
              {!more && <Link href={href(sp, { ahead: "3m" })} className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11")}>Show the next 3 months</Link>}
            </div>
          }
        />
        {s.undated.length > 0 && <Section title="No date" hint="Tasks without a due date and Questions"><Entries list={s.undated} /></Section>}
        <CalendarLink link={link} demo={demo} />
      </div>
    </>
  );
}

const VIEWS = [{ id: "days", label: "Days" }, { id: "asked", label: "Asked by me" }, { id: "timeline", label: "Timeline" }];

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const view = sp.view === "asked" || sp.view === "timeline" ? sp.view : "days";
  const num = (s?: string) => (s && /^\d{1,9}$/.test(s) ? Number(s) : null);
  const day = sp.period && /^\d{4}-\d{2}-\d{2}$/.test(sp.period) ? sp.period : null;
  const actor = await currentActor();
  // Sending without being asked (spec 0077): offered where the Workspace takes it, so never in the demo.
  const quickAdd = !(await isDemo()) && (await workspaceQuickAdd(actor));
  return (
    <>
      <PageHeader title="Schedule" sub="What is coming, and what you asked of others">
        {quickAdd && <Link href="/send" className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11")}>Send a value</Link>}
      </PageHeader>
      <div className="space-y-6">
        <Choices label="View" current={view} options={VIEWS} make={(id) => href({}, { view: id === "days" ? "" : id })} />
        {view === "days" && <Days sp={sp} />}
        {view === "asked" && <AskedView rows={await actionsAskedByMe(actor)} people={await getProfileMap()} />}
        {view === "timeline" && await (async () => {
          const timeline = await actionsTimeline(actor, { workflowId: num(sp.workflow), metricId: num(sp.metric), period: day });
          const base = { ...sp, view: "timeline" };
          return (
            <>
              <PhoneFilters
                base={base}
                clearHref={href(base, { workflow: "", metric: "", period: "" })}
                filters={[
                  { name: "workflow", label: "Workflow", value: sp.workflow ?? "", options: timeline.workflows.map((w) => ({ id: String(w.id), label: w.name })), removeHref: href(base, { workflow: "" }) },
                  { name: "metric", label: "Metric", value: sp.metric ?? "", options: timeline.metrics.map((m) => ({ id: String(m.id), label: m.name })), removeHref: href(base, { metric: "" }) },
                  { name: "period", label: "Period", value: day ?? "", options: timeline.periods.map((p) => ({ id: p.start, label: p.label })), removeHref: href(base, { period: "" }) },
                ]}
              />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 max-md:hidden">
                <Pick name="workflow" label="Workflow" value={sp.workflow ?? ""} options={timeline.workflows.map((w) => ({ id: String(w.id), label: w.name }))} sp={base} />
                <Pick name="metric" label="Metric" value={sp.metric ?? ""} options={timeline.metrics.map((m) => ({ id: String(m.id), label: m.name }))} sp={base} />
                <Pick name="period" label="Period" value={day ?? ""} options={timeline.periods.map((p) => ({ id: p.start, label: p.label }))} sp={base} />
              </div>
              <TimelineList timeline={timeline} />
            </>
          );
        })()}
      </div>
    </>
  );
}
