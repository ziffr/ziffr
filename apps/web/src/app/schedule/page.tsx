// The Schedule (GLOSSARY: Schedule, Action, Home): a calm look-ahead of what is coming, what the person asked of others and
// what happened (spec 0080, ticket #3119). One headline says how many things need the person now, with one button;
// below, the lines are grouped Late, This week, Next week, Later in <month> and next month, one plain line each, and a
// line opens in place. The core merges the three readers (`scheduleTimeline`), so the person sees only what they may:
// this page cuts what it gives into groups and adds no reading of its own, and sends the browser only the words and the
// one address each line needs. The old addresses (?view=…, ?q=…) still open the Schedule; the Actions page redirects here.
// On top, unfiltered, is "Waiting for you": what is the person's own to do now, with the same actions in place as Home and
// the same count as the menu badge (the core's `waitingForYou`). This page also keeps the Share Proposals waiting for
// confirmation and the Calendar Link (ticket #243).
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { rhythmChoices } from "@ziffr/core/schedule-rhythm";
import { quarterOf, scheduleTimeline, type TimelineRow } from "@ziffr/core/schedule-timeline";
import { workspaceQuickAdd } from "@ziffr/core/workspace-settings";
import { myCalendarLink } from "@ziffr/core/calendar-links";
import { openFeedProposals } from "@ziffr/core/feed-proposals";
import { listShareProposals } from "@ziffr/core/share-proposals";
import { listDeckMails } from "@ziffr/core/deck-mails";
import { codesFor } from "@/app/home-parts/form-codes";
import { WaitingSection } from "@/app/home-parts/waiting-for-you";
import { waitingForYouOnce } from "@/lib/request-reads";
import { format, parseISO } from "date-fns";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { ShareProposalButtons } from "@/components/share-proposal-buttons";
import { ProposalFacts, proposalTitle } from "@/components/share-proposal-summary";
import { withBack } from "@/components/back-link";
import { periodRecordUrl } from "@/lib/period-record-url";
import { cn } from "@/lib/utils";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfileMap } from "@/lib/data";
import { CalendarLink } from "./calendar-link";
import { href, type Params } from "./choices";
import { lookAhead, lookAheadEnd, needNow } from "./groups";
import { ScheduleView, type Item } from "./schedule-view";

const num = (s?: string) => (s && /^\d{1,9}$/.test(s) ? Number(s) : null);
const dayName = (d: string | null) => (d ? format(parseISO(d), "EEE d MMM") : "No date");

