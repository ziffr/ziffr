"use client";
// The invited person's first screens (spec 0151; GLOSSARY: First Steps, Invitation, Business Function): a greeting with
// the Workspace's name, their name and what they do, then only the things the core would let them do there.
import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { finishPath, finishTo, finishUrl, firstName, FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import type { InvitedStart } from "@ziffr/core/onboarding";
import { FRAME_TAP as TAP } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { AboutFields } from "./about-fields";
import { NameScreen } from "./name-screen";
import { sendFirstNumber } from "./dashboard-actions";
import { FinishStep } from "./finish-step";
import { finishInvited, saveInvited } from "./actions";
import { ScreenHeading } from "./parts";
import { Progress } from "./progress";
import { Column } from "./shell";

// Noted before the page is left, so it is not shown again; the way out never waits on its success.
function leaveFor(workspaceId: string, url: string) {
  void finishInvited(workspaceId).catch(() => {}).finally(() => window.location.assign(url));
}

/** The two screens of an invited person. */
export function InvitedFlow({ workspaceId, invited, wizard, dashboard }: { workspaceId: string; invited: InvitedStart; wizard?: React.ReactNode; dashboard?: React.ReactNode }) {
  const [name, setName] = useState(invited.name);
  // Asked alone first, so the greeting can use it.
  const [asksName] = useState(!invited.name);
  const [area, setArea] = useState<string>(invited.area?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useSearchParams();
  const step = query.get("step");
  const atDashboard = step === "dashboard" && invited.mayCreate;
  const ready = step === "done" || atDashboard;
  const [values, setValues] = useState<Record<number, string>>({});
  const hello = firstName(name);
  const numbers = invited.asked.length > 0 || invited.mayCreate;
  const boards = invited.hasDashboards || invited.mayCreate;
  const chapters = [
    { title: "About you", short: "You", onOpen: () => window.history.back() },
    ...(numbers ? [{ title: "Your first Metric", short: "Metric" }] : []),
    ...(boards ? [{ title: "Your first Dashboard", short: "Dashboard" }] : []),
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

  // Who may add numbers sees the last screen before leaving; for anyone else it would not be true.
  function out(url: string) {
    const to = invited.mayCreate ? finishTo(url) : null;
    if (to) window.history.pushState(null, "", finishUrl(to));
    else leaveFor(workspaceId, url);
  }

  const dashboardUrl = `${FIRST_STEPS_PATH}?step=dashboard`;
  const goOn = () => window.location.assign(dashboardUrl);

  // The numbers typed here, one after another; the first refusal stays on the screen.
  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      for (const m of invited.asked) {
        const value = values[m.id]?.trim();
        if (!value) continue;
        const r = await sendFirstNumber(workspaceId, m.id, value);
        if (isActionError(r) || !r.ok) {
          setError(`${m.name}: ${isActionError(r) ? r.error : r.detail}`);
          return setBusy(false);
        }
      }
      if (invited.mayCreate) return goOn();
      out("/");
    } catch {
      setError(UNEXPECTED);
      setBusy(false);
    }
  }

  const later = <Button type="button" variant="ghost" className={cn("mt-2 w-full", TAP)} onClick={() => out("/")}>{invited.mayCreate ? "Finish later" : "Go to Ziffr"}</Button>;

  if (step === "finish" && invited.mayCreate) {
    const to = query.get("to");
    return <Column><FinishStep to={to} onGo={() => leaveFor(workspaceId, finishPath(to))} /></Column>;
  }

  if (!ready && asksName && !name) return <Column><NameScreen onNamed={setName} />{later}</Column>;

  return (
    <Column>
      <Progress current={atDashboard ? chapters.length - 1 : ready ? 1 : 0} chapters={chapters} />
      <div className="mt-2 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-card)] sm:p-6">
        {atDashboard ? (
          <>{dashboard}{later}</>
        ) : ready && invited.asked.length > 0 ? (
          <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <ScreenHeading key="numbers" title={hello ? `Your first number, ${hello}?` : "Your first number?"}>
              You are asked for {invited.asked.length === 1 ? "1 number" : `${invited.asked.length} numbers`} in {invited.workspaceName}. Send what you have; leave the rest empty.
            </ScreenHeading>
            <div className="space-y-3">
              {invited.asked.slice(0, 6).map((m) => (
                <div key={m.id}>
                  <label htmlFor={`fs-value-${m.id}`} className="mb-1.5 block text-sm font-medium [overflow-wrap:anywhere]">{m.name}</label>
                  <Input id={`fs-value-${m.id}`} type="number" step="any" inputMode="decimal" className="max-sm:text-base" value={values[m.id] ?? ""} onChange={(e) => setValues({ ...values, [m.id]: e.target.value })} />
                </div>
              ))}
            </div>
            <p role="alert" className="mt-3 text-sm text-destructive empty:mt-0">{error}</p>
            <Button type="submit" className="mt-4 h-11 w-full md:h-10" disabled={busy}>{busy ? "Sending…" : "Next"}</Button>
            {later}
          </form>
        ) : ready && invited.mayCreate ? (
          <>
            <ScreenHeading key="metric" title="Add your first number?">A number you follow over time is a metric.</ScreenHeading>
            {wizard}
            {later}
          </>
        ) : ready ? (
          <>
            <ScreenHeading key="ready" title={hello ? `You're all set, ${hello}.` : "You're all set."}>{invited.workspaceName} is yours to look around. You see what is shared with you.</ScreenHeading>
            <div className="flex flex-col gap-2">
              {invited.hasDashboards && <Button type="button" className="h-11 w-full md:h-10" onClick={() => out("/dashboards")}>Look at the Dashboards</Button>}
              <Link href="/" className={cn(buttonVariants({ variant: invited.hasDashboards ? "ghost" : "default" }), TAP)} onClick={(e) => { e.preventDefault(); out("/"); }}>Go to Ziffr</Link>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <ScreenHeading key="hello" title={`${hello ? `Hi ${hello}` : "Hi"}, you've been invited to ${invited.workspaceName}.`}>Tell us a little about you, so others know who you are{invited.area ? " and Ziffr suggests what fits" : ""}.</ScreenHeading>
            <AboutFields name={name} onName={asksName ? undefined : setName} area={invited.area ? { value: area, onChange: setArea } : undefined} />
            <p role="alert" className="mt-4 text-sm text-destructive empty:mt-0">{error}</p>
            <Button type="submit" className="mt-4 h-11 w-full md:h-10" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Next"}</Button>
            <Button type="button" variant="ghost" className={cn("mt-2 w-full", TAP)} onClick={() => out("/")}>Later</Button>
          </form>
        )}
      </div>
    </Column>
  );
}
