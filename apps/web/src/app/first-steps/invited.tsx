"use client";
// The invited person's first screens (spec 0151; GLOSSARY: First Steps, Invitation, Business Function): a greeting with
// the Workspace's name, their name and what they do, then only the things the core would let them do there.
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { firstName, FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import type { InvitedStart } from "@ziffr/core/onboarding";
import { FRAME_TAP as TAP } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { AboutFields } from "./about-fields";
import { finishInvited, saveInvited } from "./actions";
import { ScreenHeading } from "./parts";
import { Progress } from "./progress";
import { Column } from "./shell";

// Noted before the page is left, so it is not shown again; the way out never waits on its success.
function leaveFor(workspaceId: string, url: string) {
  void finishInvited(workspaceId).catch(() => {}).finally(() => window.location.assign(url));
}

/** The two screens of an invited person. */
export function InvitedFlow({ workspaceId, invited }: { workspaceId: string; invited: InvitedStart }) {
  const [name, setName] = useState(invited.name);
  const [area, setArea] = useState<string>(invited.area?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = useSearchParams().get("step") === "done";
  const hello = firstName(name);
  const numbers = invited.asked > 0 || invited.mayCreate;
  const dashboard = invited.hasDashboards || invited.mayCreate;
  const chapters = [
    { title: "About you", short: "You", onOpen: () => window.history.back() },
    ...(numbers ? [{ title: "Your first Metric", short: "Metric" }] : []),
    ...(dashboard ? [{ title: "Your first Dashboard", short: "Dashboard" }] : []),
  ];

  async function submit() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await saveInvited(workspaceId, { name, ...(invited.area ? { area } : {}) });
      if (isActionError(r)) setError(r.error);
      else window.history.pushState(null, "", `${FIRST_STEPS_PATH}?step=done`);
    } catch {
      setError(UNEXPECTED);
    }
    setBusy(false);
  }

  const doing = [
    invited.asked > 0 && { words: "Add your first number", url: "/schedule" },
    invited.mayCreate && { words: "Create a Metric", url: "/metrics/new" },
    invited.hasDashboards && { words: "Look at the Dashboards", url: "/dashboards" },
  ].filter((x): x is { words: string; url: string } => Boolean(x));

  return (
    <Column>
      <Progress current={ready ? 1 : 0} chapters={chapters} />
      <div className="mt-2 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-card)] sm:p-6">
        {ready ? (
          <>
            <ScreenHeading key="ready" title={hello ? `You're all set, ${hello}.` : "You're all set."}>
              {invited.asked > 0
                ? `You are asked for ${invited.asked === 1 ? "1 number" : `${invited.asked} numbers`} in ${invited.workspaceName}.`
                : `${invited.workspaceName} is yours to look around. You see what is shared with you.`}
            </ScreenHeading>
            <div className="flex flex-col gap-2">
              {doing.map((d, i) => (
                <Button key={d.url} type="button" variant={i === 0 ? "default" : "outline"} className="h-11 w-full md:h-10" onClick={() => leaveFor(workspaceId, d.url)}>{d.words}</Button>
              ))}
              <a href="/" className={cn(buttonVariants({ variant: doing.length ? "ghost" : "default" }), TAP)} onClick={(e) => { e.preventDefault(); leaveFor(workspaceId, "/"); }}>Go to Ziffr</a>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <ScreenHeading key="hello" title={`${hello ? `Hi ${hello}` : "Hi"}, you've been invited to ${invited.workspaceName}.`}>Tell us a little about you, so others know who you are{invited.area ? " and Ziffr suggests what fits" : ""}.</ScreenHeading>
            <AboutFields name={name} onName={setName} area={invited.area ? { value: area, onChange: setArea } : undefined} />
            <p role="alert" className="mt-4 text-sm text-destructive empty:mt-0">{error}</p>
            <Button type="submit" className="mt-4 h-11 w-full md:h-10" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Next"}</Button>
            <Button type="button" variant="ghost" className={cn("mt-2 w-full", TAP)} onClick={() => leaveFor(workspaceId, "/")}>Later</Button>
          </form>
        )}
      </div>
    </Column>
  );
}
