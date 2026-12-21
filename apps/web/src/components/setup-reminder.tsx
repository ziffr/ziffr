"use client";
// GLOSSARY: Setup Reminder. A friendly nudge to finish the Setup Guide, from day 2, at most three times (the core counts and
// decides; the layout passes it only when the Feedback Prompt is not due, so the two never share a visit). On Home it is a
// slim line; on any page it is also a small card, once per browser session. "Don't remind me" stops every reminder, emails
// included. Only a count and a step name reach the browser.
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { setupReminderShown, stopSetupReminders } from "@/app/setup/reminder-actions";
import { STEP_INFO } from "@/app/setup/step-info";
import type { SetupStepId } from "@ziffr/core/setup-steps";

const SESSION_KEY = "ziffr-setup-reminder";

/** The reminder, or nothing: `isNew` is true when this visit is the one the core counts. */
export function SetupReminder({ reminder }: { reminder: { left: number; next: SetupStepId; isNew: boolean } | null }) {
  return reminder ? <Reminder {...reminder} /> : null;
}

function Reminder({ left, next, isNew }: { left: number; next: SetupStepId; isNew: boolean }) {
  const path = usePathname();
  const [card, setCard] = useState(false);
  const [gone, setGone] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch { /* shown without the guard */ }
    setCard(true);
    if (isNew) void setupReminderShown();
  }, [isNew]);

  if (gone || path === "/setup" || path.startsWith("/setup/")) return null;
  const words = left === 1 ? "One step is left to set up Ziffr." : `${left} steps are left to set up Ziffr.`;
  const stop = () => start(async () => {
    setError(null);
    const r = await stopSetupReminders();
    if (r && "error" in r) { setError("That did not work. Please try again."); return; }
    setGone(true);
  });
  const dontRemind = <Button type="button" variant="ghost" size="xs" disabled={pending} onClick={stop}>Don&apos;t remind me</Button>;
  return (
    <>
      {path === "/" && (
        <section aria-label="Setup reminder" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 text-sm sm:px-6">
          <p>{words} Next: {STEP_INFO[next].label}.</p>
          <Link href="/setup" className={buttonVariants({ variant: "outline", size: "xs" })}>Continue</Link>
          {dontRemind}
        </section>
      )}
      {card && path !== "/" && (
        <aside role="complementary" aria-label="Setup reminder" className="fixed bottom-4 right-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-[var(--radius-card)] bg-popover p-4 text-sm text-popover-foreground popup-edge">
          <p className="font-medium">{words}</p>
          <p className="mt-1 text-muted-foreground">Next: {STEP_INFO[next].label}. It only takes a minute.</p>
          {error && <p role="alert" className="mt-2 text-destructive">{error}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link href="/setup" className={buttonVariants({ variant: "outline" })}>Continue</Link>
            <Button type="button" variant="ghost" onClick={() => setCard(false)}>Not now</Button>
            {dontRemind}
          </div>
        </aside>
      )}
    </>
  );
}
