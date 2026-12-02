// First Steps, the closing screen (spec 0067; GLOSSARY: First Steps, Value, Dashboard, Invitation, Connector): what was
// set up and where to go. Without a first value of one's own there is nothing to close: the value form opens instead
// (spec 0080); Home's next-step card carries what is still open. Invitations that wait for the value show locked.
import { useEffect } from "react";
import { Lock } from "lucide-react";
import type { FirstStepsDone } from "@ziffr/core/first-steps-providers";
import { Button } from "@/components/ui/button";
import { Facts, MAIN_BUTTON, Panel, Reading, useShown } from "../closing-parts";
import { Choice, Choices, ScreenHeading } from "../parts";
import { readDone } from "../value-actions";
import type { ScreenProps } from "./types";

/** How many Metric names the summary spells out. */
const NAMED = 3;

function rows(d: FirstStepsDone): [string, string][] {
  const [count, names] = [d.metrics.length, d.metrics.slice(0, NAMED).join(", ") + (d.metrics.length > NAMED ? ` and ${d.metrics.length - NAMED} more` : "")];
  const made: [string, string] = d.set ? ["Ready-made set", `${d.set}, ${count} ${count === 1 ? "metric" : "metrics"}`] : [count === 1 ? "First metric" : "Metrics", names || "None yet"];
  return [
    ["Workspace", d.workspace],
    made,
    ["First value", d.value ? `${d.value.value} for ${d.value.period}` : "In"],
    ["Asked for values", d.asked],
  ];
}

/** What was set up. */
export function DoneScreen({ context, leave }: ScreenProps) {
  const ws = context.workspace?.id ?? "";
  const { data, failed, reload } = useShown(() => readDone(ws));
  const open = data?.open ?? false;
  // The address is replaced, not added to, so Back does not come back to a screen that only forwards.
  useEffect(() => {
    if (!open) return;
    const { firstSteps = 0 } = (window.history.state ?? {}) as { firstSteps?: number };
    window.history.replaceState({ firstSteps }, "", `${window.location.pathname}?step=value`);
  }, [open]);
  if (!data || open) {
    return (
      <>
        <ScreenHeading title="Your Workspace" />
        <Reading failed={failed} onRetry={() => void reload()} />
      </>
    );
  }
  return <Closing data={data} leave={leave} />;
}

/** The closing screen as drawn from what the core handed over. */
export function Closing({ data, leave }: { data: FirstStepsDone } & Pick<ScreenProps, "leave">) {
  const board = data.dashboard === null ? null : `/dashboards/${data.dashboard}`;
  return (
    <div className="space-y-4">
      <ScreenHeading title="Your Workspace is ready" />
      <Facts label="What is set up" rows={rows(data)} />
      <Button type="button" className={MAIN_BUTTON} onClick={() => leave(board ?? "/")}>{board ? "Open dashboard" : "Open Ziffr"}</Button>
      <section aria-labelledby="fs-next" className="space-y-2 pt-2">
        <h2 id="fs-next" className="text-sm font-medium">Optional next steps</h2>
        <Choices>
          {data.invitesLocked ? (
            <Panel className="flex items-center gap-3">
              <Lock aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="font-medium">Invite your team (locked)</p>
                <p className="text-muted-foreground">Send your first value to open invitations.</p>
              </div>
            </Panel>
          ) : (
            <Choice title="Invite your team" hint="Let colleagues see the numbers" onPick={() => leave("/team")} />
          )}
          <Choice title="Connect Slack or Telegram" hint="Answer requests where you already work" onPick={() => leave("/connectors")} />
        </Choices>
      </section>
    </div>
  );
}
