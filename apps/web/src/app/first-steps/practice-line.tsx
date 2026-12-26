"use client";
// First Steps' way into the person's own Practice Workspace (spec 0063; GLOSSARY: Practice Workspace, First Steps): one calm
// line for someone whose only Workspace is that one. Ready, it opens it; still being made, it says so and waits.
import { useTransition } from "react";
import { switchWorkspace } from "@/app/auth-actions";
import { PracticeSettingUp, useRefreshWhile } from "@/components/practice-setting-up";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { told } from "@/lib/action-toast";

/** The line under First Steps: a button to open the Practice Workspace, or the words that it is being set up. */
export function PracticeLine({ practice }: { practice: { id: string; ready: boolean } }) {
  const [pending, start] = useTransition();
  useRefreshWhile(!practice.ready);
  if (!practice.ready) return <div className="mx-auto mt-4 max-w-prose px-4"><PracticeSettingUp /></div>;
  return (
    <div className="mx-auto mt-4 max-w-prose px-4">
      <Button variant="outline" disabled={pending} onClick={() => start(async () => { told(await switchWorkspace(practice.id)); })} className="h-auto min-h-11 max-w-full whitespace-normal py-2">
        {pending ? <><Spinner />Opening your Nordwind Workspace…</> : "Try Ziffr first in your Nordwind Workspace"}
      </Button>
    </div>
  );
}
