"use client";
// "My Starter Kits" under Developer, Packs (specs 0072 and 0073; GLOSSARY: Pack Draft): the viewer's own Pack Drafts, each with its
// name, version and state (asked of the Marketplace when the list is opened) and one main action: Continue, Update or
// Finish publishing. Download JSON, Upload changed JSON, Check GitHub for changes, Check status and Delete sit under the
// row's menu; Create a Pack and Import make a new one. The list gets names, versions and ids of the viewer's drafts
// only; a draft's file reaches the browser when its creator downloads it.
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removePackDraft } from "@/app/pack-actions";
import { checkDraftStatus, checkDraftStatuses } from "@/app/pack-draft-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import type { PackDraftSummary } from "@ziffr/core/pack-drafts";
import { DraftFile, NewDraft } from "./draft-upload";
import { mayStillChange, PublishDetails, publishStateName } from "./publish-state";
import { stepPath } from "./draft-steps";
import { useRowMenu } from "./row-menu";

/** The list of the viewer's Pack Drafts. `publishing` is whether the Marketplace may be asked about them. */
export function MyPacks({ drafts, publishing }: { drafts: PackDraftSummary[]; publishing: boolean }) {
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [deleted, setDeleted] = useState<string[]>([]);
  const left = drafts.filter((d) => !deleted.includes(d.id));
  const asks = publishing && drafts.some((d) => mayStillChange(d.publish));
  // Asked once as the list opens; what cannot be asked stays as it was, with nothing said.
  useEffect(() => {
    if (asks) void checkDraftStatuses().catch(() => undefined);
  }, [asks]);
  const check = (id: string) => start(async () => {
    try {
      unwrap(await checkDraftStatus(id));
    } catch (e) {
      toast.error("The Marketplace could not be asked", { description: shown(e) });
    }
  });
  const remove = async (id: string, name: string) => {
    if (!(await confirm({ title: `Delete ${name}?`, description: "The draft is gone for good. Nothing in the Workspace changes.", confirmLabel: "Delete draft" }))) return;
    start(async () => {
      try {
        unwrap(await removePackDraft(id));
        setDeleted((before) => [...before, id]);
      } catch (e) {
        toast.error("The draft could not be deleted", { description: shown(e) });
      }
    });
  };
  return (
    <section aria-label="My Starter Kits">
      <NewDraft lead="Starter Kits you are making. Only you see them.">
        <Link href="/settings/starter-kits/new" className={buttonVariants({ className: "h-11" })}>Create a Starter Kit</Link>
      </NewDraft>
      {!left.length ? <p className="text-sm text-muted-foreground">No Starter Kit Draft yet.</p> : (
        <ul className="stock divide-y divide-[var(--border)] rounded-[var(--radius-card)]">
          {left.map((d) => <DraftRow key={d.id} draft={d} publishing={publishing} pending={pending} onCheck={check} onDelete={remove} />)}
        </ul>
      )}
      {dialog}
    </section>
  );
}

/** One Pack Draft: what it is and where it stands, its main action, and the rest under its menu. */
function DraftRow({ draft: d, publishing, pending, onCheck, onDelete }: { draft: PackDraftSummary; publishing: boolean; pending: boolean; onCheck: (id: string) => void; onDelete: (id: string, name: string) => void }) {
  const name = d.name ?? "Starter Kit without a name";
  const menu = useRowMenu(name);
  // Spec 0073: a draft never published is continued, a published one is updated.
  const open = d.published ? "Update" : "Continue";
  // A Hand-over nobody confirmed yet is finished on the draft's Publish step, where publishing is offered.
  const waits = publishing && d.publish?.state === "waiting-for-person";
  const openLink = (variant: "outline" | "ghost") => <Link href={`/settings/starter-kits/drafts/${d.id}`} aria-label={`${open} ${name}`} className={buttonVariants({ variant, className: "h-11" })}>{open}</Link>;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 text-sm sm:px-5">
      <div className="min-w-0 flex-1 basis-60 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="min-w-0 break-words text-base font-medium">{name}</h2>
          {d.version && <span className="fig text-muted-foreground">{d.version}</span>}
          <span className={`rounded-full border px-2 py-0.5 text-xs ${d.publish?.state === "waiting-for-person" ? "border-primary font-semibold" : "border-input text-muted-foreground"}`}>{publishStateName(d.publish)}</span>
        </div>
        {d.publish && <PublishDetails status={d.publish} />}
      </div>
      <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
        {waits ? <Link href={stepPath(d.id, 5)} aria-label={`Finish publishing ${name}`} className={buttonVariants({ className: "h-auto min-h-11 whitespace-normal text-center" })}>Finish publishing</Link> : openLink("outline")}
        <Link href={`/developer-tools/test?draft=${d.id}`} aria-label={`Test ${name}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>Test</Link>
        {menu.button}
      </div>
      <DraftFile id={d.id} name={name} fromGithub={d.fromGithub} disabled={pending} menu={menu.panel}>
        {waits && openLink("ghost")}
        {publishing && mayStillChange(d.publish) && <Button variant="ghost" className="h-11" disabled={pending} aria-label={`Check the status of ${name}`} onClick={() => onCheck(d.id)}>Check status</Button>}
        <Button variant="ghost" className="h-11 text-destructive" disabled={pending} aria-label={`Delete ${name}`} onClick={() => onDelete(d.id, name)}><Trash2 aria-hidden /> Delete</Button>
      </DraftFile>
    </li>
  );
}
