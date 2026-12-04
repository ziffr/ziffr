"use client";
// The line every page shows to Owners and Admins while the Workspace waits to be deleted (spec 0084 decision 6; GLOSSARY:
// Workspace Deletion Request): the day, and for Owners Cancel deletion.
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { cancelWorkspaceDeletion } from "@/app/settings-actions";

/** The banner: when the Workspace goes, and the one button that cancels it. */
export function WorkspaceDeletionBar({ day, canCancel }: { day: string; canCancel: boolean }) {
  const [pending, start] = useTransition();
  const cancel = () => start(async () => {
    try { unwrap(await cancelWorkspaceDeletion()); toast.success("The Workspace stays."); } catch (err) { toast.error("Not cancelled", { description: shown(err) }); }
  });
  return (
    <p role="status" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 text-xs text-[var(--foreground)] sm:px-6">
      <span>Will be deleted on {day}.</span>
      {canCancel && <Button type="button" variant="link" size="text" className="min-h-11 text-xs" disabled={pending} onClick={cancel}>Cancel deletion</Button>}
    </p>
  );
}
