// The lead card of the Plan page (spec 0029, ticket #266; GLOSSARY: plan, Trial Workspace, Workspace Limit,
// Workspace Export): what the Workspace is on, how many Metrics it holds of how many, the way to buy, and a running
// trial's links. Owners and Admins get the plan and usage; the page passes `trial` for an Owner only and `cloud` and
// `offer` for the Billing Owner only. No price and no payment detail: Ziffr holds none.
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";
import { dayWords, type Usage } from "@ziffr/core/workspace-usage";

const n = (x: number) => x.toLocaleString("en-US");
const daysLeftWords = (days: number) => (days === 0 ? "Ended" : `${days} ${days === 1 ? "day" : "days"} left`);
const LINK = "inline-flex min-h-11 items-center underline underline-offset-2 hover:text-foreground md:min-h-8";

/** A running trial, as its Owner gets it. `keeps`: the Workspace stays after the trial. */
export type RunningTrial = { endsAt: string; daysLeft: number; keeps: boolean };

/** The card at the top of the Plan page, which the banner and the emails link to. */
export function PlanCard({ usage: u, trial, offer, cloud = false }: { usage: Usage | null; trial: RunningTrial | null; offer: UpgradeOffer | null; cloud?: boolean }) {
  // A plan's own name first; "Free" only to the person who is offered an upgrade.
  const name = u?.label ?? (trial || offer?.kind === "trial" ? "Free trial" : offer?.kind === "free" ? "Free" : "Your Workspace");
  const line = trial
    ? `${daysLeftWords(trial.daysLeft)}, ends on ${dayWords(trial.endsAt)}`
    : offer?.kind === "trial" ? daysLeftWords(offer.daysLeft) : null;
  return (
    <section id="size" aria-labelledby="plan-name" className="min-w-0 scroll-mt-20">
      <Card className="gap-0 py-0">
        {/* The sidebar's blue pair, as on the upgrade box. */}
        <div className="bg-sidebar-primary px-4 py-5 text-sidebar-primary-foreground sm:px-6">
          <p className="text-sm font-medium">Plan and usage</p>
          <h2 id="plan-name" className="mt-1 text-3xl leading-tight font-semibold break-words">{name}</h2>
          {line && <p className="mt-1 text-base">{line}</p>}
          {u?.next && <p className="mt-1 text-sm">Changes to {u.next.label} on {dayWords(u.next.on)}.</p>}
        </div>
        <CardContent className="flex flex-col gap-4 px-4 py-5 sm:px-6">
          {u && <MetricUsage usage={u} trial={!!trial} />}
          {/* A form post hands the Billing Owner over to Ziffr Cloud with a token (spec 0029). */}
          {cloud && (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <form method="post" action="/settings/size/handover"><input type="hidden" name="to" value="size" /><Button type="submit" size="lg" className="min-h-12 w-full text-base sm:min-w-48">{offer ? "Upgrade" : "Change plan"}</Button></form>
              <form method="post" action="/settings/size/handover"><input type="hidden" name="to" value="billing" /><Button type="submit" variant="outline" size="lg" className="min-h-12 w-full">Billing and invoices</Button></form>
            </div>
          )}
          <div className="border-t pt-3 text-sm text-muted-foreground">
            {trial && <p>{trial.keeps ? "Your Workspace stays after the trial." : "Upgrade to keep your Workspace, or take your numbers with you."}</p>}
            <p className="flex flex-wrap gap-x-5">
              {/* One download: the trial Owner's file in a trial, else the Metrics this Owner or Admin sees. Each route checks again. */}
              {trial && <Link href="/try" className={LINK}>Try it</Link>}
              <a href={trial ? "/try/download" : "/settings/workspace/download"} className={LINK}>Download your values</a>
              {trial && <Link href="/settings/export" className={LINK}>Workspace Export</Link>}
            </p>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

/** The Metrics held, with a bar when there is a limit, and what holds while over it. */
function MetricUsage({ usage: u, trial }: { usage: Usage; trial: boolean }) {
  const filled = u.limit === null ? 0 : u.limit > 0 ? Math.min(1, u.metrics / u.limit) : 1;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base">
        <span className="fig text-2xl font-semibold">{n(u.metrics)}</span>{" "}
        {/* A trial has limits of its own that are not a Workspace Limit, so it is not told it has none. */}
        {u.limit === null ? `Metric${u.metrics === 1 ? "" : "s"}${trial ? "" : ", without a limit"}` : <>of <span className="fig">{n(u.limit)}</span> Metrics</>}
      </p>
      {u.limit !== null && (
        // The words above say the same.
        <span aria-hidden className="block h-2.5 overflow-hidden rounded-full bg-sidebar-primary/25"><span className="block h-full rounded-full bg-sidebar-primary" style={{ width: `${Math.round(filled * 100)}%` }} /></span>
      )}
      <p className="text-sm text-muted-foreground">Archived Metrics are not counted.</p>
      {u.limit !== null && u.overSince && u.metrics > u.limit && (
        <p className="text-sm">
          {u.waiting
            ? `Over the limit since ${dayWords(u.overSince)}: new Metrics wait until it holds fewer than ${n(u.limit)}.`
            : `Over the limit since ${dayWords(u.overSince)}: new Metrics can be made until ${dayWords(u.graceEnds!)}, up to ${n(u.room!)}.`}
          {" "}Everything else keeps working, and values keep arriving. <Link href="/metrics" className="underline underline-offset-2">Archive Metrics</Link> you no longer track to make room.
        </p>
      )}
      {/* Ticket #457: one 14-day grace per 90 days; say when the next is possible. */}
      {u.limit !== null && u.nextGraceOn && !(u.overSince && !u.waiting) && (
        <p className="text-sm">
          The {u.graceDays} days over the limit were used recently{u.waiting ? ", so new Metrics wait now" : ""}. The next ones are possible from {dayWords(u.nextGraceOn)}.
        </p>
      )}
    </div>
  );
}
