// The bar of a Trial Workspace (spec 0021, ticket 9): on every page, how long the trial has left, with Try it and the download of its values; and the screen that replaces the app once it has ended.
import Link from "next/link";
import { trialEndedMemberWords, trialMemberWords } from "@ziffr/core/trial-words";
import { EndTrialButton } from "./end-trial-button";
import { WorkspaceExportButton } from "./workspace-export-button";

/** The line above the page while the trial runs, for a Member or Guest: whose trial it is, until when and what follows (the
 * same words as the invitation). No counts and no links to what only Owners and Admins use. */
export function TrialBarForMembers({ owner, endsAt, keeps }: { owner: string | null; endsAt: string; keeps: boolean }) {
  return <p className="mx-auto max-w-7xl px-4 pt-3 text-xs text-muted-foreground sm:px-6">{trialMemberWords(owner, endsAt, keeps)}</p>;
}

/** The line above the page while the trial runs, for its Owner and Admins. `boxed` is the person who has the upgrade box:
 * on a wide screen the box says what this line says, so only a reached limit is left; a phone has the box inside More and
 * keeps the line. Their links are in the Workspace's settings. */
export function TrialBar({ daysLeft, endsAt, isOwner, keeps, usage, boxed }: { daysLeft: number; endsAt: string; isOwner?: boolean; keeps?: boolean; usage?: { line: string; reached: string[] } | null; boxed?: boolean }) {
  const reached = usage?.reached.join(" ");
  return (
    <>
    {boxed && reached && <p className="mx-auto hidden max-w-7xl px-4 pt-3 text-xs text-muted-foreground sm:px-6 md:block">{reached}</p>}
    <p className={`mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-0 px-4 pt-2 md:gap-y-1 md:pt-3 text-xs text-muted-foreground sm:px-6${boxed ? " md:hidden" : ""}`}>
      {/* A phone gets one short line and the two links in one row; the whole sentence and the Workspace Export link stay on wide screens. */}
      <span className="md:hidden">Your trial ends {daysLeft <= 1 ? "within a day" : `in ${daysLeft} days`}.</span>
      <span className="hidden md:inline">Your trial ends {daysLeft <= 1 ? "within a day" : `in ${daysLeft} days`}, on {endsAt.slice(0, 10)}. {keeps ? "Your Workspace then stays." : <>Subscribe to keep it{isOwner ? <>, or take the <Link href="/settings/export" className="underline underline-offset-2 hover:text-foreground">Workspace Export</Link> and run Ziffr yourself</> : ""}.</>}</span>
      {/* Owners and Admins only (the core decides): what the trial has used of its limits, and any that is reached. */}
      {usage && <span className="hidden md:inline">{usage.line}.{usage.reached.length > 0 && <> {usage.reached.join(" ")}</>}</span>}
      <Link href="/try" className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-2 hover:text-foreground -my-2 md:my-0 md:min-h-0 md:min-w-0">Try it</Link>
      <a href="/try/download" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-foreground -my-2 md:my-0 md:min-h-0">Download your values</a>
    </p>
    </>
  );
}

/** What a Member or Guest sees instead of the app once the trial has ended: that it has, and who decides. Nothing to download or delete. */
export function TrialEndedForMembers({ owner, cancelled }: { owner: string | null; cancelled?: boolean }) {
  return (
    <div className="mx-auto mt-16 max-w-md text-sm">
      <h1 className="text-[length:var(--text-2xl)] leading-tight">{cancelled ? "This Workspace is closed" : "This trial has ended"}</h1>
      <p className="mt-2 text-muted-foreground">{trialEndedMemberWords(owner)}</p>
      <p className="mt-4"><a href="/my-data" className="inline-flex min-h-11 items-center underline">Download my data</a></p>
    </div>
  );
}

/** What an Owner or Admin sees instead of the app once their trial has ended. */
export function TrialEnded({ deletedAt, cancelled, isOwner, only, workspaceExport }: { deletedAt: string | null; cancelled?: boolean; isOwner?: boolean; only: boolean; workspaceExport?: { signedInRecently: boolean } | null }) {
  return (
    <div className="mx-auto mt-16 max-w-md text-sm">
      <h1 className="text-[length:var(--text-2xl)] leading-tight">{cancelled ? "This Workspace is closed" : "This trial has ended"}</h1>
      <p className="mt-2 text-muted-foreground">
        {cancelled ? "Its plan was cancelled. " : ""}Nothing is sent or taken any more, and its keys have stopped.{" "}
        {deletedAt === null ? "Nothing is deleted. It opens again when there is room for one more Workspace, or with a paid plan." : <>On {deletedAt.slice(0, 10)} it is deleted with everything in it{isOwner && only ? ", and your account with it" : ""}.{isOwner && !only ? " Your account stays as long as you belong to another Workspace." : ""}</>}
      </p>
      <p className="mt-4">{isOwner ? "To keep your numbers, download them now. " : "The Owner can download the numbers. "}You can also run Ziffr yourself: <a href="https://github.com/ziffr/ziffr" className="underline">github.com/ziffr/ziffr</a>.</p>
      {/* The Owner's whole Workspace as one file a Ziffr you run can import (spec 0040): the file holds every value in the clear. */}
      {workspaceExport && (
        <div className="mt-4 space-y-2">
          <p className="text-muted-foreground">The Workspace Export holds the whole Workspace, for you to run yourself. It holds every value in the clear: keep it private.{!workspaceExport.signedInRecently && " It asks for a sign-in from the last 10 minutes."}</p>
          <WorkspaceExportButton signedInRecently={workspaceExport.signedInRecently} />
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        {isOwner && <a href="/try/download" className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-input px-3 font-medium hover:bg-muted">Download your values</a>}
        {isOwner && deletedAt !== null && <EndTrialButton only={only} label="Delete it now" />}
      </div>
      <p className="mt-4"><a href="/my-data" className="inline-flex min-h-11 items-center underline">Download my data</a></p>
    </div>
  );
}
