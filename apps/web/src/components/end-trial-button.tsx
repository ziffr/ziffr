"use client";
// Ending a Trial Workspace now (spec 0021): deletes it with everything in it after a confirmation. The account goes with
// it, and the person is signed out, only when they belong to no other Workspace (spec 0072).
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { endMyTrial } from "@/app/auth-actions";

/** The button with its confirmation. `only`: this is the one Workspace the person belongs to. */
export function EndTrialButton({ only, label = only ? "End my trial" : "Delete this Workspace" }: { only: boolean; label?: string }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  return (
    <>
      {dialog}
      <Button variant="outline" disabled={pending} onClick={async () => {
        const gone = "It is deleted at once with every Metric, value and dashboard in it";
        if (!(await confirm({
          title: only ? "End your trial now?" : "Delete this Workspace now?",
          description: only ? `${gone}, and your account with it. This cannot be undone.` : `${gone}. Your account stays, because you belong to another Workspace. This cannot be undone.`,
          confirmLabel: "Delete everything",
        }))) return;
        start(async () => { const r = await endMyTrial(); if (r?.error) toast.error(r.error); });
      }}>{label}</Button>
    </>
  );
}
