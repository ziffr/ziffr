// The one card of the Plan and billing page (spec 0029, ticket #266; GLOSSARY: Plan, Trial Workspace, Workspace Limit,
// Workspace Export, Billing Owner): what the Workspace is on, how many Metrics it holds of how many, the way to buy, the
// Workspaces the person pays for, who pays, and the downloads. Owners and Admins get the plan and usage; the trial's own
// links are the Owner's (`owner`), `cloud` and `offer` the Billing Owner's; `managedIn` names where a plan bought elsewhere is managed. No price and no renewal date: Ziffr holds none.
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { PaidWorkspace } from "@ziffr/core/billing-owner";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";
import type { BoughtPlan } from "@ziffr/core/plan-status";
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

/** Whether the plan includes Ask Ziffr with your own Model Key (GLOSSARY: Ask Ziffr, Model Key; spec 0119): Team, Business and the trial, not Free or Founder. */
// By plan NAME, like the Analyses line below; the key `ask_with_own_key` is what the server checks.
function askWords(name: string, inTrial: boolean): string {
  return inTrial || name === "Team" || name === "Business" ? "Included: open questions in your chat app, answered with your own Model Key" : "Not included: your own assistant over MCP can answer open questions";
}

/** What the plan includes of Analyses (GLOSSARY: Analysis; spec 0116): all on Business and in a trial, four questions on Team, none otherwise. Null on a plan name Ziffr does not know. */
// By plan NAME, like the lines below; the keys `analyses_paid` and `analyses_basic` are what the server checks.
function analysesWords(name: string, inTrial: boolean): string | null {
  if (inTrial || name === "Business") return "All 16 questions and your own Analysis Recipes";
  if (name === "Team") return "4 everyday questions: heading, Target, usual, moves with";
  return name === "Free" || name === "Founder" ? "Not included: analysis questions come with the Team and Business plans" : null;
}

/** What the plan includes of Promotion (GLOSSARY: Promotion; spec 0136): Business and the trial. Null on a plan name Ziffr does not know, such as a self-hosted Ziffr's, where it is always there. */
// By plan NAME, like the lines above; the key `promotion` is what the server checks.
function promotionWords(name: string, inTrial: boolean): string | null {
  if (inTrial || name === "Business") return "Included: try a change in one Workspace, then bring it into another";
  return name === "Free" || name === "Founder" || name === "Team" ? "Included in the Business plan" : null;
}

/** A button that hands the Billing Owner over to Ziffr Cloud: a form post with a token (spec 0029). */
export function Handover({ to, children, primary = false, quiet = false, action = "/settings/size/handover" }: { to: "size" | "billing" | "cancel"; children: React.ReactNode; primary?: boolean; quiet?: boolean; action?: string }) {
  return (
    <form method="post" action={action}>
      <input type="hidden" name="to" value={to} />
      <Button type="submit" variant={primary ? "default" : quiet ? "ghost" : "outline"} size="lg" className="min-h-11 w-full">{children}</Button>
    </form>
  );
}

/** "Your plan holds up to 3 Workspaces, 10 people and 20 Guests.", or null where it limits none of them. */
export function holdsWords(p: BoughtPlan): string | null {
  const parts = ([[p.workspaces, "Workspace", "Workspaces"], [p.people, "person", "people"], [p.guests, "Guest", "Guests"]] as const)
    .flatMap(([x, one, many]) => (x === null ? [] : [`${n(x)} ${x === 1 ? one : many}`]));
  if (!parts.length) return null;
  const last = parts.pop();
  return `Your plan holds up to ${parts.length ? `${parts.join(", ")} and ${last}` : last}.`;
}

