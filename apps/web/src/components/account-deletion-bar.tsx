"use client";
// The line every page shows while the person's account waits to be deleted (spec 0071; GLOSSARY: Deleted person): the day,
// and "Keep my account", which needs only the signed-in session.
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { keepMyAccount } from "@/app/settings-actions";

/** The banner: when the account goes, and the one button that keeps it. */
export function AccountDeletionBar({ day, now }: { day: string; now: boolean }) {
  const [pending, start] = useTransition();
  const keep = () => start(async () => {
    try { unwrap(await keepMyAccount()); toast.success("Your account stays."); } catch (err) { toast.error("Not kept", { description: shown(err) }); }
  });
  return (
    <p role="status" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 text-xs text-[var(--foreground)] sm:px-6">
      <span>{now ? "Your account is being deleted." : `Your account will be deleted on ${day}.`}</span>
      <Button type="button" variant="link" size="text" className="min-h-11 text-xs" disabled={pending} onClick={keep}>Keep my account</Button>
    </p>
  );
}
