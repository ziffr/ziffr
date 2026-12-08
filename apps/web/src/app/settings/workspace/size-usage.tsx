// The one card of the Plan and billing page (spec 0029, ticket #266; GLOSSARY: Plan, Trial Workspace, Workspace Limit,
// Workspace Export, Billing Owner): what the Workspace is on, how many Metrics it holds of how many, the way to buy, the
// Workspaces the person pays for, who pays, and the downloads. Owners and Admins get the plan and usage; the trial's own
// links are the Owner's (`owner`), `cloud` and `offer` the Billing Owner's. No price and no renewal date: Ziffr holds none.
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { PaidWorkspace } from "@ziffr/core/billing-owner";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";
import { dayWords, type Usage } from "@ziffr/core/workspace-usage";
import { cn } from "@/lib/utils";

const n = (x: number) => x.toLocaleString("en-US");
const daysLeftWords = (days: number) => (days === 0 ? "Ended" : `${days} ${days === 1 ? "day" : "days"} left`);
const LINK = "inline-flex min-h-11 items-center underline underline-offset-2 hover:text-foreground md:min-h-8";
const PART = "px-4 py-5 sm:px-6";
const LABEL = "text-sm text-muted-foreground";

/** A running trial: `keeps` says the Workspace stays after it, `metrics` is the trial's limit, `afterwards` the one that
 * holds after it on hosted Ziffr (null: nothing to say). */
export type RunningTrial = { endsAt: string; daysLeft: number; keeps: boolean; metrics: number; afterwards: number | null };

/** A button that hands the Billing Owner over to Ziffr Cloud: a form post with a token (spec 0029). */
function Handover({ to, children, primary = false }: { to: "size" | "billing"; children: React.ReactNode; primary?: boolean }) {
  return (
    <form method="post" action="/settings/size/handover">
      <input type="hidden" name="to" value={to} />
      <Button type="submit" variant={primary ? "default" : "outline"} size="lg" className="min-h-11 w-full">{children}</Button>
    </form>
  );
}

/** The card of the Plan and billing page, which the banner and the emails link to. `framed`: the page can show the plans itself. `children` is the line on who pays. */
export function PlanCard({ usage: u, trial: running, owner = false, offer, cloud = false, framed = false, paid = [], children }: { usage: Usage | null; trial: RunningTrial | null; owner?: boolean; offer: UpgradeOffer | null; cloud?: boolean; framed?: boolean; paid?: PaidWorkspace[]; children?: React.ReactNode }) {
  // A bought plan has a name of its own, even while a trial's date is still there.
  const trial = u?.label ? null : running;
  const days = trial?.daysLeft ?? (offer?.kind === "trial" ? offer.daysLeft : null);
  // "Free" only to the person who is offered an upgrade.
  const name = u?.label ?? (days !== null ? `Free trial · ${daysLeftWords(days)}` : offer?.kind === "free" ? "Free" : "No plan");
  return (
    <section id="size" aria-labelledby="plan-name" className="min-w-0 scroll-mt-20">
      <Card className="gap-0 divide-y py-0">
        <div className={`${PART} flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}>
          <div className="min-w-0">
            <p className={LABEL}>Current plan</p>
            <h2 id="plan-name" className="mt-1 text-xl leading-tight font-semibold break-words">{name}</h2>
            {trial && <p className={`mt-1 ${LABEL}`}>Ends on {dayWords(trial.endsAt)}. {trial.keeps ? "Your Workspace stays after the trial." : "Upgrade to keep your Workspace, or take your numbers with you."}</p>}
            {u?.next && <p className={`mt-1 ${LABEL}`}>Changes to {u.next.label} on {dayWords(u.next.on)}.</p>}
          </div>
          {cloud && (
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
              {/* Framed, the plans open on this page; else the handover leaves for them. */}
              {framed
                ? <Link href="/settings/plan?view=plans" className={cn(buttonVariants({ variant: offer ? "default" : "outline", size: "lg" }), "min-h-11")}>{offer ? "Upgrade" : "Change plan"}</Link>
                : <Handover to="size" primary={!!offer}>{offer ? "Upgrade" : "Change plan"}</Handover>}
              {offer?.kind !== "trial" && <Handover to="billing">Billing and invoices</Handover>}
            </div>
          )}
        </div>
        {u && <div className={PART}><MetricUsage usage={u} trial={trial} /></div>}
        {paid.length > 0 && (
          <div className={PART}>
            <h3 className={LABEL}>Workspaces you pay for</h3>
            <ul className="mt-1">
              {paid.map((w, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4 py-0.5">
                  <span className="min-w-0 break-words">{w.name}</span>
                  <span className={`shrink-0 ${LABEL}`}><span className="fig">{n(w.metrics)}</span> Metric{w.metrics === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {children && <div id="billing" className={`${PART} scroll-mt-20`}>{children}</div>}
        <p className="flex flex-wrap gap-x-5 px-4 py-3 text-sm sm:px-6">
          {/* One download: the trial Owner's file in a trial, else the Metrics this Owner or Admin sees. Each route checks again. */}
          {trial && owner && <Link href="/try" className={LINK}>Try it</Link>}
          <a href={trial && owner ? "/try/download" : "/settings/workspace/download"} className={LINK}>Download your values</a>
          {trial && owner && <Link href="/settings/export" className={LINK}>Workspace Export</Link>}
        </p>
      </Card>
    </section>
  );
}

/** The Metrics held, with a bar when there is a limit, and what holds while over it. */
function MetricUsage({ usage: u, trial }: { usage: Usage; trial: RunningTrial | null }) {
  // A trial has a limit of its own that is not a Workspace Limit.
  const of = u.limit ?? trial?.metrics ?? null;
  const filled = of === null ? 0 : of > 0 ? Math.min(1, u.metrics / of) : 1;
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h3 className={LABEL}>Metrics in this Workspace</h3>
        <p>
          <span className="fig font-semibold">{n(u.metrics)}</span>{" "}
          {of === null ? `Metric${u.metrics === 1 ? "" : "s"}, without a limit` : <>of <span className="fig">{n(of)}</span>{u.limit === null ? " in the trial" : ""}</>}
        </p>
      </div>
      {of !== null && (
        // The words above say the same.
        <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-sidebar-primary" style={{ width: `${Math.round(filled * 100)}%` }} /></span>
      )}
      <p className={LABEL}>{trial?.afterwards != null && <>On Free it holds {n(trial.afterwards)}. </>}Archived Metrics are not counted.</p>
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