/** The line on a coming change: an end, another plan, or the same plan paid another way (`now`: the plan's name). */
export function comingWords({ size, on, interval }: NonNullable<BoughtPlan["scheduled"]>, now: string): string {
  if (!size) return `Ends on ${dayWords(on)}.`;
  if (!interval) return `Changes to ${size} on ${dayWords(on)}.`;
  const paid = interval === "month" ? "monthly" : "yearly";
  return size === now ? `Changes to ${paid} payment on ${dayWords(on)}.` : `Changes to ${size}, paid ${paid}, on ${dayWords(on)}.`;
}

/** The card of the Plan and billing page, which the banner and the emails link to. `framed`: the page can show the plans itself. `children` is the line on who pays. */
export function PlanCard({ usage: u, plan = null, trial: running, owner = false, offer, cloud = false, managedIn = null, framed = false, paid = [], children }: { usage: Usage | null; plan?: BoughtPlan | null; trial: RunningTrial | null; owner?: boolean; offer: UpgradeOffer | null; cloud?: boolean; managedIn?: string | null; framed?: boolean; paid?: PaidWorkspace[]; children?: React.ReactNode }) {
  // A bought plan has a name of its own, even while a trial's date is still there.
  const trial = u?.label || plan ? null : running;
  const coming = plan?.scheduled;
  const unpaid = plan?.paymentProblem;
  // Both a payment that failed and a booked end that comes later: one line says both days, in place of two that seem to disagree.
  const twoEnds = unpaid && coming && !coming.size && coming.on.slice(0, 10) > unpaid.endsOn ? { unpaid: unpaid.endsOn, booked: coming.on } : null;
  const holds = plan ? holdsWords(plan) : null;
  const days = trial?.daysLeft ?? (offer?.kind === "trial" ? offer.daysLeft : null);
  // "Free" only to the person who is offered an upgrade.
  const name = plan?.name ?? u?.label ?? (days !== null ? `Free trial · ${daysLeftWords(days)}` : offer?.kind === "free" ? "Free" : "No plan");
  const promotion = promotionWords(name, days !== null);
  return (
    <section id="size" aria-labelledby="plan-name" className="min-w-0 scroll-mt-20">
      <Card className="gap-0 divide-y py-0">
        {unpaid && (
          <div className={`${PART} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
            <p className="min-w-0 text-sm font-medium text-destructive">
              {twoEnds
                ? `The plan ends on ${dayWords(twoEnds.unpaid)} unless the open payment goes through, in which case it runs until ${dayWords(twoEnds.booked)}.`
                : `The last payment did not go through. ${cloud ? "Update your card" : managedIn ? `Ask the Billing Owner of ${managedIn} to update the card` : "Ask the Billing Owner to update the card"} before ${dayWords(unpaid.endsOn)} to keep your plan.`}
            </p>
            {cloud && <div className="shrink-0"><Handover to="billing" primary>Billing and invoices</Handover></div>}
          </div>
        )}
        <div className={`${PART} flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}>
          <div className="min-w-0">
            <p className={LABEL}>Current plan</p>
            <h2 id="plan-name" className="mt-1 text-xl leading-tight font-semibold break-words">{name}</h2>
            {trial && <p className={`mt-1 ${LABEL}`}>Ends on {dayWords(trial.endsAt)}. {trial.keeps ? "Your Workspace stays after the trial." : "Upgrade to keep your Workspace, or take your numbers with you."}</p>}
            {coming
              ? !twoEnds && <p className={`mt-1 ${LABEL}`}>{comingWords(coming, name)}</p>
              : u?.next && <p className={`mt-1 ${LABEL}`}>Changes to {u.next.label} on {dayWords(u.next.on)}.</p>}
            {holds && <p className={`mt-1 ${LABEL}`}>{holds}</p>}
            {managedIn && <p className={`mt-1 break-words ${LABEL}`}>This plan is managed in {managedIn}.</p>}
          </div>
          {cloud && (
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
              {/* Framed, the plans open on this page; else the handover leaves for them. */}
              {framed
                ? <Link href="/settings/plan?view=plans" className={cn(buttonVariants({ variant: offer ? "default" : "outline", size: "lg" }), "min-h-11")}>{offer ? "Upgrade" : "Change plan"}</Link>
                : <Handover to="size" primary={!!offer}>{offer ? "Upgrade" : "Change plan"}</Handover>}
              {offer?.kind !== "trial" && !unpaid && <Handover to="billing">Billing and invoices</Handover>}
              {/* Only with a bought plan. Once its end is booked, the way back is billing, where it is taken up again. */}
              {plan && !offer && (coming && !coming.size
                ? <Handover to="billing" quiet>Keep my plan</Handover>
                : <Handover to="cancel" quiet>Cancel plan</Handover>)}
            </div>
          )}
        </div>
        <div className={PART}>
          <h3 className={LABEL}>Analyses</h3>
          <p className="mt-1 break-words">{analysesWords(name, days !== null) ?? "All 16 questions and your own Analysis Recipes"}</p>
          <p className={`mt-1 ${LABEL}`}>Takeaways and Heads-ups are always free.</p>
        </div>
        <div className={PART}>
          <h3 className={LABEL}>Ask Ziffr with your own key</h3>
          <p className="mt-1 break-words">{askWords(name, days !== null)}</p>
          <p className={`mt-1 ${LABEL}`}>The Round-up and the other answers in your chat app are always free.</p>
        </div>
        {promotion && (
          <div className={PART}>
            <h3 className={LABEL}>Promotions</h3>
            <p className="mt-1 break-words">{promotion}</p>
          </div>
        )}
        {u && <div className={PART}><MetricUsage usage={u} trial={trial} pool={plan?.pool ?? null} /></div>}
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
function MetricUsage({ usage: u, trial, pool }: { usage: Usage; trial: RunningTrial | null; pool: BoughtPlan["pool"] }) {
  // A trial has a limit of its own that is not a Workspace Limit.
  // A pool is shared by the Organisation's Workspaces; then no Workspace has a limit of its own.
  const of = pool?.metrics ?? u.limit ?? trial?.metrics ?? null;
  const held = pool?.used ?? u.metrics;
  const filled = of === null ? 0 : of > 0 ? Math.min(1, held / of) : 1;
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h3 className={LABEL}>Metrics in this Workspace</h3>
        <p>
          <span className="fig font-semibold">{n(u.metrics)}</span>{" "}
          {pool
            ? <>Metric{u.metrics === 1 ? "" : "s"} here. {pool.used === null ? "All Workspaces together hold up to " : <>All Workspaces together hold <span className="fig">{n(pool.used)}</span> of </>}<span className="fig">{n(pool.metrics)}</span>.</>
            : of === null ? `Metric${u.metrics === 1 ? "" : "s"}, without a limit` : <>of <span className="fig">{n(of)}</span>{u.limit === null ? " in the trial" : ""}</>}
        </p>
      </div>
      {of !== null && (!pool || pool.used !== null) && (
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
      {u.limit !== null && u.graceDays > 0 && u.nextGraceOn && !(u.overSince && !u.waiting) && (
        <p className="text-sm">
          The {u.graceDays === 1 ? "1 day over the limit was" : `${u.graceDays} days over the limit were`} used recently{u.waiting ? ", so new Metrics wait now" : ""}. The next {u.graceDays === 1 ? "one is" : "ones are"} possible from {dayWords(u.nextGraceOn)}.
        </p>
      )}
      {/* No days over the limit: at the limit, say so and what to do. Over it, the line above already does. */}
      {u.limit !== null && u.graceDays === 0 && u.waiting && !(u.overSince && u.metrics > u.limit) && (
        <p className="text-sm">
          The limit is reached, so new Metrics wait. <Link href="/metrics" className="underline underline-offset-2">Archive Metrics</Link> you no longer track, or {u.label ? "change the plan" : "ask whoever runs this Ziffr to raise the limit"}.
        </p>
      )}
    </div>
  );
}
