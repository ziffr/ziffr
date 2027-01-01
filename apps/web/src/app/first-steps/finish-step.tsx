// The last screen of First Steps (GLOSSARY: First Steps, Metric, Dashboard, Trial Workspace): where new Metrics and
// Dashboards are made from here on and, in a Trial Workspace, what the trial holds and what comes after it. An invited
// person is given no trial, so no words about paying reach someone who cannot act on them.
import { finishPath } from "@ziffr/core/first-steps-screens";
import type { TrialWelcome } from "@ziffr/core/trial-welcome";
import { FRAME_TAP as TAP } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScreenHeading } from "./parts";
import { TrialFacts } from "./trial-facts";

const GO: Record<string, string> = { "/metrics": "Open Metrics", "/team": "Invite your team", "/connectors": "Connect Slack or Telegram" };
const NAME = "font-semibold text-foreground";

/** `to` is the untrusted `?to=` of the address: only `finishPath` reads it. */
export function FinishStep({ to, trial, ends, compare, onGo }: { to: string | null; trial?: TrialWelcome | null; ends?: string | null; compare?: string | null; onGo: () => void }) {
  const path = finishPath(to);
  return (
    <div className="space-y-5">
      <ScreenHeading title="From here on">
        You add new numbers under <strong className={NAME}>Metrics</strong> and new dashboards under <strong className={NAME}>Dashboards</strong>.{" "}
        <span className="max-md:hidden">Both are in the menu on the left.</span>
        <span className="md:hidden">Both are in the bar at the bottom.</span>
      </ScreenHeading>
      {trial && <TrialFacts trial={trial} ends={ends} />}
      <div className="flex flex-col gap-2">
        <Button type="button" className="h-11 w-full md:h-10" onClick={onGo}>{path.startsWith("/dashboards/") ? "Open dashboard" : GO[path] ?? "Open Ziffr"}</Button>
        {trial && compare && (
          // A new tab, so this screen stays as it is.
          <a href={compare} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "outline" }), "w-full", TAP)}>Compare plans<span className="sr-only"> (opens in a new tab)</span></a>
        )}
      </div>
    </div>
  );
}
