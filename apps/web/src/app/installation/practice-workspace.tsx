"use client";
// The Practice Workspace on the Installation Settings page (spec 0063; GLOSSARY: Practice Workspace): make it,
// open it, start it over or delete it, each after a confirmation. Shown in the person's own profile settings and on the
// Installation page. The core checks who may and deletes only the person's own.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { PracticeSettingUp, useRefreshWhile } from "@/components/practice-setting-up";
import { useConfirm } from "@/components/confirm-dialog";
import { PracticeChatNotice } from "@/components/practice-chat-notice";
import { switchWorkspace } from "@/app/auth-actions";
import { deletePracticeWorkspace, makePracticeWorkspace, startOverPracticeWorkspace } from "@/app/installation-actions";
import type { PracticeWorkspaceState } from "@ziffr/core/practice-workspace";

/** The section: what it is, and the buttons for how it stands. `app` is Ziffr's address where this page is at the
 * Admin Address, which shows no Workspace: the Practice Workspace is then opened there. */
export function PracticeWorkspaceSection({ state, app }: { state: PracticeWorkspaceState; app: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const { workspace, refused, demoEndsOn } = state;
  // Being made: the page asks again every few seconds until it is ready, then the buttons appear by themselves.
  const making = !refused && workspace !== null && !workspace.ready;
  useRefreshWhile(making);
  // A half-made one may be started over or deleted only once it is stale (the core refuses sooner).
  const mayChange = workspace !== null && (workspace.ready || workspace.stale);
  const run = (action: () => Promise<{ error?: string } | void>) => start(async () => {
    setError(null);
    const r = await action();
    if (r?.error) setError(r.error);
  });
  const startOver = async (id: string) => {
    if (!(await confirm({ title: "Start the Practice Workspace over?", description: "It is deleted with everything you made or changed in it, and its key is destroyed. A fresh copy of the demo takes its place. No other Workspace is touched. This cannot be undone.", confirmLabel: "Delete and start over" }))) return;
    run(() => startOverPracticeWorkspace(id));
  };
  const remove = async (id: string) => {
    if (!(await confirm({ title: "Delete the Practice Workspace?", description: "It is deleted with everything you made or changed in it, and its key is destroyed. Nothing takes its place, and none is made again by itself; you can make a new one here whenever you like. No other Workspace is touched. This cannot be undone.", confirmLabel: "Delete" }))) return;
    run(() => deletePracticeWorkspace(id));
  };
  return (
    <section id="practice" aria-labelledby="practice-heading" className="scroll-mt-20 space-y-3">
      {dialog}
      <h2 id="practice-heading" className="text-lg font-medium">Practice Workspace</h2>
      <p className="max-w-prose text-sm text-muted-foreground">A private Workspace of your own to try everything in: a copy of the demo&apos;s company, with made-up numbers and people. Nothing reaches anyone but you or an address you enter yourself, and nobody else becomes a member.</p>
      {refused ? <p className="text-sm">{refused}</p> : (
        <>
          {demoEndsOn && <p className="text-sm">The demo is not being refreshed here: its numbers end on {demoEndsOn}, and so do those of a fresh copy.</p>}
          <div className="flex flex-wrap items-center gap-3">
            {!workspace && <Button disabled={pending} onClick={() => run(makePracticeWorkspace)} className="min-h-11 sm:min-h-0">Make a Practice Workspace</Button>}
            {workspace?.ready && !app && <Button disabled={pending} onClick={() => run(() => switchWorkspace(workspace.id))} className="min-h-11 sm:min-h-0">{pending ? <><Spinner />Opening…</> : "Open it"}</Button>}
            {workspace && mayChange && <Button variant="outline" disabled={pending} onClick={() => startOver(workspace.id)} className="min-h-11 sm:min-h-0">Start over</Button>}
            {workspace && mayChange && <Button variant="outline" disabled={pending} onClick={() => remove(workspace.id)} className="min-h-11 sm:min-h-0">Delete</Button>}
          </div>
          {app && <p className="text-sm">Open it in <a href={app} className="underline underline-offset-2">Ziffr</a>: choose it in the Workspace switcher.</p>}
          {making && <PracticeSettingUp stale={workspace.stale} />}
          {workspace?.ready && <PracticeChatNotice />}
          {workspace?.ready && <p className="max-w-prose text-sm text-muted-foreground">Made-up people answer when you ask them something, and you can have them act: open the Practice Workspace, then on Connections press a &ldquo;Show me&rdquo; button to be given a Task, asked a Question, sent a value to approve, told someone submitted, or shown an Alert. It all reaches you on the way you switched on.</p>}
        </>
      )}
      <p role="status" className="text-sm">{pending ? "Working. Making a copy of the demo can take a minute; keep this page open." : ""}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
