// The Schedule (GLOSSARY: Schedule, Action, Home): one timeline of what is coming, what the person asked of others and
// what happened, earliest first, for one calendar quarter (spec 0080, ticket #1641, and the one-timeline change that
// replaced the Days, Asked by me and Timeline views and the week and month calendars). It opens on the current quarter
// from today; the earlier days of it are behind a button, and late items are pinned above whichever quarter is shown.
// The core merges the three readers (`scheduleTimeline`), so the person sees only what they may; every line opens where
// it is done and leads back here (components/back-link.tsx). The old addresses (?view=days|asked|timeline|todo) and the
// Actions page redirect here. Home's "Waiting for you" is what is the person's own to do now; this page keeps the
// Share Proposals waiting for confirmation and the Calendar Link (ticket #243).
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { parseQuarter, quarterName, scheduleTimeline, shiftQuarter, TIMELINE_GROUPS, type TimelineGroup } from "@ziffr/core/schedule-timeline";
import { workspaceQuickAdd } from "@ziffr/core/workspace-settings";
import { myCalendarLink } from "@ziffr/core/calendar-links";
import { listShareProposals } from "@ziffr/core/share-proposals";
import { listDeckMails } from "@ziffr/core/deck-mails";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { ShareProposalButtons } from "@/components/share-proposal-buttons";
import { ProposalFacts, proposalTitle } from "@/components/share-proposal-summary";
import { cn } from "@/lib/utils";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfileMap } from "@/lib/data";
import { CalendarLink } from "./calendar-link";
import { Pick, ShowToggles, href, type Params } from "./choices";
import { PhoneFilters } from "./filters-sheet";
import { JumpSheet } from "./jump-sheet";
import { Days, Rows } from "./timeline-view";

const GROUP_IDS = TIMELINE_GROUPS.map((g) => g.id);
/** The Show choice in the address: the groups named, in the normal order; none or all of them is the same, everything. */
function groupsOf(v: string | string[] | undefined): TimelineGroup[] {
  const named = new Set((Array.isArray(v) ? v : [v ?? ""]).flatMap((s) => s.split(",")));
  const some = GROUP_IDS.filter((g) => named.has(g));
  return some.length === GROUP_IDS.length ? [] : some;
}
const num = (s?: string) => (s && /^\d{1,9}$/.test(s) ? Number(s) : null);

