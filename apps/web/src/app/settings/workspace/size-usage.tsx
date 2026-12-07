// Plan and usage on the Plan page (spec 0029, ticket #266; GLOSSARY: plan, Workspace Limit): for Owners and
// Admins, the plan's name, how many Metrics the Workspace holds of how many, the 14 days over the limit if they run,
// and a coming change. Without a limit, only the count. No price and no payment detail: Ziffr holds none. The Billing Owner gets
// Change plan and Billing and invoices where Ziffr Cloud is set up.
import Link from "next/link";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { dayWords, type Usage } from "@ziffr/core/workspace-usage";

const n = (x: number) => x.toLocaleString("en-US");

/** The section of the Plan page, which the banner and the emails link to. */
export function SizeAndUsage({ usage: u, cloud = false }: { usage: Usage; cloud?: boolean }) {
  return (
    <SettingsSection id="size" title="Plan and usage" className="scroll-mt-20">
      {u.limit === null ? (
        <p className="text-sm"><span className="fig">{n(u.metrics)}</span> Metric{u.metrics === 1 ? "" : "s"}, without a limit. Archived Metrics are not counted.</p>
      ) : (
        <>
          {u.label && <p className="text-sm">Plan: <span className="font-medium">{u.label}</span></p>}
          <p className="text-sm"><span className="fig font-medium">{n(u.metrics)} of {n(u.limit)}</span> Metrics. Archived Metrics are not counted.</p>
          {u.overSince && u.metrics > u.limit && (
            <p className="text-sm text-[var(--foreground)]">
              {u.waiting
                ? `Over the limit since ${dayWords(u.overSince)}: new Metrics wait until it holds fewer than ${n(u.limit)}.`
                : `Over the limit since ${dayWords(u.overSince)}: new Metrics can be made until ${dayWords(u.graceEnds!)}, up to ${n(u.room!)}.`}
              {" "}Everything else keeps working, and values keep arriving. <Link href="/metrics" className="underline underline-offset-2">Archive Metrics</Link> you no longer track to make room.
            </p>
          )}
          {/* Ticket #457: one 14-day grace per 90 days; say when the next is possible. */}
          {u.nextGraceOn && !(u.overSince && !u.waiting) && (
            <p className="text-sm text-[var(--foreground)]">
              The {u.graceDays} days over the limit were used recently{u.waiting ? ", so new Metrics wait now" : ""}. The next ones are possible from {dayWords(u.nextGraceOn)}.
            </p>
          )}
          {u.next && <p className="text-sm">Changes to {u.next.label} on {dayWords(u.next.on)}.</p>}
        </>
      )}
      {/* The Billing Owner only (the page passes `cloud` for them), where Ziffr Cloud is set up: a form post hands them over with a token (spec 0029). */}
      {cloud && (
        <div className="flex flex-wrap gap-2 pb-1">
          <form method="post" action="/settings/size/handover"><input type="hidden" name="to" value="size" /><Button type="submit" size="lg" className="min-h-11">Change plan</Button></form>
          <form method="post" action="/settings/size/handover"><input type="hidden" name="to" value="billing" /><Button type="submit" variant="outline" size="lg" className="min-h-11">Billing and invoices</Button></form>
        </div>
      )}
      {/* The values of the Metrics this Owner or Admin sees, as CSV (spec 0029): what an unused Workspace's warning offers. */}
      <p className="text-sm"><a href="/settings/workspace/download" className="relative underline underline-offset-2 before:absolute before:inset-x-0 before:-inset-y-3.5 before:content-['']">Download the values</a> of every Metric you see, as a CSV file.</p>
    </SettingsSection>
  );
}