type Raw = Record<string, string | string[] | undefined>;

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Raw> }) {
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as string[])[0] : (raw[k] as string | undefined));
  // The old views: Asked by me and Timeline were choices of the old page; the look-ahead has both, so they open it as it is.
  if (["view", "kind", "ahead", "period"].some((k) => raw[k] !== undefined)) {
    redirect(href({ workflow: one("workflow"), metric: one("metric") }, {}));
  }
  const actor = await currentActor();
  const workflowId = num(one("workflow"));
  const metricId = num(one("metric"));
  const mine = one("mine") !== "0";
  // Independent reads start together. Filtering by Workflow or Metric is a look at the Schedule itself, so what waits is left out then.
  const [first, waiting] = await Promise.all([
    scheduleTimeline(actor, { earlier: true, workflowId, metricId }),
    workflowId || metricId ? null : waitingForYouOnce(actor),
  ]);
  const today = first.today;
  // The look-ahead reaches the end of next month, which may lie in the next quarter: ask for it too.
  const end = lookAheadEnd(today);
  const [second, people, link, demo, proposals, feedProposals, quickAddOn, deckMails] = await Promise.all([
    quarterOf(end) !== first.quarter ? scheduleTimeline(actor, { quarter: quarterOf(end), workflowId, metricId }) : null,
    getProfileMap(),
    myCalendarLink(actor),
    isDemo(),
    listShareProposals(actor),
    openFeedProposals(actor),
    workspaceQuickAdd(actor),
    listDeckMails(actor),
  ]);
  const quickAdd = !demo && quickAddOn;
  const sp: Params = { workflow: workflowId ? String(workflowId) : "", metric: metricId ? String(metricId) : "", mine: mine ? "" : "0" };
  const address = href(sp, {});
  const waits = waiting && waiting.rows.length > 0 ? waiting : null;
  const codes = waits ? await codesFor(actor, waits.rows) : {};
  const rows = [...first.rows, ...(second?.rows ?? [])];
  // Only mine: what needs the person and what they asked of others; off adds what happened on the Workflows they may see.
  const coming = rows.filter((r) => r.day !== null && r.day >= today && (!mine || r.group !== "activity"));
  const happened = rows.filter((r) => r.day !== null && r.day < today).sort((a, b) => (b.day ?? "").localeCompare(a.day ?? "") || (b.time ?? "").localeCompare(a.time ?? ""));

  const toItem = (r: TimelineRow): Item => {
    const askedName = r.asked ? people[r.asked.assigneeId]?.name ?? "someone" : null;
    // The quiet note on the right is the short version (who, or the first words of the note); the whole note is in the opened line.
    const right = askedName ? `You asked ${askedName}` : r.feed ? r.note ?? "" : (r.note ?? "").split(" · ")[0];
    return {
      id: r.id, when: dayName(r.day), text: r.text, needsMe: r.group === "needs", right,
      detail: [askedName ? `You asked ${askedName}.` : null, r.note ? `${r.note}.` : null, r.tone === "attention" && !r.feed ? "It needs attention." : null].filter(Boolean).join(" ") || null,
      open: r.path ? withBack(r.path, address, r.id) : null,
      openLabel: r.asked?.kind === "question" ? "Open the question" : r.asked ? "Open the task" : "Open",
      checkFeed: r.feed?.path ?? null,
      fillIn: r.fillIn ? `${periodRecordUrl(r.fillIn.slug, r.fillIn.period)}#fill-in` : null,
    };
  };
  // What waits above is not listed a second time as a late line.
  const late = waits ? first.pinned.filter((r) => r.group !== "needs") : first.pinned;
  const groups = lookAhead(today, late, coming).map((g) => ({ id: g.id, label: g.label, late: g.late, items: g.rows.map(toItem) }));
  const idsNow = new Set([...first.pinned, ...coming].filter((r) => needNow(today, [r]) === 1).map((r) => r.id));
  const nowIds = groups.flatMap((g) => g.items.filter((i) => idsNow.has(i.id)).map((i) => i.id));
  const workflows = first.workflows.map((w) => ({ id: String(w.id), label: w.name }));
  const metrics = first.metrics.map((m) => ({ id: String(m.id), label: m.name }));
  const filtered = Boolean(workflowId || metricId);
  // The old address ?show=asked still works: it opens the lines of what the person asked, so their own links show at once.
  // Nothing scheduled and nothing waiting: offer the person their Metrics that nobody is asked for yet.
  const rhythm = !groups.length && !filtered && !waits ? await rhythmChoices(actor) : null;
  const openAtStart = one("show") === "asked" ? groups.flatMap((g) => g.items).filter((i) => i.id.startsWith("a-")).map((i) => i.id) : [];

  return (
    <>
      <PageHeader title="Schedule" sub="When values are due, yours and those you asked of others">
        {quickAdd && (
          <>
            <Link href="/send" aria-label="Send a value" className={cn(buttonVariants({ variant: "outline", size: "icon" }), "size-11 md:hidden")}><Plus aria-hidden className="size-5" /></Link>
            <Link href="/send" className={cn(buttonVariants({ variant: "outline" }), "max-md:hidden")}>Send a value</Link>
          </>
        )}
      </PageHeader>
      <div className="layout-reading">
        {waits && <WaitingSection waiting={waits} codes={codes} className="mb-9" />}
        <ScheduleView
          headline={!waits}
          rhythm={rhythm}
          nowIds={nowIds} groups={groups} past={happened.map(toItem)} today={today}
          mine={mine} mineHref={href(sp, { mine: mine ? "0" : "" })} hidden={{ mine: sp.mine ?? "" }}
          workflows={workflows} metrics={metrics} workflow={sp.workflow ?? ""} metric={sp.metric ?? ""} filtered={filtered} openAtStart={openAtStart}
        />

        {proposals.length > 0 && (
          <section aria-label="Share Proposals" className="mt-9">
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

        {feedProposals.length > 0 && (
          <section aria-label="Feed Proposals" className="mt-9">
            <h2 className="mb-2 text-sm font-semibold">Feeds waiting for your confirmation <span className="font-normal text-muted-foreground">{feedProposals.length}</span></h2>
            <p className="mb-2 text-xs text-muted-foreground">An assistant proposed these. Nothing is made until you confirm.</p>
            <ul className="overflow-hidden stock rounded-[var(--radius-card)]">
              {feedProposals.map((p) => (
                <li key={p.id} className="border-b border-border px-4 py-1 last:border-0">
                  <Link href={`/actions/feed/${p.id}`} className="inline-flex min-h-11 items-center break-words text-sm font-medium underline">{p.name} (proposed by {p.proposedBy})</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {deckMails.length > 0 && (
          <section aria-label="Decks to send" className="mt-9">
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

        {(link || groups.length > 0 || filtered) && <div className="mt-9"><CalendarLink link={link} demo={demo} /></div>}
      </div>
    </>
  );
}