type Raw = Record<string, string | string[] | undefined>;

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Raw> }) {
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as string[])[0] : (raw[k] as string | undefined));
  // The old views and filters: Asked by me and Timeline are the Show choice now; Days and the old "To do" are the default.
  if (["view", "kind", "ahead", "period"].some((k) => raw[k] !== undefined)) {
    redirect(href({ q: one("q"), workflow: one("workflow"), metric: one("metric") }, { show: one("view") === "asked" ? "asked" : one("view") === "timeline" ? "activity" : "" }));
  }
  const actor = await currentActor();
  const show = groupsOf(raw.show);
  const workflowId = num(one("workflow"));
  const metricId = num(one("metric"));
  const quarter = parseQuarter(one("q"));
  const earlier = one("earlier") === "1";
  const [tl, people, link, demo, proposals, quickAddOn, deckMails] = await Promise.all([
    scheduleTimeline(actor, { quarter, earlier, show, workflowId, metricId }),
    getProfileMap(),
    myCalendarLink(actor),
    isDemo(),
    listShareProposals(actor),
    workspaceQuickAdd(actor),
    listDeckMails(actor),
  ]);
  const quickAdd = !demo && quickAddOn;
  const current = tl.quarter === tl.today.slice(0, 4) + "-Q" + (Math.floor((Number(tl.today.slice(5, 7)) - 1) / 3) + 1);
  // The address of this timeline: rows lead back to it, and every link below changes one choice of it.
  const sp: Params = { q: quarter && !current ? tl.quarter : "", earlier: earlier ? "1" : "", show: show.join(","), workflow: workflowId ? String(workflowId) : "", metric: metricId ? String(metricId) : "" };
  const address = href(sp, {});
  const goTo = (q: string) => href(sp, { q: q === tl.quarter ? "" : q, earlier: "" });
  const prev = shiftQuarter(tl.quarter, -1);
  const next = shiftQuarter(tl.quarter, 1);
  const todayQuarter = shiftQuarter(tl.quarter, 0) === tl.quarter && current ? tl.quarter : "";
  const showNeeds = !show.length || show.includes("needs");
  const nothingAtAll = !tl.pinned.length && !tl.rows.length && !(showNeeds && (proposals.length || deckMails.length));
  const filterBase = { q: sp.q ?? "", earlier: sp.earlier ?? "" };
  const workflows = tl.workflows.map((w) => ({ id: String(w.id), label: w.name }));
  const metrics = tl.metrics.map((m) => ({ id: String(m.id), label: m.name }));
  const quarters = [-2, -1, 0, 1, 2, 3, 4].map((by) => {
    const id = shiftQuarter(tl.today.slice(0, 4) + "-Q" + (Math.floor((Number(tl.today.slice(5, 7)) - 1) / 3) + 1), by);
    return { id, label: quarterName(id), href: href(sp, { q: by === 0 ? "" : id, earlier: "" }), current: id === tl.quarter };
  });
  void todayQuarter;
  return (
    <>
      <PageHeader title="Schedule" sub="What is coming, what you asked of others, and what happened">
        {quickAdd && (
          <>
            <Link href="/send" aria-label="Send a value" className={cn(buttonVariants({ variant: "outline", size: "icon" }), "size-11 md:hidden")}><Plus aria-hidden className="size-5" /></Link>
            <Link href="/send" className={cn(buttonVariants({ variant: "outline" }), "max-md:hidden")}>Send a value</Link>
          </>
        )}
      </PageHeader>
      <div className="max-w-3xl space-y-4">
        {/* One control row. Phone: the quarter (its name opens Jump to) with light arrows, and Filters. From md up: the quarter's arrows and Today, with Show, Workflow and Metric inline. */}
        <PhoneFilters
          base={filterBase}
          clearHref={href(filterBase, {})}
          filters={[
            { name: "show", label: "Show", value: show.join(","), multi: true, options: TIMELINE_GROUPS, removeHref: href(sp, { show: "" }) },
            { name: "workflow", label: "Workflow", value: sp.workflow ?? "", options: workflows, removeHref: href(sp, { workflow: "" }) },
            { name: "metric", label: "Metric", value: sp.metric ?? "", options: metrics, removeHref: href(sp, { metric: "" }) },
          ]}
        >
          <Link href={goTo(prev)} aria-label="Previous quarter" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11")}><ChevronLeft aria-hidden className="size-5" /></Link>
          <JumpSheet label={quarterName(tl.quarter)} quarters={quarters} todayHref={href(sp, { q: "", earlier: "" })} />
          <Link href={goTo(next)} aria-label="Next quarter" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11")}><ChevronRight aria-hidden className="size-5" /></Link>
        </PhoneFilters>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 max-md:hidden">
          <div className="flex items-center gap-1">
            <Link href={goTo(prev)} aria-label="Previous quarter" className={buttonVariants({ variant: "ghost", size: "icon" })}><ChevronLeft aria-hidden className="size-4" /></Link>
            <h2 className="text-base font-semibold" aria-live="polite">{quarterName(tl.quarter)}</h2>
            <Link href={goTo(next)} aria-label="Next quarter" className={buttonVariants({ variant: "ghost", size: "icon" })}><ChevronRight aria-hidden className="size-4" /></Link>
            {!(current && !earlier) && <Link href={href(sp, { q: "", earlier: "" })} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "ml-1")}>Today</Link>}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <ShowToggles options={TIMELINE_GROUPS} chosen={show.length ? show : GROUP_IDS} make={(next2) => href(sp, { show: next2.length === GROUP_IDS.length || !next2.length ? "" : GROUP_IDS.filter((g) => next2.includes(g)).join(",") })} />
            <Pick name="workflow" label="Workflow" value={sp.workflow ?? ""} options={workflows} sp={sp} />
            <Pick name="metric" label="Metric" value={sp.metric ?? ""} options={metrics} sp={sp} />
          </div>
        </div>

        {showNeeds && proposals.length > 0 && (
          <section aria-label="Share Proposals">
            <h2 className="mb-2 text-sm font-semibold">Waiting for your confirmation <span className="font-normal text-muted-foreground">{proposals.length}</span></h2>
            <p className="mb-2 text-xs text-muted-foreground">An assistant or program prepared these. Nothing is shared or sent until you confirm.</p>
            <ul className="overflow-hidden stock rounded-[var(--radius-card)]">
              {proposals.map((p) => (
                <li key={p.id} className="space-y-3 border-b border-border px-4 py-3 last:border-0">
                  <p className="font-medium">{proposalTitle(p)}</p>
                  <ProposalFacts p={p} />
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href={`/actions/share/${p.id}?back=${encodeURIComponent(address)}`} className="text-sm font-medium underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">{p.kind === "view_link" ? "See what they will see, and confirm" : "Review and confirm"}</Link>
                    <ShareProposalButtons id={p.id} showConfirm={false} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {showNeeds && deckMails.length > 0 && (
          <section aria-label="Decks to send">
            <h2 className="mb-2 text-sm font-semibold">Decks waiting for your Send <span className="font-normal text-muted-foreground">{deckMails.length}</span></h2>
            <ul className="overflow-hidden stock rounded-[var(--radius-card)]">
              {deckMails.map((m) => (
                <li key={m.id} className="border-b border-border px-4 py-1 last:border-0">
                  <Link href={`/actions/deck/${m.id}?back=${encodeURIComponent(address)}`} className="flex min-h-11 items-center break-words text-sm font-medium underline">Send “{m.deck.name}” to {m.recipient}?</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tl.pinned.length > 0 && (
          <section aria-label="Late">
            <h2 className="mb-1 text-xs font-medium text-muted-foreground">Late · {tl.pinned.length}</h2>
            <Rows rows={tl.pinned} people={people} address={address} />
          </section>
        )}

        {tl.hasEarlier && <Link href={href(sp, { earlier: "1" })} className="-mb-3 inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground hover:underline">Earlier this quarter</Link>}

        {nothingAtAll && <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 text-sm text-muted-foreground">{earlier || !current ? "Nothing in this quarter." : "Nothing in the rest of this quarter."}</p>}
        {!nothingAtAll && <Days rows={tl.rows} from={tl.from} today={tl.today} people={people} address={address} />}

        <Link href={goTo(next)} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline">Next quarter<ChevronRight aria-hidden className="size-4" /></Link>
        <CalendarLink link={link} demo={demo} />
      </div>
    </>
  );
}

